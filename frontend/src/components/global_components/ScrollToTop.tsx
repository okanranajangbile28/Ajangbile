import { useCallback, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { isPublicAnalyticsPage } from "../../utils/analyticsRoutes";
import { trackFirstPartyEvent } from "../../utils/firstPartyAnalytics";

const CONSENT_KEY = "ajangbile_analytics_consent";
const CONSENT_EVENT = "ajangbile-consent-changed";
const ANALYTICS_READY_EVENT = "ajangbile-analytics-ready";

const ScrollToTop = () => {
  const location = useLocation();

  const lastTrackedKey = useRef<string | null>(null);
  const firstPartyTrackedKey = useRef<string | null>(null);

  const trackPageView = useCallback(() => {
    try {
      const consent = localStorage.getItem(CONSENT_KEY);

      if (!isPublicAnalyticsPage(location.pathname)) return;

      // First-party aggregate analytics.
      // Rejected-consent events remain disabled on the server
      // unless the privacy feature gate is explicitly enabled.
      if (
        (consent === "accepted" || consent === "rejected") &&
        firstPartyTrackedKey.current !== location.key
      ) {
        firstPartyTrackedKey.current = location.key;

        const normalizedPath =
          location.pathname.toLowerCase().replace(/\/+$/, "") || "/";

        let event: "page_view" | "blog_view" | "product_view" = "page_view";

        if (
          normalizedPath.startsWith("/blog/") ||
          normalizedPath.startsWith("/ogboni-blog/")
        ) {
          event = "blog_view";
        } else if (normalizedPath.startsWith("/shop/")) {
          event = "product_view";
        }

        void trackFirstPartyEvent(event, consent, location.pathname);
      }

      // Preserve existing Google Analytics consent behaviour.
      if (consent !== "accepted") return;
      if (typeof window.gtag !== "function") return;

      // Prevent duplicate Google Analytics tracking.
      if (lastTrackedKey.current === location.key) return;

      lastTrackedKey.current = location.key;

      window.gtag("event", "page_view", {
        page_path: location.pathname,
        page_location: `${window.location.origin}${location.pathname}${location.search}`,
        page_title: document.title,
      });
    } catch (error) {
      console.error("Analytics page tracking error:", error);
    }
  }, [location.key, location.pathname, location.search]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    const handleConsentChange = () => {
      try {
        const consent = localStorage.getItem(CONSENT_KEY);

        if (consent !== "accepted" && consent !== "rejected") {
          lastTrackedKey.current = null;
          firstPartyTrackedKey.current = null;
          return;
        }

        trackPageView();
      } catch (error) {
        console.error("Analytics consent error:", error);
      }
    };

    window.addEventListener(CONSENT_EVENT, handleConsentChange);
    window.addEventListener(ANALYTICS_READY_EVENT, handleConsentChange);

    trackPageView();

    return () => {
      window.removeEventListener(CONSENT_EVENT, handleConsentChange);
      window.removeEventListener(ANALYTICS_READY_EVENT, handleConsentChange);
    };
  }, [trackPageView]);

  // Track clicks only on elements explicitly marked for analytics.
  useEffect(() => {
    const handleTrackedClick = (event: MouseEvent) => {
      const target = event.target;

      if (!(target instanceof Element)) return;

      const element = target.closest("[data-analytics-event]");

      if (!element) return;

      const eventName = element.getAttribute("data-analytics-event");

      const allowedEvents = [
        "whatsapp_click",
        "phone_click",
        "enquiry_click",
        "outbound_click",
        "custom_click",
      ] as const;

      if (
        !eventName ||
        !allowedEvents.includes(eventName as (typeof allowedEvents)[number])
      ) {
        return;
      }

      const consent = localStorage.getItem(CONSENT_KEY);

      if (consent !== "accepted" && consent !== "rejected") return;

      void trackFirstPartyEvent(
        eventName as (typeof allowedEvents)[number],
        consent,
        window.location.pathname,
      );
    };

    document.addEventListener("click", handleTrackedClick);

    return () => {
      document.removeEventListener("click", handleTrackedClick);
    };
  }, []);

  return null;
};

export default ScrollToTop;
