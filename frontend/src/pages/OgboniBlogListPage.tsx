import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

import { SeoHead } from "../seo/SeoHead";

interface OgboniArticle {
  _id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string;
  category: string;
  published: boolean;
  createdAt: string;
}

const OgboniBlogListPage = () => {
  const [articles, setArticles] = useState<OgboniArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const loadArticles = async () => {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_SERVER_URL}/api/ogboni-blog`,
        );

        if (!response.ok) {
          throw new Error("Unable to load articles.");
        }

        const data = await response.json();
        const publishedArticles = Array.isArray(data.blogs)
          ? data.blogs.filter(
              (article: OgboniArticle) => article.published === true,
            )
          : [];

        setArticles(publishedArticles);
      } catch {
        setHasError(true);
      } finally {
        setLoading(false);
      }
    };

    void loadArticles();
  }, []);

  return (
    <>
      <SeoHead
        title="Ogboni Articles | COAFN | Ajangbile Heritage"
        description="Read publicly published articles about Ogboni, Yoruba heritage, tradition and culture from Ajangbile Heritage."
        canonicalPath="/ogboni-blog"
        pageType="CollectionPage"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "COAFN", path: "/ogboni" },
          { name: "Ogboni Articles", path: "/ogboni-blog" },
        ]}
      />
      <main className="min-h-screen bg-purple-950 text-white px-6 py-16">
        <div className="max-w-7xl mx-auto">
          <Link
            to="/ogboni"
            className="inline-flex items-center gap-2 text-yellow-300 mb-8 hover:text-white"
          >
            ← Back to COAFN
          </Link>

          <header className="text-center mb-14">
            <p className="text-yellow-400 uppercase tracking-[4px] font-semibold">
              Public articles
            </p>
            <h1 className="text-4xl md:text-5xl font-bold text-yellow-400 mt-3">
              Ogboni Articles
            </h1>
            <p className="text-gray-300 max-w-3xl mx-auto mt-5 text-lg leading-8">
              Explore publicly published articles about Ogboni and Yoruba
              heritage.
            </p>
          </header>

          {loading ? (
            <p className="text-center py-16 text-gray-300">
              Loading Ogboni articles...
            </p>
          ) : hasError ? (
            <p className="text-center py-16 text-red-200" role="status">
              Articles could not be loaded. Please try again later.
            </p>
          ) : articles.length === 0 ? (
            <p className="text-center py-16 text-gray-300">
              No Ogboni articles have been published yet.
            </p>
          ) : (
            <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
              {articles.map((article) => (
                <article
                  key={article._id}
                  className="bg-purple-900 border border-yellow-500/50 rounded-3xl overflow-hidden shadow-xl"
                >
                  {article.coverImage ? (
                    <img
                      src={article.coverImage}
                      alt={article.title}
                      className="w-full h-56 object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div
                      className="w-full h-56 bg-purple-800 flex items-center justify-center"
                      aria-hidden="true"
                    >
                      <span className="text-yellow-400 font-bold text-xl">
                        Ogboni
                      </span>
                    </div>
                  )}

                  <div className="p-7">
                    <p className="text-yellow-400 text-sm uppercase tracking-wider font-semibold mb-3">
                      {article.category}
                    </p>
                    <h2 className="text-2xl font-bold text-yellow-300 mb-4">
                      {article.title}
                    </h2>
                    <p className="text-gray-300 leading-7 mb-6">
                      {article.excerpt}
                    </p>
                    <Link
                      to={`/ogboni-blog/${article.slug}`}
                      className="inline-flex items-center gap-2 bg-yellow-500 text-purple-950 px-6 py-3 rounded-full font-bold hover:bg-yellow-400 transition"
                    >
                      Read Article
                      <ArrowRight size={18} />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  );
};

export default OgboniBlogListPage;
