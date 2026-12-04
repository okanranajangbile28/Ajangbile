import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";

interface OgboniBlog {
  _id: string;
  title: string;
  category: string;
  excerpt: string;
  content: string;
  coverImage: string;
  featured: boolean;
  published: boolean;
  createdAt: string;
}

type BlogFilter = "all" | "published" | "drafts";

const API_URL = `${import.meta.env.VITE_SERVER_URL}/api/ogboni-blog`;

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_CONTENT_SIZE = 256 * 1024;

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const CATEGORIES = [
  "Ogboni Tradition",
  "Ogboni History",
  "Spirituality",
  "Culture",
  "Teachings",
  "Events",
  "News",
];

const getAuthConfig = () => {
  const token = localStorage.getItem("token");

  if (!token) {
    throw new Error("Please log in to your administrator account again.");
  }

  return {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };
};

const getErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;

    if (status === 401) {
      return "Your session has expired. Please log in again.";
    }

    if (status === 403) {
      return "You do not have permission to perform this action.";
    }

    if (status === 409) {
      return "An article with this title or slug already exists.";
    }

    if (status === 413) {
      return "The uploaded file or article is too large.";
    }

    if (status === 429) {
      return "Too many requests. Please try again later.";
    }

    const message = error.response?.data?.message;

    if (typeof message === "string") {
      return message;
    }

    return "Unable to complete the request. Please try again.";
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "An unexpected error occurred.";
};

const safeImageUrl = (value: string): string => {
  try {
    const url = new URL(value);

    if (
      url.protocol === "https:" &&
      url.hostname === "res.cloudinary.com" &&
      !url.username &&
      !url.password &&
      !url.port
    ) {
      return url.href;
    }
  } catch {
    return "";
  }

  return "";
};

const OgboniBlogCMS = () => {
  const [blogs, setBlogs] = useState<OgboniBlog[]>([]);
  const [editingId, setEditingId] = useState("");

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Ogboni Tradition");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");

  const [featured, setFeatured] = useState(false);
  const [published, setPublished] = useState(false);

  const [image, setImage] = useState<File | null>(null);
  const [existingImage, setExistingImage] = useState("");
  const [imagePreview, setImagePreview] = useState("");
  const [imageError, setImageError] = useState("");

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [filter, setFilter] = useState<BlogFilter>("all");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mutationLock = useRef(false);

  const busy = saving || Boolean(deletingId);

  // =====================================================
  // LOAD ALL ARTICLES THROUGH PROTECTED ADMIN ENDPOINT
  // =====================================================

  const loadBlogs = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);

    try {
      const response = await axios.get(`${API_URL}/admin`, getAuthConfig());

      if (!Array.isArray(response.data.blogs)) {
        throw new Error("Invalid article response received.");
      }

      setBlogs(response.data.blogs);
    } catch (err) {
      setLoadFailed(true);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBlogs();
  }, [loadBlogs]);

  // =====================================================
  // IMAGE PREVIEW
  // =====================================================

  useEffect(() => {
    if (!image) {
      setImagePreview("");
      return;
    }

    const previewUrl = URL.createObjectURL(image);

    setImagePreview(previewUrl);

    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [image]);

  const resetImage = () => {
    setImage(null);
    setImagePreview("");
    setImageError("");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const clearForm = () => {
    setEditingId("");
    setTitle("");
    setCategory("Ogboni Tradition");
    setExcerpt("");
    setContent("");
    setFeatured(false);
    setPublished(false);
    setExistingImage("");

    resetImage();
  };

  const handleImageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    setImageError("");
    setImage(null);

    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setImageError("Only JPEG, PNG and WebP images are allowed.");
      event.target.value = "";
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setImageError("The image must not exceed 5 MB.");
      event.target.value = "";
      return;
    }

    setImage(file);
  };

  // =====================================================
  // CREATE OR UPDATE ARTICLE
  // =====================================================

  const submitBlog = async (event: React.FormEvent) => {
    event.preventDefault();

    if (mutationLock.current) return;

    setError("");
    setSuccess("");

    if (!title.trim() || !excerpt.trim() || !content.trim()) {
      setError("Title, excerpt and article content are required.");
      return;
    }

    if (title.trim().length > 250) {
      setError("The title must not exceed 250 characters.");
      return;
    }

    if (excerpt.trim().length > 300) {
      setError("The excerpt must not exceed 300 characters.");
      return;
    }

    if (new TextEncoder().encode(content).length > MAX_CONTENT_SIZE) {
      setError("Article content must not exceed 256 KB.");
      return;
    }

    if (imageError) {
      setError("Please select a valid image or clear the image selection.");
      return;
    }

    mutationLock.current = true;
    setSaving(true);

    try {
      const formData = new FormData();

      formData.append("title", title.trim());
      formData.append("category", category);
      formData.append("excerpt", excerpt.trim());
      formData.append("content", content.trim());
      formData.append("featured", String(featured));
      formData.append("published", String(published));

      if (image) {
        formData.append("image", image);
      }

      const config = getAuthConfig();

      if (editingId) {
        await axios.patch(`${API_URL}/${editingId}`, formData, config);

        setSuccess("Ogboni article updated successfully.");
      } else {
        await axios.post(API_URL, formData, config);

        setSuccess(
          published
            ? "Ogboni article published successfully."
            : "Ogboni article saved as a draft.",
        );
      }

      clearForm();
      await loadBlogs();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      mutationLock.current = false;
      setSaving(false);
    }
  };

  // =====================================================
  // EDIT ARTICLE
  // =====================================================

  const editBlog = (blog: OgboniBlog) => {
    if (mutationLock.current) return;

    setError("");
    setSuccess("");

    resetImage();

    setEditingId(blog._id);
    setTitle(blog.title);
    setCategory(blog.category || "Ogboni Tradition");
    setExcerpt(blog.excerpt);
    setContent(blog.content);
    setFeatured(Boolean(blog.featured));
    setPublished(Boolean(blog.published));
    setExistingImage(safeImageUrl(blog.coverImage));

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  // =====================================================
  // DELETE ARTICLE
  // =====================================================

  const deleteBlog = async (id: string) => {
    if (mutationLock.current) return;

    if (
      !window.confirm(
        "Permanently delete this Ogboni article? This cannot be undone.",
      )
    ) {
      return;
    }

    mutationLock.current = true;

    setDeletingId(id);
    setError("");
    setSuccess("");

    try {
      await axios.delete(`${API_URL}/${id}`, getAuthConfig());

      if (editingId === id) {
        clearForm();
      }

      setSuccess("Ogboni article deleted successfully.");

      await loadBlogs();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      mutationLock.current = false;
      setDeletingId("");
    }
  };

  // =====================================================
  // ARTICLE STATISTICS AND FILTERS
  // =====================================================

  const totalArticles = blogs.length;

  const publishedArticles = blogs.filter((blog) => blog.published).length;

  const draftArticles = blogs.filter((blog) => !blog.published).length;

  const filteredBlogs = blogs.filter((blog) => {
    if (filter === "published") return blog.published;
    if (filter === "drafts") return !blog.published;

    return true;
  });

  const statisticsUnavailable = loading || loadFailed;

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-8">
      <h1 className="text-4xl font-bold mb-2">Ogboni Blog CMS</h1>

      <p className="text-gray-600 mb-8">
        Manage published articles and drafts specifically for the Ogboni section
        of the website.
      </p>

      {/* ARTICLE STATISTICS */}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <div className="bg-purple-700 text-white rounded-xl p-5 shadow">
          <p>Total Articles</p>
          <h2 className="text-3xl font-bold mt-2">
            {statisticsUnavailable ? "—" : totalArticles}
          </h2>
        </div>

        <div className="bg-green-600 text-white rounded-xl p-5 shadow">
          <p>Published Articles</p>
          <h2 className="text-3xl font-bold mt-2">
            {statisticsUnavailable ? "—" : publishedArticles}
          </h2>
        </div>

        <div className="bg-yellow-500 text-gray-900 rounded-xl p-5 shadow">
          <p>Draft Articles</p>
          <h2 className="text-3xl font-bold mt-2">
            {statisticsUnavailable ? "—" : draftArticles}
          </h2>
        </div>
      </div>

      {/* STATUS MESSAGES */}

      {error && (
        <div
          role="alert"
          className="bg-red-100 border border-red-300 text-red-800 p-4 rounded-lg mb-5"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="bg-green-100 border border-green-300 text-green-800 p-4 rounded-lg mb-5"
        >
          {success}
        </div>
      )}

      {/* ARTICLE FORM */}

      <form
        onSubmit={submitBlog}
        className="space-y-5 bg-white p-6 rounded-xl shadow"
      >
        <h2 className="text-2xl font-bold">
          {editingId ? "Edit Ogboni Article" : "Create Ogboni Article"}
        </h2>

        <fieldset disabled={busy} className="space-y-5">
          <div>
            <label htmlFor="ogboni-title" className="block font-medium mb-2">
              Article Title
            </label>

            <input
              id="ogboni-title"
              placeholder="Ogboni blog title"
              className="border w-full p-3 rounded"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={250}
              required
            />
          </div>

          <div>
            <label htmlFor="ogboni-category" className="block font-medium mb-2">
              Category
            </label>

            <select
              id="ogboni-category"
              className="border w-full p-3 rounded"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {!CATEGORIES.includes(category) && (
                <option value={category}>{category}</option>
              )}

              {CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ogboni-excerpt" className="block font-medium mb-2">
              Short Excerpt
            </label>

            <textarea
              id="ogboni-excerpt"
              rows={3}
              className="border w-full p-3 rounded"
              placeholder="Short excerpt..."
              value={excerpt}
              onChange={(event) => setExcerpt(event.target.value)}
              maxLength={300}
              required
            />

            <p className="text-sm text-gray-500 text-right">
              {excerpt.length}/300 characters
            </p>
          </div>

          <div>
            <label htmlFor="ogboni-content" className="block font-medium mb-2">
              Article Content
            </label>

            <textarea
              id="ogboni-content"
              rows={12}
              className="border w-full p-3 rounded"
              placeholder="Write Ogboni article..."
              value={content}
              onChange={(event) => setContent(event.target.value)}
              required
            />
          </div>

          {/* COVER IMAGE */}

          <div>
            <label htmlFor="ogboni-image" className="block font-medium mb-2">
              Cover Image
            </label>

            {(imagePreview || existingImage) && (
              <div className="mb-4">
                <img
                  src={imagePreview || existingImage}
                  alt="Article cover preview"
                  referrerPolicy="no-referrer"
                  className="w-full max-w-md h-56 object-cover rounded-lg border"
                />

                <p className="text-sm text-gray-500 mt-2">
                  {imagePreview
                    ? "New cover image preview"
                    : "Current cover image"}
                </p>
              </div>
            )}

            <input
              id="ogboni-image"
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageChange}
              className="block w-full"
            />

            <p className="text-sm text-gray-500 mt-2">
              JPEG, PNG or WebP. Maximum size: 5 MB.
            </p>

            {imageError && (
              <p role="alert" className="text-sm text-red-600 mt-2">
                {imageError}
              </p>
            )}

            {(image || imageError) && (
              <button
                type="button"
                onClick={resetImage}
                className="text-red-600 text-sm mt-2"
              >
                Clear new image selection
              </button>
            )}

            {editingId && (
              <p className="text-sm text-gray-500 mt-2">
                Leave the image field empty to retain the existing cover.
              </p>
            )}
          </div>

          {/* PUBLICATION SETTINGS */}

          <div className="flex flex-wrap gap-8">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={featured}
                onChange={(event) => setFeatured(event.target.checked)}
              />
              Featured
            </label>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={published}
                onChange={(event) => setPublished(event.target.checked)}
              />
              Published
            </label>
          </div>

          <p className="text-sm text-gray-500">
            Unpublished articles are saved as drafts and are not visible through
            the public blog API.
          </p>

          <div className="flex flex-wrap gap-4">
            <button
              type="submit"
              disabled={busy}
              className="bg-purple-700 text-white px-8 py-3 rounded disabled:opacity-50"
            >
              {saving
                ? "Saving..."
                : editingId
                  ? "Update Ogboni Article"
                  : published
                    ? "Publish Ogboni Article"
                    : "Save Draft"}
            </button>

            {editingId && (
              <button
                type="button"
                onClick={() => {
                  clearForm();
                  setError("");
                  setSuccess("");
                }}
                className="bg-gray-500 text-white px-8 py-3 rounded"
              >
                Cancel
              </button>
            )}
          </div>
        </fieldset>
      </form>

      {/* EXISTING ARTICLES */}

      <div className="flex flex-wrap justify-between items-center gap-4 mt-12 mb-6">
        <h2 className="text-3xl font-bold">Existing Ogboni Articles</h2>

        <button
          type="button"
          disabled={loading || busy}
          onClick={() => {
            setError("");
            void loadBlogs();
          }}
          className="bg-purple-700 text-white px-5 py-2 rounded disabled:opacity-50"
        >
          {loading ? "Loading..." : "Refresh Articles"}
        </button>
      </div>

      {/* ARTICLE FILTERS */}

      <div className="flex flex-wrap gap-3 mb-6">
        {(
          [
            ["all", "All Articles"],
            ["published", "Published"],
            ["drafts", "Drafts"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={`px-5 py-2 rounded ${
              filter === value
                ? "bg-purple-700 text-white"
                : "bg-gray-200 text-gray-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-gray-500 py-8">Loading Ogboni articles...</p>
      ) : loadFailed ? (
        <p className="text-red-600 py-8">
          Unable to load articles. Please refresh or log in again.
        </p>
      ) : filteredBlogs.length === 0 ? (
        <div className="bg-white rounded-xl shadow p-8 text-center text-gray-500">
          No articles found in this category.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBlogs.map((blog) => (
            <div
              key={blog._id}
              className="bg-white rounded-xl shadow p-5 flex flex-col md:flex-row justify-between md:items-center gap-5"
            >
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                {safeImageUrl(blog.coverImage) && (
                  <img
                    src={safeImageUrl(blog.coverImage)}
                    alt={blog.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-28 h-24 object-cover rounded-lg"
                  />
                )}

                <div>
                  <h3 className="font-bold text-xl">{blog.title}</h3>

                  <p className="text-gray-600">{blog.category}</p>

                  <p className="text-sm text-gray-500 mt-1">
                    Created: {new Date(blog.createdAt).toLocaleDateString()}
                  </p>

                  <div className="flex flex-wrap gap-3 mt-2">
                    {blog.featured && (
                      <span className="bg-yellow-400 px-3 py-1 rounded-full text-sm">
                        Featured
                      </span>
                    )}

                    {blog.published ? (
                      <span className="bg-green-200 px-3 py-1 rounded-full text-sm">
                        Published
                      </span>
                    ) : (
                      <span className="bg-gray-300 px-3 py-1 rounded-full text-sm">
                        Draft
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => editBlog(blog)}
                  className="bg-blue-600 text-white px-5 py-2 rounded disabled:opacity-50"
                >
                  Edit
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void deleteBlog(blog._id)}
                  className="bg-red-600 text-white px-5 py-2 rounded disabled:opacity-50"
                >
                  {deletingId === blog._id ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default OgboniBlogCMS;
