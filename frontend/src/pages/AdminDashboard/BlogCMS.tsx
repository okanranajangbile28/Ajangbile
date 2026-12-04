import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";

interface Blog {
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

const API_URL = `${import.meta.env.VITE_SERVER_URL}/api/blog-v2`;

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const getAuthConfig = () => {
  const token = localStorage.getItem("token");

  if (!token) {
    throw new Error("Please log in as an administrator.");
  }

  return {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };
};

const getErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 401) {
      return "Your session has expired. Please log in again.";
    }

    if (error.response?.status === 403) {
      return "You do not have permission to perform this action.";
    }

    if (error.response?.status === 413) {
      return "The submitted article or image is too large.";
    }

    if (error.response?.status === 429) {
      return "Too many requests. Please try again later.";
    }

    const message = error.response?.data?.message;

    return typeof message === "string"
      ? message
      : "Unable to complete the request.";
  }

  return error instanceof Error ? error.message : "Something went wrong.";
};

const BlogCMS = () => {
  const [blogs, setBlogs] = useState<Blog[]>([]);

  const [editingId, setEditingId] = useState("");

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Culture");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");

  const [featured, setFeatured] = useState(false);
  const [published, setPublished] = useState(false);

  const [image, setImage] = useState<File | null>(null);
  const [existingImage, setExistingImage] = useState("");
  const [imagePreview, setImagePreview] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [filter, setFilter] = useState("all");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mutationLock = useRef(false);

  const loadBlogs = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const res = await axios.get(`${API_URL}/admin`, getAuthConfig());

      if (!Array.isArray(res.data.blogs)) {
        throw new Error("Invalid article response.");
      }

      setBlogs(res.data.blogs);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBlogs();
  }, [loadBlogs]);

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

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const clearForm = () => {
    setEditingId("");
    setTitle("");
    setCategory("Culture");
    setExcerpt("");
    setContent("");
    setFeatured(false);
    setPublished(false);
    setExistingImage("");
    resetImage();
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");

    const file = e.target.files?.[0];

    if (!file) {
      setImage(null);
      return;
    }

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError("Only JPEG, PNG and WebP images are allowed.");
      resetImage();
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setError("The cover image must not exceed 5 MB.");
      resetImage();
      return;
    }

    setImage(file);
  };

  const submitBlog = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mutationLock.current) return;

    setError("");
    setSuccess("");

    if (!title.trim() || !excerpt.trim() || !content.trim()) {
      setError("Title, excerpt and article content are required.");
      return;
    }

    if (title.length > 250) {
      setError("The title must not exceed 250 characters.");
      return;
    }

    if (excerpt.length > 300) {
      setError("The excerpt must not exceed 300 characters.");
      return;
    }

    if (new TextEncoder().encode(content).length > 256 * 1024) {
      setError("The article exceeds the permitted upload size.");
      return;
    }

    mutationLock.current = true;
    setSaving(true);

    try {
      const formData = new FormData();

      formData.append("title", title.trim());
      formData.append("category", category);
      formData.append("excerpt", excerpt.trim());
      formData.append("content", content);
      formData.append("featured", String(featured));
      formData.append("published", String(published));

      if (image) {
        formData.append("image", image);
      }

      if (editingId) {
        await axios.patch(`${API_URL}/${editingId}`, formData, getAuthConfig());

        setSuccess("Article updated successfully.");
      } else {
        await axios.post(API_URL, formData, getAuthConfig());

        setSuccess(
          published
            ? "Article published successfully."
            : "Article saved as a draft.",
        );
      }

      clearForm();
      await loadBlogs();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
      mutationLock.current = false;
    }
  };

  const editBlog = (blog: Blog) => {
    if (mutationLock.current) return;

    setError("");
    setSuccess("");

    resetImage();

    setEditingId(blog._id);
    setTitle(blog.title);
    setCategory(blog.category);
    setExcerpt(blog.excerpt);
    setContent(blog.content);
    setFeatured(blog.featured);
    setPublished(blog.published);
    setExistingImage(blog.coverImage || "");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const deleteBlog = async (id: string) => {
    if (mutationLock.current) return;

    if (!window.confirm("Permanently delete this article?")) {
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

      setSuccess("Article deleted successfully.");
      await loadBlogs();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDeletingId("");
      mutationLock.current = false;
    }
  };

  const publishedCount = blogs.filter((blog) => blog.published).length;

  const draftCount = blogs.filter((blog) => !blog.published).length;

  const filteredBlogs = blogs.filter((blog) => {
    if (filter === "published") return blog.published;
    if (filter === "drafts") return !blog.published;
    return true;
  });

  const busy = saving || Boolean(deletingId);

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-8">
      <h1 className="text-4xl font-bold mb-8">Blog CMS</h1>

      {/* ARTICLE STATISTICS */}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <div className="bg-purple-900 text-white rounded-xl p-5 shadow">
          <p>Total Articles</p>
          <h2 className="text-3xl font-bold mt-2">
            {loading ? "—" : blogs.length}
          </h2>
        </div>

        <div className="bg-green-700 text-white rounded-xl p-5 shadow">
          <p>Published Articles</p>
          <h2 className="text-3xl font-bold mt-2">
            {loading ? "—" : publishedCount}
          </h2>
        </div>

        <div className="bg-yellow-400 text-gray-900 rounded-xl p-5 shadow">
          <p>Unpublished Drafts</p>
          <h2 className="text-3xl font-bold mt-2">
            {loading ? "—" : draftCount}
          </h2>
        </div>
      </div>

      {/* STATUS MESSAGES */}

      {error && (
        <div
          role="alert"
          className="bg-red-100 text-red-800 border border-red-300 p-4 rounded-lg mb-5"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="bg-green-100 text-green-800 border border-green-300 p-4 rounded-lg mb-5"
        >
          {success}
        </div>
      )}

      {/* ARTICLE EDITOR */}

      <form onSubmit={submitBlog} className="bg-white p-6 rounded-xl shadow">
        <fieldset disabled={busy} className="space-y-5">
          <h2 className="text-2xl font-bold text-purple-900">
            {editingId ? "Edit Article" : "Create Article"}
          </h2>

          <div>
            <label className="block font-semibold mb-2">Blog Title</label>

            <input
              placeholder="Blog title"
              className="border w-full p-3 rounded"
              value={title}
              maxLength={250}
              required
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div>
            <label className="block font-semibold mb-2">Category</label>

            <select
              className="border w-full p-3 rounded"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {![
                "Culture",
                "History",
                "Spirituality",
                "News",
                "Events",
              ].includes(category) && <option>{category}</option>}

              <option>Culture</option>
              <option>History</option>
              <option>Spirituality</option>
              <option>News</option>
              <option>Events</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-2">Short Excerpt</label>

            <textarea
              rows={3}
              className="border w-full p-3 rounded"
              placeholder="Short excerpt..."
              value={excerpt}
              maxLength={300}
              required
              onChange={(e) => setExcerpt(e.target.value)}
            />

            <p className="text-sm text-gray-500 text-right">
              {excerpt.length}/300
            </p>
          </div>

          <div>
            <label className="block font-semibold mb-2">Article Content</label>

            <textarea
              rows={12}
              className="border w-full p-3 rounded"
              placeholder="Write article..."
              value={content}
              required
              onChange={(e) => setContent(e.target.value)}
            />
          </div>

          {/* COVER IMAGE */}

          <div>
            <label className="block font-semibold mb-2">Cover Image</label>

            {(imagePreview || existingImage) && (
              <img
                src={imagePreview || existingImage}
                alt="Article cover preview"
                referrerPolicy="no-referrer"
                className="w-full max-w-md h-52 object-cover rounded-lg mb-4"
              />
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageChange}
            />

            <p className="text-sm text-gray-500 mt-2">
              JPEG, PNG or WebP. Maximum 5 MB.
            </p>

            {image && (
              <button
                type="button"
                onClick={resetImage}
                className="text-red-600 text-sm mt-2"
              >
                Remove selected image
              </button>
            )}

            {editingId && existingImage && !image && (
              <p className="text-sm text-gray-500 mt-2">
                The existing cover image will be retained.
              </p>
            )}
          </div>

          {/* PUBLISHING OPTIONS */}

          <div className="flex flex-wrap gap-8">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={featured}
                onChange={(e) => setFeatured(e.target.checked)}
              />
              Featured
            </label>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
              />
              Published
            </label>
          </div>

          <p className="text-sm text-gray-500">
            {published
              ? "This article will be visible to the public after saving."
              : "This article will remain private as an unpublished draft."}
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
                  ? "Update Article"
                  : published
                    ? "Publish Article"
                    : "Save Draft"}
            </button>

            {editingId && (
              <button
                type="button"
                onClick={clearForm}
                className="bg-gray-500 text-white px-8 py-3 rounded"
              >
                Cancel
              </button>
            )}
          </div>
        </fieldset>
      </form>

      {/* EXISTING ARTICLES */}

      <div className="flex flex-wrap items-center justify-between gap-4 mt-12 mb-6">
        <h2 className="text-3xl font-bold">Existing Articles</h2>

        <button
          type="button"
          onClick={() => void loadBlogs()}
          disabled={loading || busy}
          className="bg-purple-700 text-white px-5 py-2 rounded disabled:opacity-50"
        >
          {loading ? "Loading..." : "Refresh Articles"}
        </button>
      </div>

      <div className="flex flex-wrap gap-3 mb-6">
        {[
          { value: "all", label: "All Articles" },
          { value: "published", label: "Published" },
          { value: "drafts", label: "Drafts" },
        ].map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setFilter(item.value)}
            className={`px-4 py-2 rounded ${
              filter === item.value
                ? "bg-purple-900 text-white"
                : "bg-gray-200 text-gray-800"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-gray-500">Loading articles...</p>
      ) : filteredBlogs.length === 0 ? (
        <p className="text-gray-500">
          {error ? "Unable to load articles." : "No articles found."}
        </p>
      ) : (
        <div className="space-y-4">
          {filteredBlogs.map((blog) => (
            <div
              key={blog._id}
              className="bg-white rounded-xl shadow p-5 flex flex-col md:flex-row md:items-center gap-5"
            >
              {blog.coverImage && (
                <img
                  src={blog.coverImage}
                  alt={blog.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full md:w-36 h-28 object-cover rounded-lg"
                />
              )}

              <div className="flex-1">
                <h3 className="font-bold text-xl">{blog.title}</h3>

                <p className="text-gray-600">{blog.category}</p>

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

export default BlogCMS;
