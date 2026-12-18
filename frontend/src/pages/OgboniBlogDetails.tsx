import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  createBlogPostingSchema,
  SeoHead,
  SITE_ORIGIN,
} from "../seo/SeoHead";

interface OgboniBlog {
  _id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverImage: string;
  category: string;
  author: string;
  readingTime: number;
  views: number;
  createdAt: string;
  updatedAt?: string;
}

interface OgboniBlogResponse {
  blog: OgboniBlog;
  message?: string;
}

const OgboniBlogDetails = () => {
  const { slug } = useParams<{ slug: string }>();

  const [blog, setBlog] = useState<OgboniBlog | null>(null);
  const [loadState, setLoadState] = useState<
    "loading" | "loaded" | "not-found" | "unavailable"
  >("loading");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;

    const loadBlog = async () => {
      setLoadState("loading");
      setBlog(null);

      try {
        const res = await fetch(
          `${import.meta.env.VITE_SERVER_URL}/api/ogboni-blog/${slug}`,
        );

        if (res.status === 404) {
          if (active) setLoadState("not-found");
          return;
        }

        if (!res.ok) {
          throw new Error("Article service is temporarily unavailable.");
        }

        const data: OgboniBlogResponse = await res.json();

        if (!data.blog || typeof data.blog.title !== "string") {
          throw new Error("Article service returned an invalid response.");
        }

        if (active) {
          setBlog(data.blog);
          setLoadState("loaded");
        }

      } catch (err: unknown) {
        console.error("Failed to load Ogboni article:", err);
        if (active) setLoadState("unavailable");
      }
    };

    if (slug) {
      loadBlog();
    } else {
      setLoadState("not-found");
    }
    return () => {
      active = false;
    };
  }, [slug, retryKey]);

  if (loadState === "loading") {
    return (
      <>
        <SeoHead
          title="Ogboni Article | Ajangbile Heritage"
          description="Read a publicly published Ogboni article."
          canonicalPath={`/ogboni-blog/${slug || ""}`}
          pageType="Article"
        />
        <div className="py-24 text-center text-xl">
          Loading Ogboni article...
        </div>
      </>
    );
  }

  if (loadState === "not-found") {
    return (
      <>
        <SeoHead
          title="Ogboni Article Not Found | Ajangbile Heritage"
          description="This publicly published Ogboni article could not be found."
          canonicalPath={`/ogboni-blog/${slug || ""}`}
          robots="noindex, follow"
          pageType="Article"
        />
        <div className="max-w-4xl mx-auto px-6 py-24 text-center">
          <h1 className="text-3xl font-bold text-[#4b0082] mb-4">
            Article Not Found
          </h1>

          <p className="text-gray-600 mb-8">
            This publicly available Ogboni article could not be found.
          </p>

          <Link
            to="/ogboni"
            className="inline-block bg-[#4b0082] text-white px-6 py-3 rounded-full"
          >
            Back to Ogboni
          </Link>
        </div>
      </>
    );
  }

  if (loadState === "unavailable" || !blog) {
    return (
      <>
        <SeoHead
          title="Ogboni Article | Ajangbile Heritage"
          description="Read a publicly published Ogboni article."
          canonicalPath={`/ogboni-blog/${slug || ""}`}
          pageType="Article"
        />
        <div className="max-w-4xl mx-auto px-6 py-24 text-center">
          <h1 className="text-3xl font-bold text-[#4b0082] mb-4">
            Article temporarily unavailable
          </h1>
          <p className="text-gray-600 mb-8">Please try again in a moment.</p>
          <button
            type="button"
            onClick={() => setRetryKey((attempt) => attempt + 1)}
            className="text-[#4b0082] font-semibold hover:underline"
          >
            Try again
          </button>
        </div>
      </>
    );
  }

  const canonicalPath = `/ogboni-blog/${blog.slug}`;
  const articleUrl = `${SITE_ORIGIN}${canonicalPath}`;
  const articleSchema = createBlogPostingSchema({
    title: blog.title,
    description: blog.excerpt,
    url: articleUrl,
    image: blog.coverImage,
    author: blog.author,
    datePublished: blog.createdAt,
    dateModified: blog.updatedAt,
  });

  return (
    <>
      <SeoHead
        title={`${blog.title} | Ogboni | Ajangbile Heritage`}
        description={blog.excerpt}
        canonicalPath={canonicalPath}
        openGraphType="article"
        image={blog.coverImage}
        imageAlt={blog.title}
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "COAFN", path: "/ogboni" },
          { name: blog.title, path: canonicalPath },
        ]}
        jsonLd={[articleSchema]}
      />
      <article className="bg-purple-950 min-h-screen text-white">
      <div className="max-w-5xl mx-auto px-6 py-16">
        <Link
          to="/ogboni"
          className="inline-block text-yellow-400 mb-8 hover:text-yellow-300"
        >
          ← Back to Ogboni
        </Link>

        <div className="mb-8">
          <p className="text-yellow-400 uppercase tracking-wider font-semibold mb-3">
            {blog.category}
          </p>

          <h1 className="text-4xl md:text-6xl font-bold text-yellow-400 leading-tight">
            {blog.title}
          </h1>

          <div className="flex flex-wrap gap-4 mt-6 text-gray-300">
            <span>By {blog.author}</span>

            <span>•</span>

            <span>{new Date(blog.createdAt).toLocaleDateString()}</span>

            <span>•</span>

            <span>{blog.readingTime} min read</span>

            <span>•</span>

            <span>{blog.views} views</span>
          </div>
        </div>

        {blog.coverImage && (
          <img
            src={blog.coverImage}
            alt={blog.title}
            className="w-full max-h-[550px] object-cover rounded-3xl shadow-2xl mb-12"
          />
        )}

        <div className="bg-purple-900 rounded-3xl p-8 md:p-12 shadow-xl">
          <p className="text-xl text-yellow-200 leading-9 mb-10">
            {blog.excerpt}
          </p>

          <div className="text-gray-200 text-lg leading-9 whitespace-pre-line">
            {blog.content}
          </div>
        </div>

        <div className="mt-12">
          <Link
            to="/ogboni"
            className="inline-flex items-center bg-yellow-500 text-purple-950 px-8 py-3 rounded-full font-bold hover:bg-yellow-400 transition"
          >
            ← Back to Ogboni
          </Link>
        </div>
      </div>
      </article>
    </>
  );
};

export default OgboniBlogDetails;
