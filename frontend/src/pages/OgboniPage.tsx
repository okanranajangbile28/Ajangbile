import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Landmark, UserPlus, ArrowRight } from "lucide-react";

const coafnLogo = "/images/coafn-logo.png";
const eldersImage = "/images/ogboni-elders.jpg";

interface OgboniBlog {
  _id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverImage: string;
  category: string;
  featured: boolean;
  published: boolean;
  createdAt: string;
}

const values = [
  {
    title: "Wisdom",
    description:
      "We value knowledge, deep understanding and wise judgement in all matters.",
  },
  {
    title: "Integrity",
    description:
      "We uphold truth, honesty and moral uprightness in all our dealings.",
  },
  {
    title: "Heritage",
    description:
      "We preserve and promote Yoruba culture, traditions and sacred teachings.",
  },
  {
    title: "Loyalty",
    description:
      "We remain faithful to our fraternity, our people and our shared values.",
  },
  {
    title: "Growth",
    description:
      "We encourage continuous personal, spiritual and communal development.",
  },
  {
    title: "Unity",
    description:
      "We foster peace, brotherhood and harmony among members and society.",
  },
];

function OgboniPage() {
  const [blogs, setBlogs] = useState<OgboniBlog[]>([]);
  const [blogsLoading, setBlogsLoading] = useState(true);

  useEffect(() => {
    const loadOgboniBlogs = async () => {
      try {
        const res = await fetch(
          `${import.meta.env.VITE_SERVER_URL}/api/ogboni-blog`,
        );

        if (!res.ok) {
          throw new Error("Failed to load Ogboni blogs");
        }

        const data = await res.json();

        setBlogs(data.blogs || []);
      } catch (error) {
        console.error("Failed to load Ogboni blogs:", error);
      } finally {
        setBlogsLoading(false);
      }
    };

    loadOgboniBlogs();
  }, []);

  return (
    <div className="min-h-screen bg-purple-950 text-white pt-4 pb-16 px-4 sm:pt-10 sm:px-6">
      <div className="max-w-7xl mx-auto">
        {/* =====================================================
            HEADER
        ===================================================== */}

        {/* TOP RIGHT ACTION BUTTONS */}
        <div className="flex justify-end gap-2 mb-2 sm:gap-3 sm:mb-6">
          {/* LOGIN */}
          <Link
            to="/ogboni-membership-check"
            className="inline-flex items-center justify-center px-2.5 py-1 text-xs sm:px-6 sm:py-2.5 sm:text-base rounded-full border-2 border-yellow-500 text-yellow-300 font-bold hover:bg-yellow-500 hover:text-purple-950 transition duration-300 shadow-lg"
          >
            Login
          </Link>

          {/* APPLY NOW */}
          <Link
            to="/ogboni-membership-check"
            className="inline-flex items-center justify-center px-2.5 py-1 text-xs sm:px-6 sm:py-2.5 sm:text-base rounded-full bg-yellow-500 text-purple-950 font-bold hover:bg-yellow-400 transition duration-300 shadow-lg"
          >
            Apply Now
          </Link>
        </div>

        {/* =====================================================
            MAIN HEADER / LOGO
        ===================================================== */}

        <div className="flex flex-col md:flex-row items-center gap-8 mb-16">
          <img
            src={coafnLogo}
            alt="Confederation of Ogboni Aborigine Fraternity of Nigeria logo"
            className="w-40 h-40 object-contain"
          />

          <div>
            <h1 className="text-3xl md:text-6xl font-bold leading-tight text-yellow-400">
              Confederation of Ogboni Aborigine Fraternity of Nigeria (COAFN)
            </h1>

            <p className="mt-6 text-xl italic text-yellow-200">
              Preserving Yoruba culture, wisdom, leadership, truth and sacred
              traditions for future generations.
            </p>
          </div>
        </div>

        {/* =====================================================
            ABOUT
        ===================================================== */}

        <div className="grid md:grid-cols-2 gap-12 items-center mb-20">
          <div>
            <h2 className="text-4xl font-bold text-yellow-400 mb-6">
              About COAFN and Ajangbile Heritage
            </h2>

            <p className="text-lg leading-9 text-gray-200">
              The Confederation of Ogboni Aborigine Fraternity of Nigeria
              (COAFN) is part of Ajangbile Heritage's organizational structure
              and activities. Ajangbile Heritage shares public information
              about COAFN, the Ogboni Aborigine Fraternity in Nigeria, and
              Yoruba Ogboni heritage.
              <br />
              <br />
              The public values presented here include wisdom, integrity,
              heritage, loyalty, growth and unity. This page introduces the
              Confederation and its publicly shared connection to Ajangbile
              Heritage.
              <br />
              <br />
              Existing members can visit the{" "}
              <Link
                to="/ogboni-membership-check"
                className="text-yellow-300 underline underline-offset-4 hover:text-yellow-200"
              >
                Iledi Ajangbile members' portal
              </Link>
              .
              <br />
              <br />
              Application approval and formal initiation are separate stages.
              The Iledi Ajangbile portal is for initiated Ogboni members who
              already have login accounts.
            </p>
          </div>

          <div>
            <img
              src={eldersImage}
              alt="Paired Ogboni figures joined by a chain on a display base"
              className="rounded-3xl shadow-2xl w-full"
              loading="lazy"
              decoding="async"
            />
          </div>
        </div>

        {/* =====================================================
            HISTORICAL CONTEXT AND REFERENCES
        ===================================================== */}

        <section
          aria-labelledby="ogboni-history-heading"
          className="mb-20 rounded-3xl border border-yellow-500/50 bg-purple-900/70 p-6 sm:p-10"
        >
          <h2
            id="ogboni-history-heading"
            className="text-3xl sm:text-4xl font-bold text-yellow-400 mb-5"
          >
            Yoruba Ògbóni History and Cultural Context
          </h2>

          <div className="space-y-5 text-gray-200 leading-8">
            <p>
              Ògbóni, also known as Òṣùgbó in some Yoruba contexts, has a long
              and locally varied history. Research on Oyo documents historical
              political, judicial and religious roles associated with its
              Ògbóni institution. The Harn Museum of Art also describes Yoruba
              Ògbóni/Òsùgbó traditions and their historical connections with
              community life, justice and well-being. These accounts concern
              particular historical settings and should not be treated as a
              description of every modern fraternity.
            </p>

            <p>
              Scholarship has also examined Aborigine Ògbóni in relation to
              Yoruba oral tradition and cultural practice. This research
              provides cultural context and is not a complete profile of the
              present-day COAFN organization.
            </p>
          </div>

          <div className="mt-7 border-t border-yellow-500/30 pt-5">
            <h3 className="text-xl font-bold text-yellow-300 mb-3">
              Further reading
            </h3>
            <ul className="space-y-3 text-gray-200 leading-7">
              <li>
                Peter Morton-Williams, “The Yoruba Ogboni Cult in Oyo,”{" "}
                <a
                  href="https://www.cambridge.org/core/journals/africa/article/abs/yoruba-ogboni-cult-in-oyo/7FCE09DE6398DE55DE5785C970EDCCD6"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-yellow-300 underline underline-offset-4 hover:text-yellow-200"
                >
                  <em>Africa</em>, Cambridge University Press
                </a>
                .
              </li>
              <li>
                Susan Cooksey, “The Faces of Justice and Peace: Arts of the
                Yoruba Ògbóni/Òsùgbó Society,”{" "}
                <a
                  href="https://harn.ufl.edu/resources/the-faces-of-justice-and-peace-arts-of-the-yoruba-ogboni-osugbo-society/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-yellow-300 underline underline-offset-4 hover:text-yellow-200"
                >
                  Harn Museum of Art, University of Florida
                </a>
                .
              </li>
              <li>
                Adebayoowa Isiaka Alimi-Adeniran, “A Cultural Analysis on the
                Use of Yorùbá Orature in Initiation Rites into Aborigine Ògbóni
                Fraternity,” 2021,{" "}
                <a
                  href="https://lasujournalofafricanstudies.org.ng/files/1660426796.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-yellow-300 underline underline-offset-4 hover:text-yellow-200"
                >
                  <em>Ọpáńbàtà: LASU Journal of African Studies</em>
                </a>
                .
              </li>
            </ul>
          </div>
        </section>

        {/* =====================================================
            CORE VALUES
        ===================================================== */}

        <div className="mb-24">
          <h2 className="text-4xl text-center font-bold text-yellow-400 mb-12">
            Our Core Values
          </h2>

          <div className="grid md:grid-cols-3 gap-8">
            {values.map((value, index) => (
              <div
                key={index}
                className="bg-purple-900 border border-yellow-500 rounded-2xl p-8 text-center shadow-lg"
              >
                <h3 className="text-2xl font-bold text-yellow-300 mb-4">
                  {value.title}
                </h3>

                <p className="text-gray-300">{value.description}</p>
              </div>
            ))}
          </div>
        </div>

        {/* =====================================================
            OGBONI ARTICLES
        ===================================================== */}

        <section className="mb-24">
          <div className="w-full max-w-4xl mx-auto text-center mb-12 px-4">
            <p className="text-yellow-400 uppercase tracking-[4px] font-semibold">
              Ogboni Knowledge
            </p>

            <h2 className="text-4xl md:text-5xl font-bold text-yellow-400 mt-3">
              Ogboni Articles
            </h2>

            <p className="text-gray-300 max-w-3xl mx-auto mt-5 text-lg leading-8 text-center">
              Explore articles about Ogboni history, tradition, spirituality,
              culture, teachings and important developments.
            </p>
          </div>

          {blogsLoading ? (
            <div className="text-center py-16 text-gray-300 text-lg">
              Loading Ogboni articles...
            </div>
          ) : blogs.length === 0 ? (
            <div className="text-center py-16 bg-purple-900 rounded-3xl border border-purple-800">
              <h3 className="text-2xl font-bold text-yellow-300 mb-3">
                Ogboni Articles Coming Soon
              </h3>

              <p className="text-gray-300">
                New articles and teachings will appear here when published.
              </p>
            </div>
          ) : (
            <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
              {blogs.slice(0, 6).map((blog) => (
                <article
                  key={blog._id}
                  className="bg-purple-900 border border-yellow-500/50 rounded-3xl overflow-hidden shadow-xl hover:-translate-y-1 transition duration-300"
                >
                  {blog.coverImage ? (
                    <img
                      src={blog.coverImage}
                      alt={blog.title}
                      className="w-full h-56 object-cover"
                    />
                  ) : (
                    <div className="w-full h-56 bg-purple-800 flex items-center justify-center">
                      <img
                        src={coafnLogo}
                        alt="Ogboni"
                        className="w-28 h-28 object-contain opacity-60"
                      />
                    </div>
                  )}

                  <div className="p-7">
                    <p className="text-yellow-400 text-sm uppercase tracking-wider font-semibold mb-3">
                      {blog.category}
                    </p>

                    <h3 className="text-2xl font-bold text-yellow-300 mb-4">
                      {blog.title}
                    </h3>

                    <p className="text-gray-300 leading-7 mb-6">
                      {blog.excerpt}
                    </p>

                    <Link
                      to={`/ogboni-blog/${blog.slug}`}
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

          <div className="text-center mt-12">
            <Link
              to="/ogboni-blog"
              className="inline-flex items-center gap-2 border-2 border-yellow-500 text-yellow-300 px-8 py-3 rounded-full font-bold hover:bg-yellow-500 hover:text-purple-950 transition"
            >
              View All Ogboni Articles
              <ArrowRight size={18} />
            </Link>
          </div>
        </section>

        {/* =====================================================
            PORTAL OPTIONS / BEGIN YOUR JOURNEY
        ===================================================== */}

        <section id="portal-options" className="scroll-mt-24 mb-12">
          {/* SECTION INTRODUCTION */}

          <div className="w-full max-w-4xl mx-auto text-center mb-12 px-4">
            <h2 className="text-4xl font-bold text-yellow-400 mb-5">
              Begin Your Journey
            </h2>

            <p className="text-lg text-gray-300 max-w-3xl mx-auto">
              Whether you are an existing member of Iledi Ajangbile or wish to
              begin your journey into the fraternity, choose one of the options
              below.
            </p>
          </div>

          {/* ORIGINAL PORTAL CARDS */}
          {/* Both cards now pass through the membership question page. */}

          <div className="grid md:grid-cols-2 gap-10">
            {/* =================================================
                ILEDI AJANGBILE
            ================================================= */}

            <Link
              id="iledi-card"
              to="/ogboni-membership-check"
              className="group bg-purple-900 border border-yellow-500 rounded-3xl p-10 text-center shadow-xl hover:scale-105 hover:bg-purple-800 transition duration-300"
            >
              <div className="flex justify-center mb-6">
                <Landmark
                  size={70}
                  className="text-yellow-400 group-hover:scale-110 transition"
                />
              </div>

              <h3 className="text-3xl font-bold text-yellow-300 mb-5">
                Iledi Ajangbile
              </h3>

              <p className="text-gray-300 leading-8 mb-8">
                Access the official members' portal to log in, create your
                account after approval, and stay connected with fraternity
                activities.
              </p>

              <span className="inline-block bg-yellow-500 text-black px-8 py-3 rounded-full font-bold">
                Enter Iledi →
              </span>
            </Link>

            {/* =================================================
                BECOME A MEMBER
            ================================================= */}

            <Link
              id="become-member-card"
              to="/ogboni-membership-check"
              className="group bg-purple-900 border border-yellow-500 rounded-3xl p-10 text-center shadow-xl hover:scale-105 hover:bg-purple-800 transition duration-300"
            >
              <div className="flex justify-center mb-6">
                <UserPlus
                  size={70}
                  className="text-yellow-400 group-hover:scale-110 transition"
                />
              </div>

              <h3 className="text-3xl font-bold text-yellow-300 mb-5">
                Become a Member
              </h3>

              <p className="text-gray-300 leading-8 mb-8">
                Submit your membership application and begin your journey toward
                becoming part of the Confederation of Ogboni Aborigine
                Fraternity.
              </p>

              <span className="inline-block border-2 border-yellow-500 text-yellow-300 px-8 py-3 rounded-full font-bold group-hover:bg-yellow-500 group-hover:text-black transition">
                Apply Now →
              </span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

export default OgboniPage;
