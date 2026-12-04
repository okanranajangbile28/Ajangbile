type AnalyticsEvent =
  | "page_view"
  | "blog_view"
  | "product_view"
  | "whatsapp_click"
  | "phone_click"
  | "enquiry_click"
  | "outbound_click"
  | "custom_click";

type ConsentStatus = "accepted" | "rejected";

const SERVER_URL = import.meta.env.VITE_SERVER_URL;

export const trackFirstPartyEvent = async (
  event: AnalyticsEvent,
  consent: ConsentStatus,
  path?: string,
): Promise<void> => {
  if (!SERVER_URL) {
    return;
  }

  const pagePath = path ?? window.location.pathname;

  try {
    await fetch(`${SERVER_URL}/api/analytics/collect`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event,
        consent,
        path: pagePath,
      }),
      keepalive: true,
    });
  } catch (error) {
    // Analytics must never interrupt normal website functionality.
    if (import.meta.env.DEV) {
      console.warn("First-party analytics event failed:", error);
    }
  }
};
