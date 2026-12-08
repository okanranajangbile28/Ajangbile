import { useEffect, useState } from "react";

const GA_ID = "G-H7SY293TGN";
const CONSENT_KEY = "ajangbile_analytics_consent";
const CONSENT_EVENT = "ajangbile-consent-changed";
const ANALYTICS_READY_EVENT = "ajangbile-analytics-ready";

type ConsentChoice = "accepted" | "rejected" | null;

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag?: (...args: unknown[]) => void;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

function enableAnalytics() {
  // Analytics must only run after explicit consent.
  if (localStorage.getItem(CONSENT_KEY) !== "accepted") {
    return;
  }

  window[`ga-disable-${GA_ID}`] = false;

  window.dataLayer = window.dataLayer || [];

  // Initialize Google Analytics only once.
  if (typeof window.gtag !== "function") {
    window.gtag = function (..._args: unknown[]) {
      // Match Google's gtag.js bootstrap: queue the arguments object.
      window.dataLayer.push(arguments);
    };

    window.gtag("js", new Date());

    window.gtag("config", GA_ID, {
      send_page_view: false,
    });
  }

  // Load Google's tracking script only once.
  if (!document.getElementById("ajangbile-ga4")) {
    const script = document.createElement("script");

    script.id = "ajangbile-ga4";
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;

    document.head.appendChild(script);
  }

  // Notify the page-view tracker.
  window.dispatchEvent(new Event(ANALYTICS_READY_EVENT));
}

function disableAnalytics() {
  // Disable tracking immediately when consent is rejected.
  window[`ga-disable-${GA_ID}`] = true;

  document.getElementById("ajangbile-ga4")?.remove();

  // Clear Google Analytics cookies.
  document.cookie = "_ga=; Max-Age=0; path=/; SameSite=Lax";

  document.cookie = `_ga_${GA_ID.replace(
    "G-",
    "",
  )}=; Max-Age=0; path=/; SameSite=Lax`;
}

export default function CookieConsent() {
  const [consent, setConsent] = useState<ConsentChoice>(() => {
    try {
      const saved = localStorage.getItem(CONSENT_KEY);

      return saved === "accepted" || saved === "rejected" ? saved : null;
    } catch {
      return null;
    }
  });

  const [showPreferences, setShowPreferences] = useState(false);

  useEffect(() => {
    if (consent === "accepted") {
      enableAnalytics();
    } else {
      disableAnalytics();
    }
  }, [consent]);

  const saveChoice = (choice: Exclude<ConsentChoice, null>) => {
    try {
      localStorage.setItem(CONSENT_KEY, choice);
    } catch {
      console.error("Unable to save analytics consent preference.");
    }

    setConsent(choice);
    setShowPreferences(false);

    window.dispatchEvent(new Event(CONSENT_EVENT));
  };

  const shouldShowBanner = consent === null || showPreferences;

  return (
    <>
      {shouldShowBanner && (
        <div
          role="region"
          aria-label="Analytics cookie preferences"
          style={{
            position: "fixed",
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 99999,
            background: "#ffffff",
            color: "#222222",
            padding: "20px",
            boxShadow: "0 -4px 20px rgba(0,0,0,0.15)",
            borderTop: "3px solid #4b0082",
          }}
        >
          <div
            style={{
              maxWidth: "1100px",
              margin: "0 auto",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "16px",
            }}
          >
            <div style={{ flex: "1 1 280px" }}>
              <strong>Ajangbile Heritage — Privacy Preferences</strong>

              <p style={{ margin: "8px 0", lineHeight: 1.6 }}>
                We use optional analytics to understand website traffic and
                improve our services. You can accept or reject analytics
                cookies. Your choice will not affect access to our website.
              </p>

              <a href="/privacy" style={{ color: "#4b0082" }}>
                Read our Privacy Policy
              </a>
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => saveChoice("rejected")}
                style={{
                  padding: "12px 22px",
                  borderRadius: "6px",
                  border: "1px solid #4b0082",
                  background: "#ffffff",
                  color: "#4b0082",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Reject
              </button>

              <button
                type="button"
                onClick={() => saveChoice("accepted")}
                style={{
                  padding: "12px 22px",
                  borderRadius: "6px",
                  border: "1px solid #4b0082",
                  background: "#4b0082",
                  color: "#ffffff",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Accept
              </button>

              {consent !== null && (
                <button
                  type="button"
                  onClick={() => setShowPreferences(false)}
                  style={{
                    padding: "12px",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  Close
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {consent !== null && !showPreferences && (
        <button
          type="button"
          onClick={() => setShowPreferences(true)}
          aria-label="Change cookie preferences"
          style={{
            position: "fixed",
            bottom: "16px",
            right: "16px",
            zIndex: 9998,
            padding: "5px 9px",
            borderRadius: "20px",
            border: "1px solid #4b0082",
            background: "#ffffff",
            color: "#4b0082",
            cursor: "pointer",
            fontSize: "11px",
            lineHeight: 1.2,
          }}
        >
          Cookie Settings
        </button>
      )}
    </>
  );
}
