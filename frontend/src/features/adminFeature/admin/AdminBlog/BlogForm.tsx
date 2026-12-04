import {
  ChangeEvent,
  SyntheticEvent,
  useEffect,
  useRef,
  useState,
} from "react";

import { Link, useNavigate, useParams } from "react-router-dom";

import {
  clearFormImages,
  createBlog,
  loadFormBlog,
  resetFormBlog,
  setFieldMode,
  setFormImages,
  setFormValidity,
  setShowErrorMessage,
  updateBlog,
  updateFormBlog,
} from "../../adminSlice";

import { FaTrash } from "react-icons/fa";
import { useAppDispatch, useAppSelector } from "../../../../App/hooks";
import { BlogType } from "../../../../types/blog";
import { fetchSingleBlog } from "../../../blogFeature/blogSlice";
import AdminFormInput from "../../../../components/admin/AdminFormInput";
import AdminTextAreaInput from "../../../../components/admin/AdminTextAreaInput";
import QuillEditor from "../../../../components/QuillEditor";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const isValidBlogId = (id: string): boolean => {
  return /^[a-fA-F0-9]{24}$/.test(id);
};

const getSafeImageUrl = (value: unknown): string => {
  if (typeof value !== "string" || value.length > 2048) {
    return "";
  }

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

const AdminBlogForm = ({
  type,
}: {
  type: "detail" | "create";
  blog?: BlogType;
}) => {
  const { id } = useParams();

  const ref = useRef<HTMLFormElement>(null);
  const submitLock = useRef(false);

  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const { form } = useAppSelector((state) => state.admin);

  const { errorMessage, tempBlog } = form;

  const { single_blog } = useAppSelector((state) => state.blog);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [previewUrl, setPreviewUrl] = useState("");

  const [existingImage, setExistingImage] = useState("");

  const [imageError, setImageError] = useState("");

  const [submitError, setSubmitError] = useState("");

  const [submitting, setSubmitting] = useState(false);

  const [loadingBlog, setLoadingBlog] = useState(Boolean(id));

  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    setSelectedFile(null);
    setExistingImage("");
    setImageError("");
    setSubmitError("");
    setLoadFailed(false);

    dispatch(resetFormBlog());
    dispatch(clearFormImages());

    if (!id) {
      setLoadingBlog(false);
      return;
    }

    if (!isValidBlogId(id)) {
      setLoadFailed(true);
      setLoadingBlog(false);
      setSubmitError("Invalid blog ID.");
      return;
    }

    setLoadingBlog(true);

    dispatch(fetchSingleBlog(id))
      .unwrap()
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
          setSubmitError("Unable to load this blog. Please try again.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingBlog(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dispatch, id]);

  useEffect(() => {
    if (id && single_blog && single_blog._id === id) {
      dispatch(loadFormBlog({ ...single_blog }));

      const safeImage = getSafeImageUrl(single_blog.thumbnail);

      setExistingImage(safeImage);

      if (safeImage) {
        dispatch(setFormImages(safeImage));
      }
    }
  }, [dispatch, id, single_blog]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl("");
      return;
    }

    const url = URL.createObjectURL(selectedFile);

    setPreviewUrl(url);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  useEffect(() => {
    const timer = setTimeout(() => {
      dispatch(setShowErrorMessage(false));
    }, 10000);

    return () => clearTimeout(timer);
  }, [dispatch, errorMessage]);

  const enableEdit = (e: SyntheticEvent<HTMLButtonElement>) => {
    e.preventDefault();

    if (submitting || loadingBlog || loadFailed) {
      return;
    }

    dispatch(setFieldMode("update"));
  };

  const onChange = (
    e:
      | ChangeEvent<HTMLInputElement>
      | ChangeEvent<HTMLTextAreaElement>
      | ChangeEvent<HTMLSelectElement>,
  ) => {
    const { name, value, validity } = e.target;

    if (validity.valid) {
      dispatch(setFormValidity(true));
    }

    setSubmitError("");

    dispatch(
      updateFormBlog({
        detail: name,
        info: value,
      }),
    );
  };

  const handleEditorChange = (value: string) => {
    dispatch(
      updateFormBlog({
        detail: "content",
        info: value,
      }),
    );
  };

  const onSelectFile = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;

    setImageError("");

    if (!files || files.length === 0) {
      return;
    }

    if (files.length !== 1) {
      setImageError("Please select only one image.");

      e.target.value = "";
      return;
    }

    const file = files[0];

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setImageError("Only JPEG, PNG and WEBP images are allowed.");

      e.target.value = "";
      return;
    }

    if (file.size <= 0 || file.size > MAX_IMAGE_SIZE) {
      setImageError("The image must be smaller than or equal to 5 MB.");

      e.target.value = "";
      return;
    }

    setSelectedFile(file);

    e.target.value = "";
  };

  const deleteImage = () => {
    setSelectedFile(null);
    setImageError("");

    if (!existingImage) {
      dispatch(clearFormImages());
    }
  };

  const validateForm = (): string => {
    const title = String(tempBlog.title ?? "").trim();

    const author = String(tempBlog.author ?? "").trim();

    const summary = String(tempBlog.summary ?? "").trim();

    const content = String(tempBlog.content ?? "").trim();

    const keywords = String(tempBlog.keywords ?? "").trim();

    if (!title || title.length > 250) {
      return "Enter a valid blog title of up to 250 characters.";
    }

    if (!author || author.length > 200) {
      return "Enter a valid author name of up to 200 characters.";
    }

    if (!summary || summary.length > 2000) {
      return "Enter a valid summary of up to 2,000 characters.";
    }

    if (
      !content ||
      content === "<p><br></p>" ||
      new TextEncoder().encode(content).length > 256 * 1024
    ) {
      return "Enter valid blog content within the 256 KB limit.";
    }

    if (!keywords || keywords.length > 1000) {
      return "Enter valid keywords of up to 1,000 characters.";
    }

    if (imageError) {
      return imageError;
    }

    if (!selectedFile && !existingImage) {
      return "Please select a blog cover image.";
    }

    return "";
  };

  const handleSubmit = async (e: SyntheticEvent<HTMLButtonElement>) => {
    e.preventDefault();

    if (submitLock.current || loadingBlog || loadFailed) {
      return;
    }

    setSubmitError("");

    if (id && !isValidBlogId(id)) {
      setSubmitError("Invalid blog ID.");
      return;
    }

    if (!localStorage.getItem("token")) {
      setSubmitError("Please log in again before submitting.");
      return;
    }

    const validationError = validateForm();

    if (validationError) {
      dispatch(setFormValidity(false));
      dispatch(setShowErrorMessage(true));

      setSubmitError(validationError);
      return;
    }

    dispatch(setFormValidity(true));

    submitLock.current = true;
    setSubmitting(true);

    try {
      const formData = new FormData();

      formData.append("title", String(tempBlog.title ?? "").trim());

      formData.append("author", String(tempBlog.author ?? "").trim());

      formData.append("summary", String(tempBlog.summary ?? "").trim());

      formData.append("content", String(tempBlog.content ?? ""));

      formData.append("keywords", String(tempBlog.keywords ?? "").trim());

      if (selectedFile) {
        formData.append("images", selectedFile);
      }

      if (id) {
        await dispatch(
          updateBlog({
            id,
            data: formData,
          }),
        ).unwrap();
      } else {
        await dispatch(createBlog(formData)).unwrap();
      }

      dispatch(clearFormImages());
      dispatch(setFieldMode("fixed"));

      localStorage.removeItem("blog");

      setSelectedFile(null);

      navigate("/admin/blog");
    } catch {
      dispatch(setShowErrorMessage(true));

      setSubmitError(
        "Unable to save the blog. Please check your connection and permissions, then try again.",
      );
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const displayedImage = previewUrl || existingImage;

  return (
    <div className="bg-[rgba(75,0,130,0.1)] py-[24px]">
      <form
        className="flex flex-col pt-[24px] px-[20px] sm:px-[84px] lg:w-4/5 gap-[24px]"
        ref={ref}
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="text-[16px] sm:text-[24px] md:text-[28px] xl:text-[32px] font-bold font-Manrope text-[#4b0082] self-start">
          <Link to="/admin" className="text-[rgba(0,0,0,0.5)] hover">
            <span className="hover:underline underline-offset-8 font-semibold">
              Admin
            </span>{" "}
            <span>{"> "}</span>
          </Link>

          <Link to="/admin/blog" className="text-[rgba(0,0,0,0.5)] hover">
            <span className="hover:underline underline-offset-8 font-semibold">
              Blog
            </span>{" "}
            <span>{"> "}</span>
          </Link>

          {type === "create" ? "Create Blog" : "Edit Blog"}
        </div>

        {loadingBlog && (
          <p role="status" className="text-[#4b0082]">
            Loading blog...
          </p>
        )}

        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {submitError}
          </div>
        )}

        <fieldset
          disabled={submitting || loadingBlog || loadFailed}
          className="flex flex-col gap-[24px] min-w-0"
        >
          <AdminFormInput
            type="text"
            name="title"
            label="title"
            id="title"
            labelCustomStyle=""
            inputCustomStyle=""
            placeholder="Enter Blog Title"
            value={tempBlog.title || ""}
            onChange={onChange}
            mode={type}
            required
          />

          <AdminFormInput
            type="text"
            name="author"
            label="author"
            id="author"
            labelCustomStyle=""
            inputCustomStyle=""
            placeholder="Enter Blog Author"
            value={tempBlog.author || ""}
            onChange={onChange}
            mode={type}
            required
          />

          <AdminTextAreaInput
            label="summary"
            name="summary"
            labelCustomStyle=""
            inputCustomStyle=""
            placeholder="Enter short summary of blog"
            value={tempBlog.summary || ""}
            onChange={onChange}
            mode={type}
            required
          />

          <AdminFormInput
            label="image"
            type="file"
            name="image"
            id="image"
            accept="image/jpeg,image/png,image/webp"
            inputCustomStyle=""
            labelCustomStyle=""
            onChange={onSelectFile}
            max={1}
            mode={type}
          />

          <p className="text-sm text-gray-600">
            JPEG, PNG or WEBP. Maximum size: 5 MB.
          </p>

          {imageError && (
            <div role="alert">
              <p className="text-sm text-red-600">{imageError}</p>

              <button
                type="button"
                onClick={deleteImage}
                className="text-sm text-[#4b0082] underline"
              >
                Clear selection
              </button>
            </div>
          )}

          <AdminFormInput
            type="text"
            name="keywords"
            label="Keywords"
            id="keywords"
            labelCustomStyle=""
            inputCustomStyle=""
            placeholder="Enter keywords"
            value={tempBlog.keywords || ""}
            mode={type}
            required
            onChange={onChange}
          />

          {displayedImage && (
            <div className="flex flex-col gap-2">
              <div className="h-[200px]">
                <img
                  src={displayedImage}
                  alt="Blog cover preview"
                  className="object-contain h-full"
                  referrerPolicy="no-referrer"
                />
              </div>

              {selectedFile && (
                <button
                  type="button"
                  className="flex items-center gap-2 text-[#4b0082] self-start"
                  onClick={deleteImage}
                >
                  <FaTrash />
                  Remove selected image
                </button>
              )}

              {selectedFile && existingImage && (
                <p className="text-sm text-gray-600">
                  The selected image will replace the existing cover when saved.
                </p>
              )}
            </div>
          )}

          <QuillEditor
            label="Content"
            handleEditorChange={(value) => {
              if (!submitLock.current && !loadingBlog && !loadFailed) {
                handleEditorChange(value);
              }
            }}
            value={tempBlog.content}
          />

          <div className="flex gap-[8px]">
            {type === "detail" && (
              <button
                type="button"
                className="flex items-center justify-center py-[12px] px-[32px] bg-[#f2f2f2] shadow-sm rounded-[8px] font-Inter font-semibold text-[14px] leading-[100%] text-[#4b0082]"
                onClick={enableEdit}
              >
                Edit Blog
              </button>
            )}

            <button
              type="button"
              disabled={submitting || loadingBlog || loadFailed}
              className="flex items-center justify-center py-[12px] px-[32px] bg-[#4b0082] rounded-[8px] font-Inter font-semibold text-[14px] leading-[100%] text-[#f3f3f3] disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={handleSubmit}
            >
              {submitting
                ? "Saving..."
                : type === "create"
                  ? "Publish Blog"
                  : "Update Blog"}
            </button>
          </div>
        </fieldset>
      </form>
    </div>
  );
};

export default AdminBlogForm;
