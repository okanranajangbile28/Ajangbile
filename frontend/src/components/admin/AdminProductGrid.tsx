import { useRef, useState } from "react";
import { Pencil, Trash2, Star, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useAppDispatch } from "../../App/hooks";
import { deleteProduct } from "../../features/productFeature/productSlice";

import { SingleProductType } from "../../types/product";
import { priceFormat } from "../../utils/constants";

import ImageWithSkeleton from "../global_components/ImageWithSkeleton";

interface Props {
  products: SingleProductType[];
}

// ================= Product ID Validation =================

const isValidProductId = (id: string | undefined): id is string => {
  return typeof id === "string" && /^[a-fA-F0-9]{24}$/.test(id);
};

// ================= Safe Product Image =================

const getSafeImageUrl = (value: unknown): string | null => {
  if (typeof value !== "string" || value.length > 2048) {
    return null;
  }

  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "res.cloudinary.com" ||
      url.username ||
      url.password ||
      url.port
    ) {
      return null;
    }

    return url.href;
  } catch {
    return null;
  }
};

// ================= Controlled Error Messages =================

const getDeleteError = (error: unknown): string => {
  if (typeof error === "object" && error !== null && "message" in error) {
    switch (error.message) {
      case "Please log in again.":
      case "Your session has expired. Please log in again.":
        return "Your session has expired. Please log in again.";

      case "You do not have permission to perform this action.":
        return "You do not have permission to delete products.";

      case "Product not found.":
        return "This product could not be found. Please refresh the page.";

      case "Too many requests. Please try again later.":
        return "Too many requests. Please try again later.";

      case "Invalid product ID.":
        return "Invalid product ID.";
    }
  }

  return "Unable to remove product. Please try again.";
};

// ================= Admin Product Grid =================

const AdminProductGrid = ({ products }: Props) => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const deleteLock = useRef(false);

  // ================= Delete Product =================

  const handleDelete = async (id: string | undefined, name: string) => {
    if (deleteLock.current) {
      return;
    }

    if (!isValidProductId(id)) {
      window.alert("Invalid product ID.");
      return;
    }

    const token = localStorage.getItem("token");

    if (!token) {
      window.alert("Your session has expired. Please log in again.");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to remove "${name}" from the shop?\n\nThis product will no longer be available in the public product listing.`,
    );

    if (!confirmed) {
      return;
    }

    deleteLock.current = true;
    setDeletingId(id);

    try {
      await dispatch(deleteProduct(id)).unwrap();

      window.alert("Product removed successfully.");
    } catch (error) {
      window.alert(getDeleteError(error));
    } finally {
      deleteLock.current = false;
      setDeletingId(null);
    }
  };

  // ================= Edit Product =================

  const handleEdit = (id: string | undefined) => {
    if (deleteLock.current) {
      return;
    }

    if (!isValidProductId(id)) {
      window.alert("Invalid product ID.");
      return;
    }

    navigate(`/admin/products/edit/${id}`);
  };

  // ================= Empty Product List =================

  if (products.length === 0) {
    return (
      <div className="rounded-3xl border border-gray-100 bg-white p-12 text-center shadow-sm">
        <h2 className="text-xl font-bold text-[#4b0082]">No products found</h2>

        <p className="mt-2 text-gray-500">
          Products will appear here when available.
        </p>
      </div>
    );
  }

  // ================= Product Grid =================

  return (
    <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
      {products.map((product) => {
        const validId = isValidProductId(product._id);

        const isDeleting = deletingId !== null && deletingId === product._id;

        const isBusy = deletingId !== null;

        const imageUrl = getSafeImageUrl(product.images?.[0]);

        return (
          <div
            key={product._id ?? product.productName}
            aria-busy={isDeleting}
            className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-lg transition duration-300 hover:shadow-2xl"
          >
            {/* Product Image */}

            <div className="relative h-72 bg-gray-100">
              {imageUrl ? (
                <ImageWithSkeleton
                  src={imageUrl}
                  alt={product.productName}
                  customStyle="w-full h-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-sm text-gray-500">
                  No image available
                </div>
              )}

              {product.featured && (
                <div className="absolute right-4 top-4 flex items-center gap-1 rounded-full bg-yellow-500 px-3 py-1 text-xs font-bold text-white shadow">
                  <Star size={14} fill="white" />
                  Featured
                </div>
              )}
            </div>

            {/* Product Details */}

            <div className="p-6">
              <h2 className="text-2xl font-black text-[#4b0082]">
                {product.productName}
              </h2>

              <p className="mt-2 line-clamp-2 text-gray-500">
                {product.description}
              </p>

              <div className="mt-5 flex justify-between">
                <div>
                  <p className="text-sm text-gray-500">Price</p>

                  <h3 className="text-xl font-bold text-green-700">
                    {priceFormat(product.price)}
                  </h3>
                </div>

                <div className="text-right">
                  <p className="text-sm text-gray-500">Category</p>

                  <h3 className="font-semibold capitalize">
                    {product.category}
                  </h3>
                </div>
              </div>

              <div className="mt-4 flex justify-between">
                <div>
                  <p className="text-sm text-gray-500">Stock</p>

                  <h3 className="font-bold">{product.totalQuantity}</h3>
                </div>

                <div className="text-right">
                  <p className="text-sm text-gray-500">Unit</p>

                  <h3 className="font-bold">{product.unit}</h3>
                </div>
              </div>

              {/* Stock Status */}

              {product.totalQuantity === 0 && (
                <div className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                  Out of stock
                </div>
              )}

              {/* Action Buttons */}

              <div className="mt-8 flex gap-3">
                <button
                  type="button"
                  disabled={!validId || isBusy}
                  onClick={() => handleEdit(product._id)}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#4b0082] py-3 font-semibold text-white transition hover:bg-[#5c1496] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Pencil size={18} />
                  Edit
                </button>

                <button
                  type="button"
                  disabled={!validId || isBusy}
                  onClick={() => handleDelete(product._id, product.productName)}
                  aria-label={
                    isDeleting
                      ? `Removing ${product.productName}`
                      : `Remove ${product.productName}`
                  }
                  title={isDeleting ? "Removing product..." : "Remove product"}
                  className="flex items-center justify-center rounded-xl bg-red-600 px-5 text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isDeleting ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <Trash2 size={18} />
                  )}
                </button>
              </div>

              {isDeleting && (
                <p
                  role="status"
                  className="mt-3 text-center text-sm text-gray-500"
                >
                  Removing product. Please wait...
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default AdminProductGrid;
