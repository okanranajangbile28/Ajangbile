import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import "./index.css";
import "react-phone-input-2/lib/style.css";

import App, { AppRoutes } from "./App/App";
import store from "./App/store";
import { Provider } from "react-redux";

import { TranslationProvider } from "./translation/TranslationContext";
import CookieConsent from "./components/CookieConsent";
import "./utils/apiCredentials";
import { migrateLegacyAuthStorage } from "./utils/authStorage";

migrateLegacyAuthStorage();

const rootElement = document.getElementById("root") as HTMLElement;

const mountCookieConsent = () => {
  const consentElement = document.createElement("div");
  consentElement.id = "cookie-consent-root";
  document.body.appendChild(consentElement);

  createRoot(consentElement).render(
    <StrictMode>
      <CookieConsent />
    </StrictMode>,
  );
};

const mountClientApp = () => {
  createRoot(rootElement).render(
    <StrictMode>
      <Provider store={store}>
        <TranslationProvider>
          <App />
          <CookieConsent />
        </TranslationProvider>
      </Provider>
    </StrictMode>,
  );
};

const isPrerenderedOgboniRoute =
  rootElement.dataset.prerenderedPath === "/ogboni" &&
  window.location.pathname.replace(/\/+$/, "") === "/ogboni";

if (isPrerenderedOgboniRoute) {
  import("./pages/OgboniPage")
    .then(({ default: OgboniPage }) => {
      hydrateRoot(
        rootElement,
        <StrictMode>
          <Provider store={store}>
            <TranslationProvider deferStoredLanguage>
              <BrowserRouter>
                <AppRoutes prerenderedOgboniPage={<OgboniPage />} />
              </BrowserRouter>
            </TranslationProvider>
          </Provider>
        </StrictMode>,
      );

      mountCookieConsent();
    })
    .catch((error: unknown) => {
      console.error("Unable to hydrate the prerendered COAFN page:", error);
      mountClientApp();
    });
} else {
  mountClientApp();
}
