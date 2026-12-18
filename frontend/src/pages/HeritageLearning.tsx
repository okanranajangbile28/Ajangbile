import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Heart,
  HandHeart,
  ShieldCheck,
  Users,
  Sprout,
  Scale,
  Crown,
  Quote,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import MemberPortalLayout from "../components/member/MemberPortalLayout";

type LearningContent = {
  hero: { badge: string; title: string; description: string };
  introduction: { title: string; paragraphs: string[] };
  principles: {
    eyebrow: string;
    title: string;
    description: string;
    items: { icon: string; title: string; description: string }[];
  };
  society: {
    eyebrow: string;
    title: string;
    description: string;
    principles: string[];
  };
  legacy: { eyebrow: string; title: string; paragraphs: string[] };
  brotherhood: { title: string; description: string; tagline: string };
};

const principleIcons = {
  scale: Scale,
  shield: ShieldCheck,
  crown: Crown,
  hand: HandHeart,
  heart: Heart,
  users: Users,
  sprout: Sprout,
};

const HeritageLearning = () => {
  const navigate = useNavigate();
  const [content, setContent] = useState<LearningContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadContent = useCallback(async () => {
    const token = localStorage.getItem("ogboniToken");

    if (!token) {
      navigate("/ogboni-membership-check", { replace: true });
      return;
    }

    setLoading(true);
    setLoadError(false);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_SERVER_URL}/api/ogboni/learning`,
        {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        },
      );

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem("ogboniMember");
        localStorage.removeItem("ogboniToken");
        navigate("/ogboni-membership-check", { replace: true });
        return;
      }

      const data = await response.json();

      if (!response.ok || data?.success !== true || !data?.content) {
        throw new Error("Member learning content is unavailable.");
      }

      setContent(data.content as LearningContent);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    void loadContent();
  }, [loadContent]);

  if (loading || loadError || !content) {
    return (
      <MemberPortalLayout>
        <section className="mx-auto flex min-h-[360px] max-w-4xl items-center justify-center rounded-2xl bg-white p-8 text-center shadow-sm ring-1 ring-gray-200">
          {loading ? (
            <div role="status" aria-live="polite">
              <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-4 border-purple-100 border-t-purple-900" />
              <p className="text-gray-600">Loading member learning content...</p>
            </div>
          ) : (
            <div>
              <h1 className="text-2xl font-bold text-purple-950">
                Unable to load member learning content
              </h1>
              <p className="mt-3 text-gray-600">
                Please retry after confirming your member session is active.
              </p>
              <button
                type="button"
                onClick={() => void loadContent()}
                className="mt-6 rounded-lg bg-purple-900 px-6 py-3 font-semibold text-white hover:bg-purple-800"
              >
                Retry
              </button>
            </div>
          )}
        </section>
      </MemberPortalLayout>
    );
  }

  return (
    <MemberPortalLayout>
      <div className="mx-auto max-w-6xl">
        <Link
          to="/ogboni-dashboard"
          className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-purple-900 transition hover:text-purple-700"
        >
          <ArrowLeft size={16} />
          Back to Dashboard
        </Link>

        <section className="relative overflow-hidden rounded-3xl bg-purple-950 px-6 py-12 text-white shadow-xl sm:px-10 lg:px-14 lg:py-16">
          <div className="absolute -right-20 -top-20 h-56 w-56 rounded-full bg-yellow-400/10" />
          <div className="absolute -bottom-24 -left-20 h-64 w-64 rounded-full bg-yellow-400/10" />
          <div className="relative max-w-4xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-yellow-400/30 bg-yellow-400/10 px-4 py-2 text-xs font-bold uppercase tracking-[0.16em] text-yellow-300">
              <BookOpen size={15} />
              {content.hero.badge}
            </div>
            <h1 className="text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
              {content.hero.title}
            </h1>
            <p className="mt-6 max-w-3xl text-base leading-8 text-purple-100 sm:text-lg">
              {content.hero.description}
            </p>
          </div>
        </section>

        <section className="mt-10 rounded-3xl border border-purple-100 bg-white p-6 shadow-sm sm:p-8 lg:p-10">
          <div className="mx-auto max-w-4xl text-center">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-purple-100 text-purple-900">
              <ShieldCheck size={27} />
            </div>
            <h2 className="text-2xl font-bold text-purple-950 sm:text-3xl">
              {content.introduction.title}
            </h2>
            {content.introduction.paragraphs.map((paragraph) => (
              <p
                key={paragraph}
                className="mt-5 text-base leading-8 text-gray-600 sm:text-lg"
              >
                {paragraph}
              </p>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <div className="mb-7 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-purple-700">
              {content.principles.eyebrow}
            </p>
            <h2 className="mt-2 text-2xl font-bold text-purple-950 sm:text-3xl">
              {content.principles.title}
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-gray-600">
              {content.principles.description}
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {content.principles.items.map((principle) => {
              const Icon =
                principleIcons[principle.icon as keyof typeof principleIcons] ??
                ShieldCheck;

              return (
                <article
                  key={principle.title}
                  className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
                >
                  <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-purple-100 text-purple-900">
                    <Icon size={23} />
                  </div>
                  <h3 className="text-xl font-bold text-purple-950">
                    {principle.title}
                  </h3>
                  <p className="mt-3 leading-7 text-gray-600">
                    {principle.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="mt-10 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-gray-200">
          <div className="grid lg:grid-cols-2">
            <div className="bg-purple-900 p-7 text-white sm:p-10">
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-yellow-400 text-purple-950">
                <Users size={23} />
              </div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-yellow-300">
                {content.society.eyebrow}
              </p>
              <h2 className="mt-3 text-2xl font-bold sm:text-3xl">
                {content.society.title}
              </h2>
              <p className="mt-5 leading-8 text-purple-100">
                {content.society.description}
              </p>
            </div>
            <div className="p-7 sm:p-10">
              <ul className="space-y-5">
                {content.society.principles.map((principle) => (
                  <li
                    key={principle}
                    className="flex items-start gap-3 text-gray-700"
                  >
                    <div className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-100 text-purple-900">
                      <ShieldCheck size={14} />
                    </div>
                    <span className="leading-7">{principle}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mt-10 rounded-3xl border border-yellow-200 bg-yellow-50 p-7 shadow-sm sm:p-10">
          <div className="mx-auto max-w-4xl text-center">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-purple-900 text-yellow-400">
              <Sprout size={27} />
            </div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-purple-800">
              {content.legacy.eyebrow}
            </p>
            <h2 className="mt-2 text-2xl font-bold text-purple-950 sm:text-3xl">
              {content.legacy.title}
            </h2>
            {content.legacy.paragraphs.map((paragraph) => (
              <p
                key={paragraph}
                className="mt-5 text-base leading-8 text-gray-700 sm:text-lg"
              >
                {paragraph}
              </p>
            ))}
          </div>
        </section>

        <section className="mt-10 rounded-3xl bg-gray-900 px-7 py-10 text-center text-white shadow-xl sm:px-10 sm:py-14">
          <Quote className="mx-auto mb-5 text-yellow-400" size={34} />
          <h2 className="text-2xl font-bold sm:text-3xl">
            {content.brotherhood.title}
          </h2>
          <p className="mx-auto mt-5 max-w-3xl text-base leading-8 text-gray-300 sm:text-lg">
            {content.brotherhood.description}
          </p>
          <div className="mx-auto mt-8 h-px max-w-xs bg-yellow-400/40" />
          <p className="mt-6 text-sm font-semibold uppercase tracking-[0.18em] text-yellow-400">
            {content.brotherhood.tagline}
          </p>
        </section>
      </div>
    </MemberPortalLayout>
  );
};

export default HeritageLearning;
