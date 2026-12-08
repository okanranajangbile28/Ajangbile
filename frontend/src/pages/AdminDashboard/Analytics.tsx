import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import {
  Activity,
  Eye,
  FileText,
  ShoppingBag,
  MousePointerClick,
  RefreshCw,
  TrendingUp,
} from "lucide-react";

interface AnalyticsReport {
  range: {
    days: number;
    from: string;
    to: string;
  };
  totals: {
    pageViews: number;
    blogViews: number;
    productViews: number;
    interactions: number;
  };
  daily: {
    day: string;
    consent: string;
    count: number;
  }[];
  topPages: {
    path: string;
    views: number;
  }[];
  interactions: {
    event: string;
    count: number;
  }[];
  privacy: {
    visitorProfilesCreated: boolean;
    persistentVisitorIdentifiersStored: boolean;
    rejectedConsentCollectionEnabled: boolean;
    note: string;
  };
}

interface GoogleAnalyticsReport {
  configured: boolean;
  range?: {
    days: number;
    from: string;
    to: string;
  };
  totals?: {
    activeUsers: number;
    sessions: number;
    pageViews: number;
    engagementRate: number;
  };
  topPages?: {
    path: string;
    views: number;
  }[];
  realtime?: {
    available: boolean;
    activeUsers: number;
    pageViews: number;
  };
}

const API_URL = import.meta.env.VITE_SERVER_URL;

const formatNumber = (value: number) => new Intl.NumberFormat().format(value);

const formatPercentage = (value: number) =>
  new Intl.NumberFormat(undefined, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value);

const formatEventName = (value: string) =>
  value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

const Analytics = () => {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [googleReport, setGoogleReport] =
    useState<GoogleAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [googleLoading, setGoogleLoading] = useState(true);
  const [error, setError] = useState("");
  const [googleError, setGoogleError] = useState("");

  const loadAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const response = await axios.get(`${API_URL}/api/analytics/report`, {
        params: { days },
        withCredentials: true,
      });

      if (response.data?.status !== "success" || !response.data?.data) {
        throw new Error("The analytics report could not be loaded.");
      }

      setReport(response.data.data as AnalyticsReport);
    } catch (err: unknown) {
      console.error("Analytics report error:", err);

      if (axios.isAxiosError<{ message?: string }>(err)) {
        const status = err.response?.status;
        const serverMessage = err.response?.data?.message;

        setError(
          status === 401 || status === 403
            ? "Your admin session may have expired. Please sign in again."
            : serverMessage || "Unable to load analytics. Please try again.",
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load analytics. Please try again.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, [days]);

  const loadGoogleAnalytics = useCallback(async () => {
    try {
      setGoogleLoading(true);
      setGoogleError("");

      const response = await axios.get(
        `${API_URL}/api/analytics/google-report`,
        {
          params: { days },
          withCredentials: true,
        },
      );

      if (response.data?.status !== "success" || !response.data?.data) {
        throw new Error("The Google Analytics report could not be loaded.");
      }

      setGoogleReport(response.data.data as GoogleAnalyticsReport);
    } catch (err: unknown) {
      console.error("Google Analytics report error:", err);

      if (axios.isAxiosError<{ message?: string }>(err)) {
        const status = err.response?.status;
        const serverMessage = err.response?.data?.message;

        setGoogleError(
          status === 401 || status === 403
            ? "Your admin session may have expired. Please sign in again."
            : serverMessage || "Unable to load Google Analytics. Please try again.",
        );
      } else {
        setGoogleError(
          err instanceof Error
            ? err.message
            : "Unable to load Google Analytics. Please try again.",
        );
      }
    } finally {
      setGoogleLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void loadAnalytics();
    void loadGoogleAnalytics();
  }, [loadAnalytics, loadGoogleAnalytics]);

  const dailyTotals = (report?.daily ?? []).reduce<
    { day: string; count: number }[]
  >((result, item) => {
    const existing = result.find((entry) => entry.day === item.day);

    if (existing) {
      existing.count += item.count;
    } else {
      result.push({
        day: item.day,
        count: item.count,
      });
    }

    return result;
  }, []);

  const maxDailyCount = Math.max(...dailyTotals.map((item) => item.count), 1);

  const statCards = [
    {
      title: "Total Page Views",
      value: report?.totals.pageViews ?? 0,
      icon: Eye,
      description: "Recorded page-view events",
    },
    {
      title: "Blog Views",
      value: report?.totals.blogViews ?? 0,
      icon: FileText,
      description: "Recorded blog-view events",
    },
    {
      title: "Product Views",
      value: report?.totals.productViews ?? 0,
      icon: ShoppingBag,
      description: "Recorded product-view events",
    },
    {
      title: "Interactions",
      value: report?.totals.interactions ?? 0,
      icon: MousePointerClick,
      description: "Recorded button and link clicks",
    },
  ];

  if (loading && !report) {
    return (
      <div className="p-8">
        <div className="flex items-center gap-3 text-purple-900">
          <RefreshCw className="animate-spin" size={22} />
          <p className="font-medium">Loading website analytics...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-purple-950">
            Website Analytics
          </h1>
          <p className="text-gray-500 mt-2">
            Monitor recorded activity across Ajangbile Heritage.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            className="border border-gray-300 rounded-lg px-4 py-3 bg-white outline-none focus:ring-2 focus:ring-purple-500"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 365 days</option>
          </select>

          <button
            type="button"
            onClick={() => {
              void loadAnalytics();
              void loadGoogleAnalytics();
            }}
            disabled={loading || googleLoading}
            className="flex items-center gap-2 bg-purple-950 text-white px-4 py-3 rounded-lg hover:bg-purple-800 disabled:opacity-50"
          >
            <RefreshCw
              size={17}
              className={loading || googleLoading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="mt-2 font-semibold underline"
          >
            Try again
          </button>
        </div>
      )}

      {report && (
        <>
          {/* Reporting period */}
          <div className="text-sm text-gray-500">
            Reporting period: <strong>{report.range.from}</strong> to{" "}
            <strong>{report.range.to}</strong>
          </div>

          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            {statCards.map((card) => {
              const Icon = card.icon;

              return (
                <div
                  key={card.title}
                  className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <div className="p-3 rounded-xl bg-purple-50 text-purple-900">
                      <Icon size={23} />
                    </div>
                    <TrendingUp size={19} className="text-green-600" />
                  </div>

                  <h2 className="text-3xl font-bold text-gray-900 mt-5">
                    {formatNumber(card.value)}
                  </h2>

                  <p className="font-semibold text-gray-700 mt-1">
                    {card.title}
                  </p>

                  <p className="text-sm text-gray-400 mt-2">
                    {card.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Google Analytics 4 */}
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-6">
            <div>
              <h2 className="text-xl font-bold text-gray-900">
                Google Analytics 4
              </h2>
              <p className="text-sm text-gray-500 mt-1">
                GA4 traffic reports for the selected period. Recent visits can
                take several hours to appear after they show in Realtime.
              </p>
            </div>

            {googleLoading && !googleReport && (
              <p className="text-gray-500">Loading Google Analytics data...</p>
            )}

            {googleError && (
              <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl">
                <p>{googleError}</p>
                <button
                  type="button"
                  onClick={() => void loadGoogleAnalytics()}
                  className="mt-2 font-semibold underline"
                >
                  Try again
                </button>
              </div>
            )}

            {googleReport && !googleReport.configured && (
              <div className="bg-purple-50 border border-purple-100 text-purple-950 p-4 rounded-xl">
                Google Analytics reporting is not connected to the admin yet.
              </div>
            )}

            {googleReport?.configured && googleReport.totals && (
              <>
                {googleReport.range && (
                  <p className="text-sm text-gray-500">
                    Reporting period: <strong>{googleReport.range.from}</strong>{" "}
                    to <strong>{googleReport.range.to}</strong>
                  </p>
                )}

                {googleReport.realtime && (
                  <div className="rounded-xl border border-purple-100 bg-purple-50 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-purple-950">
                        Live activity
                      </h3>
                      <span className="text-sm text-purple-800">
                        Last 30 minutes
                      </span>
                    </div>
                    {googleReport.realtime.available ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <p className="text-sm text-gray-700">
                          <strong>
                            {formatNumber(googleReport.realtime.activeUsers)}
                          </strong>{" "}
                          active users
                        </p>
                        <p className="text-sm text-gray-700">
                          <strong>
                            {formatNumber(googleReport.realtime.pageViews)}
                          </strong>{" "}
                          page views
                        </p>
                      </div>
                    ) : (
                      <p className="text-sm text-gray-700">
                        Live activity is temporarily unavailable. Historical
                        reports can still load.
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
                  {[
                    {
                      title: "Active Users",
                      value: formatNumber(googleReport.totals.activeUsers),
                    },
                    {
                      title: "Sessions",
                      value: formatNumber(googleReport.totals.sessions),
                    },
                    {
                      title: "Page Views",
                      value: formatNumber(googleReport.totals.pageViews),
                    },
                    {
                      title: "Engagement Rate",
                      value: formatPercentage(
                        googleReport.totals.engagementRate,
                      ),
                    },
                  ].map((metric) => (
                    <div
                      key={metric.title}
                      className="rounded-xl border border-gray-200 p-5"
                    >
                      <p className="text-2xl font-bold text-purple-950">
                        {metric.value}
                      </p>
                      <p className="text-sm font-semibold text-gray-700 mt-1">
                        {metric.title}
                      </p>
                    </div>
                  ))}
                </div>

                <div>
                  <h3 className="text-lg font-bold text-gray-900 mb-4">
                    Top Pages in Google Analytics
                  </h3>

                  {googleReport.topPages?.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="border-b text-gray-500 text-sm">
                            <th className="py-3 pr-4">Page</th>
                            <th className="py-3 text-right">Views</th>
                          </tr>
                        </thead>
                        <tbody>
                          {googleReport.topPages.map((page) => (
                            <tr key={page.path} className="border-b last:border-0">
                              <td className="py-4 pr-4 text-gray-800 break-all">
                                {page.path}
                              </td>
                              <td className="py-4 text-right font-semibold text-purple-950">
                                {formatNumber(page.views)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-gray-500">
                      No Google Analytics page views were recorded in this period.
                    </p>
                  )}
                </div>
              </>
            )}
          </section>

          {/* Daily activity */}
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-6">
              <Activity className="text-purple-900" />
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  Daily Website Activity
                </h2>
                <p className="text-sm text-gray-500">
                  Aggregate recorded events per day
                </p>
              </div>
            </div>

            {dailyTotals.length === 0 ? (
              <p className="text-gray-500 py-8 text-center">
                No recorded activity for this period yet.
              </p>
            ) : (
              <div className="space-y-4">
                {dailyTotals.map((item) => (
                  <div
                    key={item.day}
                    className="grid grid-cols-[90px_1fr_65px] gap-3 items-center"
                  >
                    <span className="text-xs text-gray-500">{item.day}</span>

                    <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-purple-700 rounded-full"
                        style={{
                          width: `${(item.count / maxDailyCount) * 100}%`,
                        }}
                      />
                    </div>

                    <span className="text-sm font-semibold text-gray-700 text-right">
                      {formatNumber(item.count)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Top pages */}
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-xl font-bold text-gray-900 mb-5">Top Pages</h2>

            {report.topPages.length === 0 ? (
              <p className="text-gray-500 py-6">No page views recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b text-gray-500 text-sm">
                      <th className="py-3 pr-4">Page</th>
                      <th className="py-3 text-right">Views</th>
                    </tr>
                  </thead>

                  <tbody>
                    {report.topPages.map((page) => (
                      <tr key={page.path} className="border-b last:border-0">
                        <td className="py-4 pr-4 text-gray-800 break-all">
                          {page.path}
                        </td>
                        <td className="py-4 text-right font-semibold text-purple-950">
                          {formatNumber(page.views)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Interactions */}
          <section className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-xl font-bold text-gray-900 mb-5">
              Website Interactions
            </h2>

            {report.interactions.length === 0 ? (
              <p className="text-gray-500 py-6">
                No marked button or link interactions have been recorded yet.
              </p>
            ) : (
              <div className="space-y-4">
                {report.interactions.map((item) => (
                  <div
                    key={item.event}
                    className="flex items-center justify-between gap-4 border-b last:border-0 pb-3"
                  >
                    <span className="text-gray-700">
                      {formatEventName(item.event)}
                    </span>

                    <span className="font-bold text-purple-950">
                      {formatNumber(item.count)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Privacy information */}
          <section className="bg-purple-50 border border-purple-100 rounded-2xl p-6">
            <h2 className="font-bold text-purple-950 mb-3">
              Analytics Privacy Information
            </h2>

            <ul className="space-y-2 text-sm text-gray-700">
              <li>
                Visitor profiles created:{" "}
                <strong>
                  {report.privacy.visitorProfilesCreated ? "Yes" : "No"}
                </strong>
              </li>

              <li>
                Persistent visitor identifiers stored:{" "}
                <strong>
                  {report.privacy.persistentVisitorIdentifiersStored
                    ? "Yes"
                    : "No"}
                </strong>
              </li>

              <li>
                Rejected-consent collection enabled:{" "}
                <strong>
                  {report.privacy.rejectedConsentCollectionEnabled
                    ? "Yes"
                    : "No"}
                </strong>
              </li>
            </ul>

            <p className="text-sm text-gray-600 mt-4">{report.privacy.note}</p>
          </section>
        </>
      )}
    </div>
  );
};

export default Analytics;
