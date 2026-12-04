import { useCallback, useEffect, useRef, useState } from "react";

import axios from "axios";

import { Save, DollarSign, RefreshCw } from "lucide-react";

interface Pricing {
  applicationFee: number;
  basicInitiation: number;
  standardInitiation: number;
  premiumInitiation: number;
  opeleConsultation: number;
  ikinConsultation: number;
  oneHourConsultation: number;
}

type PricingInput = Record<keyof Pricing, string>;

type StatusMessage = {
  type: "success" | "error" | "info";
  text: string;
};

const serverUrl = import.meta.env.VITE_SERVER_URL;

const API_URL = `${serverUrl}/api/pricing`;

const MAX_PRICE = 1000000;

const pricingFields: (keyof Pricing)[] = [
  "applicationFee",
  "basicInitiation",
  "standardInitiation",
  "premiumInitiation",
  "opeleConsultation",
  "ikinConsultation",
  "oneHourConsultation",
];

const emptyPricing: PricingInput = {
  applicationFee: "",
  basicInitiation: "",
  standardInitiation: "",
  premiumInitiation: "",
  opeleConsultation: "",
  ikinConsultation: "",
  oneHourConsultation: "",
};

const membershipPricing = [
  {
    label: "Application Fee",
    field: "applicationFee" as const,
  },
  {
    label: "Basic Initiation Package",
    field: "basicInitiation" as const,
  },
  {
    label: "Standard Initiation Package",
    field: "standardInitiation" as const,
  },
  {
    label: "Premium Initiation Package",
    field: "premiumInitiation" as const,
  },
];

const consultationPricing = [
  {
    label: "Opele Consultation",
    field: "opeleConsultation" as const,
  },
  {
    label: "Ikin Consultation",
    field: "ikinConsultation" as const,
  },
  {
    label: "1-Hour Consultation & Discussion",
    field: "oneHourConsultation" as const,
  },
];

const allPricingItems = [...membershipPricing, ...consultationPricing];

// ======================================================
// ADMIN AUTHENTICATION
// ======================================================

const getAdminAuthConfig = () => {
  const token = localStorage.getItem("token");

  if (!token) {
    throw new Error("Administrator login required.");
  }

  return {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    withCredentials: true,
  };
};

// ======================================================
// PRICE VALIDATION
// ======================================================

const isValidPrice = (value: number): boolean => {
  return (
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_PRICE &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.000001
  );
};

const parsePrice = (value: unknown): number => {
  if (typeof value !== "number" && typeof value !== "string") {
    throw new Error("Invalid pricing data.");
  }

  if (typeof value === "string" && !/^\d+(\.\d{1,2})?$/.test(value.trim())) {
    throw new Error("Invalid pricing data.");
  }

  const price = Number(value);

  if (!isValidPrice(price)) {
    throw new Error("Invalid pricing data.");
  }

  return price;
};

const parsePricing = (value: unknown): Pricing => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid pricing response.");
  }

  const source = value as Record<string, unknown>;

  return {
    applicationFee: parsePrice(source.applicationFee),

    basicInitiation: parsePrice(source.basicInitiation),

    standardInitiation: parsePrice(source.standardInitiation),

    premiumInitiation: parsePrice(source.premiumInitiation),

    opeleConsultation: parsePrice(source.opeleConsultation),

    ikinConsultation: parsePrice(source.ikinConsultation),

    oneHourConsultation: parsePrice(source.oneHourConsultation),
  };
};

const toPricingInput = (pricing: Pricing): PricingInput => ({
  applicationFee: String(pricing.applicationFee),
  basicInitiation: String(pricing.basicInitiation),
  standardInitiation: String(pricing.standardInitiation),
  premiumInitiation: String(pricing.premiumInitiation),
  opeleConsultation: String(pricing.opeleConsultation),
  ikinConsultation: String(pricing.ikinConsultation),
  oneHourConsultation: String(pricing.oneHourConsultation),
});

const formatPrice = (price: number): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(price);

// ======================================================
// SAFE ERROR MESSAGES
// ======================================================

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;

    switch (status) {
      case 400:
        return "Invalid pricing information.";

      case 401:
        return "Your administrator session has expired. Please log in again.";

      case 403:
        return "You do not have permission to manage pricing.";

      case 409:
        return "Pricing has changed. Refresh the page before trying again.";

      case 429:
        return "Too many requests. Please wait before trying again.";

      default:
        return fallback;
    }
  }

  if (
    error instanceof Error &&
    error.message === "Administrator login required."
  ) {
    return "Please log in as an administrator.";
  }

  return fallback;
};

// ======================================================
// MAIN COMPONENT
// ======================================================

const AllPricing = () => {
  const [pricing, setPricing] = useState<PricingInput>({
    ...emptyPricing,
  });

  const [originalPricing, setOriginalPricing] = useState<Pricing | null>(null);

  const [loading, setLoading] = useState(true);

  const [saving, setSaving] = useState(false);

  const [loadFailed, setLoadFailed] = useState(false);

  const [message, setMessage] = useState<StatusMessage | null>(null);

  const saveLock = useRef(false);

  const loadRequestId = useRef(0);

  const loadController = useRef<AbortController | null>(null);

  // ====================================================
  // LOAD CURRENT DATABASE PRICING
  // ====================================================

  const loadPricing = useCallback(async () => {
    if (saveLock.current) {
      return;
    }

    loadController.current?.abort();

    const controller = new AbortController();

    loadController.current = controller;

    const requestId = ++loadRequestId.current;

    try {
      setLoading(true);
      setLoadFailed(false);
      setMessage(null);
      setOriginalPricing(null);

      const response = await axios.get(API_URL, {
        withCredentials: true,
        signal: controller.signal,
      });

      const loadedPricing = parsePricing(response.data?.pricing);

      if (controller.signal.aborted || requestId !== loadRequestId.current) {
        return;
      }

      setPricing(toPricingInput(loadedPricing));

      setOriginalPricing(loadedPricing);
    } catch (error) {
      if (controller.signal.aborted || requestId !== loadRequestId.current) {
        return;
      }

      setPricing({ ...emptyPricing });

      setOriginalPricing(null);

      setLoadFailed(true);

      setMessage({
        type: "error",
        text: getErrorMessage(
          error,
          "Unable to load current pricing. Saving has been disabled.",
        ),
      });
    } finally {
      if (!controller.signal.aborted && requestId === loadRequestId.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadPricing();

    return () => {
      loadRequestId.current += 1;
      loadController.current?.abort();
    };
  }, [loadPricing]);

  // ====================================================
  // DETECT UNSAVED CHANGES
  // ====================================================

  const hasChanges =
    originalPricing !== null &&
    pricingFields.some((field) => {
      const value = pricing[field].trim();

      return value === "" || Number(value) !== originalPricing[field];
    });

  // ====================================================
  // HANDLE INPUT
  // ====================================================

  const handleChange = (field: keyof Pricing, value: string) => {
    if (
      saving ||
      loading ||
      loadFailed ||
      !originalPricing ||
      saveLock.current
    ) {
      return;
    }

    setPricing((current) => ({
      ...current,
      [field]: value,
    }));

    setMessage(null);
  };

  // ====================================================
  // REFRESH PRICING
  // ====================================================

  const handleRefresh = () => {
    if (saving || saveLock.current) {
      return;
    }

    if (
      hasChanges &&
      !window.confirm(
        "Discard your unsaved pricing changes and reload current prices?",
      )
    ) {
      return;
    }

    void loadPricing();
  };

  // ====================================================
  // RESET UNSAVED CHANGES
  // ====================================================

  const handleReset = () => {
    if (!originalPricing || saving || saveLock.current) {
      return;
    }

    if (hasChanges && !window.confirm("Discard all unsaved pricing changes?")) {
      return;
    }

    setPricing(toPricingInput(originalPricing));

    setMessage({
      type: "info",
      text: "Unsaved changes discarded.",
    });
  };

  // ====================================================
  // SAVE PRICING
  // ====================================================

  const handleSave = async () => {
    if (
      loading ||
      saving ||
      loadFailed ||
      !originalPricing ||
      saveLock.current ||
      !hasChanges
    ) {
      return;
    }

    let validatedPricing: Pricing;

    try {
      validatedPricing = parsePricing(pricing);
    } catch {
      setMessage({
        type: "error",
        text: "Enter a valid price in every field. Prices must be between $0 and $1,000,000, with no more than two decimal places.",
      });

      return;
    }

    const changedItems = allPricingItems.filter(
      (item) => validatedPricing[item.field] !== originalPricing[item.field],
    );

    if (changedItems.length === 0) {
      return;
    }

    const changeSummary = changedItems
      .map(
        (item) =>
          `${item.label}: ${formatPrice(
            originalPricing[item.field],
          )} → ${formatPrice(validatedPricing[item.field])}`,
      )
      .join("\n");

    const confirmed = window.confirm(
      "You are about to update the website's pricing.\n\n" +
        changeSummary +
        "\n\nThese changes may affect future customer payments.\n\nContinue?",
    );

    if (!confirmed) {
      return;
    }

    saveLock.current = true;

    let updateAttempted = false;

    try {
      setSaving(true);
      setMessage(null);

      const authConfig = getAdminAuthConfig();

      updateAttempted = true;

      const response = await axios.put(API_URL, validatedPricing, authConfig);

      if (response.data?.success === false) {
        throw new Error("Pricing update failed.");
      }

      const savedPricing = parsePricing(response.data?.pricing);

      const matchesSubmittedPricing = pricingFields.every(
        (field) => savedPricing[field] === validatedPricing[field],
      );

      if (!matchesSubmittedPricing) {
        throw new Error("Saved pricing could not be verified.");
      }

      setPricing(toPricingInput(savedPricing));

      setOriginalPricing(savedPricing);

      setMessage({
        type: "success",
        text: "Pricing updated successfully.",
      });
    } catch (error) {
      if (updateAttempted) {
        setLoadFailed(true);
        setOriginalPricing(null);
      }

      setMessage({
        type: "error",
        text: getErrorMessage(
          error,
          updateAttempted
            ? "Unable to confirm the pricing update. Refresh current prices before trying again."
            : "Unable to update pricing.",
        ),
      });
    } finally {
      saveLock.current = false;

      setSaving(false);
    }
  };

  // ====================================================
  // REUSABLE PRICE INPUT
  // ====================================================

  const renderPriceInput = (item: { label: string; field: keyof Pricing }) => (
    <div key={item.field}>
      <label
        htmlFor={item.field}
        className="block text-sm font-semibold text-gray-700 mb-2"
      >
        {item.label}
      </label>

      <div className="relative">
        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">
          $
        </span>

        <input
          id={item.field}
          name={item.field}
          type="number"
          inputMode="decimal"
          min="0"
          max={MAX_PRICE}
          step="0.01"
          required
          autoComplete="off"
          value={pricing[item.field]}
          onChange={(event) => handleChange(item.field, event.target.value)}
          className="w-full border border-gray-300 rounded-xl py-3 pl-9 pr-4 text-gray-900 font-semibold focus:outline-none focus:ring-2 focus:ring-purple-600 disabled:bg-gray-100 disabled:cursor-not-allowed"
        />
      </div>
    </div>
  );

  // ====================================================
  // LOADING STATE
  // ====================================================

  if (loading) {
    return (
      <div className="p-8">
        <div role="status" className="flex items-center gap-3 text-purple-900">
          <RefreshCw className="animate-spin" size={22} />

          <span className="font-semibold">Loading pricing...</span>
        </div>
      </div>
    );
  }

  // ====================================================
  // PAGE
  // ====================================================

  return (
    <div className="p-6 md:p-8">
      <div className="max-w-5xl mx-auto">
        {/* HEADER */}

        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-purple-900 text-yellow-400 p-3 rounded-xl">
              <DollarSign size={28} />
            </div>

            <div>
              <h1 className="text-3xl font-bold text-purple-950">
                All Pricing
              </h1>

              <p className="text-gray-600 mt-1">
                Manage membership and consultation prices.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={saving}
            className="flex items-center gap-2 border border-purple-900 text-purple-900 px-4 py-3 rounded-xl font-semibold hover:bg-purple-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw size={18} />
            Refresh Pricing
          </button>
        </div>

        {/* STATUS MESSAGE */}

        {message && (
          <div
            role={message.type === "error" ? "alert" : "status"}
            className={`mb-6 rounded-xl p-4 font-semibold ${
              message.type === "success"
                ? "bg-green-100 border border-green-300 text-green-800"
                : message.type === "error"
                  ? "bg-red-100 border border-red-300 text-red-800"
                  : "bg-blue-50 border border-blue-200 text-blue-800"
            }`}
          >
            {message.text}
          </div>
        )}

        {/* LOAD FAILURE */}

        {loadFailed || !originalPricing ? (
          <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center">
            <h2 className="text-xl font-bold text-purple-950">
              Current Pricing Unavailable
            </h2>

            <p className="text-gray-600 mt-3">
              Refresh pricing to retrieve the current database values before
              making changes.
            </p>

            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex items-center gap-2 mt-6 bg-purple-900 text-white px-6 py-3 rounded-xl font-semibold hover:bg-purple-800"
            >
              <RefreshCw size={18} />
              Try Again
            </button>
          </div>
        ) : (
          <>
            {/* CURRENCY INFORMATION */}

            <div className="mb-6 rounded-xl border border-purple-200 bg-purple-50 p-4 text-sm text-purple-900">
              All prices are displayed in US Dollars (USD). Changes are applied
              only after you confirm and save them.
            </div>

            <fieldset disabled={saving} className="min-w-0">
              {/* MEMBERSHIP */}

              <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 md:p-8 mb-8">
                <div className="mb-6">
                  <h2 className="text-2xl font-bold text-purple-950">
                    Membership
                  </h2>

                  <p className="text-gray-500 mt-1">
                    Membership application and initiation pricing.
                  </p>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  {membershipPricing.map(renderPriceInput)}
                </div>
              </section>

              {/* CONSULTATIONS */}

              <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 md:p-8 mb-8">
                <div className="mb-6">
                  <h2 className="text-2xl font-bold text-purple-950">
                    Consultations
                  </h2>

                  <p className="text-gray-500 mt-1">
                    Manage the prices for your consultation services.
                  </p>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  {consultationPricing.map(renderPriceInput)}
                </div>
              </section>
            </fieldset>

            {/* UNSAVED CHANGES */}

            {hasChanges && (
              <div
                role="status"
                className="mb-6 rounded-xl border border-yellow-300 bg-yellow-50 p-4 text-yellow-800 font-semibold"
              >
                You have unsaved pricing changes.
              </div>
            )}

            {/* ACTION BUTTONS */}

            <div className="flex flex-wrap justify-end gap-4">
              <button
                type="button"
                onClick={handleReset}
                disabled={saving || !hasChanges}
                className="px-6 py-4 rounded-xl border border-gray-300 text-gray-700 font-semibold hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Discard Changes
              </button>

              <button
                type="button"
                onClick={() => {
                  void handleSave();
                }}
                disabled={saving || loading || loadFailed || !hasChanges}
                className="flex items-center gap-3 bg-purple-900 hover:bg-purple-800 disabled:opacity-60 disabled:cursor-not-allowed text-white px-7 py-4 rounded-xl font-bold transition shadow-lg"
              >
                {saving ? (
                  <RefreshCw size={20} className="animate-spin" />
                ) : (
                  <Save size={20} />
                )}

                {saving ? "Saving..." : "Save Pricing"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default AllPricing;
