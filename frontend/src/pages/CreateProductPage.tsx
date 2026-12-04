import { useEffect, useState, useRef, ChangeEvent, FormEvent } from "react";
import axios from "axios";
import { Save, ImagePlus } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";

const API_URL = `${import.meta.env.VITE_SERVER_URL}/api/products`;

const MAX_IMAGES = 4;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const categories = [
  "Books",
  "Herbs",
  "Spiritual Materials",
  "Jewelry",
  "Clothing",
  "Accessories",
];

const emptyForm = {
  productName: "",
  description: "",
  price: "",
  discount: "0",
  category: "Books",
  totalQuantity: "0",
  unit: "piece",
  featured: false,
};

function safeImageUrl(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 2048) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      url.hostname === "res.cloudinary.com" &&
      !url.username &&
      !url.password &&
      !url.port
    );
  } catch {
    return false;
  }
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    switch (error.response?.status) {
      case 400:
        return "Invalid product information. Check all fields and images.";
      case 401:
        return "Your session has expired. Please log in again.";
      case 403:
        return "You do not have permission to manage products.";
      case 404:
        return "Product not found.";
      case 413:
        return "The uploaded images are too large.";
      case 429:
        return "Too many requests. Please try again later.";
      case 502:
      case 503:
        return "The upload service is temporarily unavailable.";
    }
  }

  return "Unable to complete the request. Please try again.";
}

const CreateProductPage = () => {
  const navigate = useNavigate();
  const { id } = useParams();

  const isEditMode = Boolean(id);

  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");
  const [imageError, setImageError] = useState("");

  const [form, setForm] = useState(emptyForm);
  const [images, setImages] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [existingImages, setExistingImages] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const submitLock = useRef(false);

  // LOAD PRODUCT FOR EDITING

  useEffect(() => {
    const controller = new AbortController();

    setError("");
    setImageError("");
    setLoadFailed(false);
    setImages([]);
    setExistingImages([]);
    setForm({ ...emptyForm });

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    if (!id) {
      setLoading(false);
      return () => controller.abort();
    }

    const getProduct = async () => {
      setLoading(true);

      try {
        if (!/^[a-fA-F0-9]{24}$/.test(id)) {
          throw new Error("Invalid product ID.");
        }

        const res = await axios.get(`${API_URL}/${id}`, {
          signal: controller.signal,
        });

        const product = res.data.data;

        if (!product || product._id !== id) {
          throw new Error("Invalid product response.");
        }

        if (controller.signal.aborted) return;

        setForm({
          productName: product.productName ?? "",
          description: product.description ?? "",
          price: String(product.price ?? ""),
          discount: String(product.discount ?? 0),
          category: product.category || "Books",
          totalQuantity: String(product.totalQuantity ?? 0),
          unit: product.unit || "piece",
          featured: product.featured === true,
        });

        setExistingImages(
          Array.isArray(product.images)
            ? product.images.filter(safeImageUrl)
            : [],
        );
      } catch (error) {
        if (controller.signal.aborted) return;

        setLoadFailed(true);
        setError(getErrorMessage(error));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void getProduct();

    return () => controller.abort();
  }, [id]);

  // MANAGE IMAGE PREVIEW MEMORY

  useEffect(() => {
    const urls = images.map((image) => URL.createObjectURL(image));

    setPreviews(urls);

    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [images]);

  // HANDLE FORM CHANGES

  const handleChange = (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    const { name, value, type } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]:
        type === "checkbox" ? (e.target as HTMLInputElement).checked : value,
    }));

    setError("");
  };

  // VALIDATE SELECTED IMAGES

  const handleImages = (e: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);

    setImageError("");
    setImages([]);

    if (selectedFiles.length > MAX_IMAGES) {
      setImageError("You can upload a maximum of four images.");
      e.target.value = "";
      return;
    }

    for (const file of selectedFiles) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        setImageError("Only JPEG, PNG and WebP images are allowed.");
        e.target.value = "";
        return;
      }

      if (file.size === 0 || file.size > MAX_IMAGE_SIZE) {
        setImageError("Each image must be between 1 byte and 5 MB.");
        e.target.value = "";
        return;
      }
    }

    setImages(selectedFiles);
  };

  const clearImages = () => {
    setImages([]);
    setImageError("");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // VALIDATE PRODUCT INFORMATION

  const validateForm = (): string => {
    if (!form.productName.trim() || form.productName.trim().length > 250) {
      return "Enter a product name of up to 250 characters.";
    }

    if (!form.description.trim() || form.description.trim().length > 20000) {
      return "Enter a description of up to 20,000 characters.";
    }

    if (!form.category.trim() || form.category.trim().length > 100) {
      return "Select a valid product category.";
    }

    if (!form.unit.trim() || form.unit.trim().length > 100) {
      return "Enter a valid product unit.";
    }

    const price = Number(form.price);
    const discount = Number(form.discount);
    const quantity = Number(form.totalQuantity);

    if (
      !/^\d+(\.\d{1,2})?$/.test(form.price.trim()) ||
      !Number.isFinite(price) ||
      price < 0.01 ||
      price > 1000000
    ) {
      return "Enter a valid USD price between $0.01 and $1,000,000.";
    }

    if (
      !/^\d+(\.\d+)?$/.test(form.discount.trim()) ||
      !Number.isFinite(discount) ||
      discount < 0 ||
      discount > 100
    ) {
      return "Discount must be between 0 and 100 percent.";
    }

    if (
      !/^\d+$/.test(form.totalQuantity.trim()) ||
      !Number.isSafeInteger(quantity) ||
      quantity < 0 ||
      quantity > 1000000
    ) {
      return "Quantity must be a whole number between 0 and 1,000,000.";
    }

    if (imageError) {
      return imageError;
    }

    if (!isEditMode && images.length === 0) {
      return "Upload at least one product image.";
    }

    if (isEditMode && images.length === 0 && existingImages.length === 0) {
      return "Upload at least one valid product image.";
    }

    return "";
  };

  // CREATE OR UPDATE PRODUCT

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (submitLock.current || loading || loadFailed) return;

    setError("");

    const token = localStorage.getItem("token");

    if (!token || !token.trim()) {
      setError("Please log in as an administrator before continuing.");
      return;
    }

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      return;
    }

    submitLock.current = true;
    setSaving(true);

    try {
      const data = new FormData();

      data.append("productName", form.productName.trim());
      data.append("description", form.description.trim());
      data.append("price", String(Number(form.price)));
      data.append("discount", String(Number(form.discount)));
      data.append("category", form.category.trim());
      data.append("totalQuantity", String(Number(form.totalQuantity)));
      data.append("unit", form.unit.trim());
      data.append("featured", String(form.featured));

      images.forEach((image) => {
        data.append("images", image);
      });

      const config = {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      };

      if (isEditMode) {
        await axios.put(`${API_URL}/${id}`, data, config);

        alert("Product updated successfully.");
      } else {
        await axios.post(API_URL, data, config);

        alert("Product created successfully.");
      }

      navigate("/admin/products");
    } catch (error) {
      setError(getErrorMessage(error));
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  };

  const availableCategories = categories.includes(form.category)
    ? categories
    : [...categories, form.category];

  const disabled = loading || saving || loadFailed;

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-yellow-50 py-12 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="mb-10">
          <h1 className="text-5xl font-black text-purple-950">
            {isEditMode ? "Edit Product" : "Create New Product"}
          </h1>

          <p className="mt-3 text-lg text-gray-600">
            Manage products for the Ajangbile Heritage store. All prices are
            entered in USD.
          </p>

          <button
            type="button"
            disabled={saving}
            onClick={() => navigate("/admin/products")}
            className="mt-5 font-semibold text-purple-900 hover:underline disabled:opacity-50"
          >
            Back to Products
          </button>
        </div>

        {loading && (
          <div className="mb-6 rounded-xl bg-purple-100 p-4 text-purple-900">
            Loading product information...
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700"
          >
            {error}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-3xl shadow-2xl border overflow-hidden"
        >
          <div className="border-b bg-purple-950 px-10 py-6">
            <h2 className="text-2xl font-bold text-white">
              Product Information
            </h2>
          </div>

          <fieldset
            disabled={disabled}
            className="p-6 md:p-10 space-y-10 disabled:opacity-60"
          >
            <div className="grid lg:grid-cols-2 gap-8">
              <div>
                <label htmlFor="productName" className="block font-bold mb-2">
                  Product Name
                </label>

                <input
                  id="productName"
                  name="productName"
                  value={form.productName}
                  onChange={handleChange}
                  maxLength={250}
                  required
                  className="w-full rounded-2xl border px-5 py-4"
                />
              </div>

              <div>
                <label htmlFor="price" className="block font-bold mb-2">
                  Price (USD $)
                </label>

                <input
                  id="price"
                  name="price"
                  type="number"
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  value={form.price}
                  onChange={handleChange}
                  placeholder="49.99"
                  required
                  className="w-full rounded-2xl border px-5 py-4"
                />
              </div>

              <div>
                <label htmlFor="discount" className="block font-bold mb-2">
                  Discount (%)
                </label>

                <input
                  id="discount"
                  name="discount"
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={form.discount}
                  onChange={handleChange}
                  required
                  className="w-full rounded-2xl border px-5 py-4"
                />
              </div>

              <div>
                <label htmlFor="totalQuantity" className="block font-bold mb-2">
                  Stock Quantity
                </label>

                <input
                  id="totalQuantity"
                  name="totalQuantity"
                  type="number"
                  min="0"
                  max="1000000"
                  step="1"
                  value={form.totalQuantity}
                  onChange={handleChange}
                  required
                  className="w-full rounded-2xl border px-5 py-4"
                />
              </div>

              <div>
                <label htmlFor="unit" className="block font-bold mb-2">
                  Unit
                </label>

                <input
                  id="unit"
                  name="unit"
                  value={form.unit}
                  onChange={handleChange}
                  maxLength={100}
                  placeholder="piece, bottle, pack"
                  required
                  className="w-full rounded-2xl border px-5 py-4"
                />
              </div>

              <div>
                <label htmlFor="category" className="block font-bold mb-2">
                  Category
                </label>

                <select
                  id="category"
                  name="category"
                  value={form.category}
                  onChange={handleChange}
                  required
                  className="w-full rounded-2xl border px-5 py-4"
                >
                  {availableCategories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="description" className="block font-bold mb-2">
                Description
              </label>

              <textarea
                id="description"
                rows={6}
                name="description"
                value={form.description}
                onChange={handleChange}
                maxLength={20000}
                required
                className="w-full rounded-2xl border px-5 py-4"
              />

              <p className="mt-2 text-sm text-gray-500">
                {form.description.length.toLocaleString()} / 20,000 characters
              </p>
            </div>

            <div>
              <h3 className="block font-bold mb-4">Product Images</h3>

              <label className="border-2 border-dashed rounded-3xl min-h-64 p-6 flex flex-col justify-center items-center cursor-pointer">
                <ImagePlus size={60} />

                <span className="mt-4 text-xl font-bold">Upload Images</span>

                <span className="mt-2 text-center text-sm text-gray-500">
                  JPEG, PNG or WebP. Maximum four images, 5 MB each.
                </span>

                <input
                  ref={fileInputRef}
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  type="file"
                  onChange={handleImages}
                  className="mt-4 max-w-full text-sm"
                />
              </label>

              {imageError && (
                <p
                  role="alert"
                  className="mt-3 text-sm font-semibold text-red-600"
                >
                  {imageError}
                </p>
              )}

              {previews.length > 0 && (
                <div className="mt-6">
                  <div className="flex justify-between items-center mb-4">
                    <h4 className="font-bold text-purple-950">
                      New Images ({previews.length}/4)
                    </h4>

                    <button
                      type="button"
                      onClick={clearImages}
                      className="text-sm font-semibold text-red-600"
                    >
                      Remove selected images
                    </button>
                  </div>

                  {isEditMode && (
                    <p className="mb-4 text-sm text-amber-700">
                      Saving these new images will replace the current product
                      images.
                    </p>
                  )}

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {previews.map((url, index) => (
                      <img
                        key={url}
                        src={url}
                        alt={`New product image ${index + 1}`}
                        className="w-full h-40 object-cover rounded-xl border"
                      />
                    ))}
                  </div>
                </div>
              )}

              {existingImages.length > 0 && (
                <div className="mt-6">
                  <h4 className="font-bold mb-4 text-purple-950">
                    Current Product Images
                  </h4>

                  <p className="mb-4 text-sm text-gray-500">
                    Existing images will be retained if you do not upload new
                    ones.
                  </p>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
                    {existingImages.map((url, index) => (
                      <img
                        key={`${url}-${index}`}
                        src={url}
                        alt={`Current product image ${index + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-40 w-full object-cover rounded-xl"
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <label className="flex items-center gap-4 bg-purple-50 rounded-2xl p-5 cursor-pointer">
              <input
                type="checkbox"
                name="featured"
                checked={form.featured}
                onChange={handleChange}
              />

              <span className="font-semibold">Featured Product</span>
            </label>

            <button
              type="submit"
              disabled={disabled}
              className="flex items-center gap-3 bg-purple-900 text-white px-10 py-4 rounded-2xl font-bold hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save size={22} />

              {saving
                ? "Saving..."
                : loading
                  ? "Loading..."
                  : isEditMode
                    ? "Update Product"
                    : "Create Product"}
            </button>
          </fieldset>
        </form>
      </div>
    </div>
  );
};

export default CreateProductPage;
