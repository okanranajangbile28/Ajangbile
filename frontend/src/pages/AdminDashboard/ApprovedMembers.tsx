import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";

interface Application {
  _id: string;

  fullName: string;
  email: string;
  phone: string;

  gender?: string;
  dateOfBirth?: string;
  maritalStatus?: string;

  occupation: string;

  country?: string;
  state: string;
  city?: string;
  address?: string;

  nextOfKin?: string;
  nextOfKinPhone?: string;

  reason?: string;
  referredBy?: string;

  photo: string;
  signature?: string;

  status: string;

  applicationFeeStatus?: string;
  applicationFeeAmount?: number;
  applicationFeePaymentMethod?: string;
  applicationFeeReference?: string;
  applicationFeeDate?: string;

  paymentStatus?: string;
  paymentAmount?: number;
  paymentReference?: string;
  paymentMethod?: string;
  paymentDate?: string;

  initiationPackage?: "Basic" | "Standard" | "Premium";

  initiationStatus?: string;
  initiationDate?: string;
  initiationTime?: string;
  initiationVenue?: string;
  initiationInstructions?: string;
}

interface ApprovedApplicationsResponse {
  success?: boolean;
  applications?: Application[];
}

interface EmailResponse {
  success?: boolean;
  message?: string;
}

const serverUrl = import.meta.env.VITE_SERVER_URL;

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

const isValidId = (id: unknown): id is string => {
  return typeof id === "string" && /^[a-f\d]{24}$/i.test(id);
};

const isApproved = (application: Application): boolean => {
  if (typeof application.status !== "string") {
    return false;
  }

  const status = application.status.trim().toLowerCase();

  return status === "accepted" || status === "approved";
};

const safeImageUrl = (value: unknown): string | undefined => {
  if (typeof value !== "string" || !value || value.length > 2048) {
    return undefined;
  }

  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "res.cloudinary.com" ||
      url.username ||
      url.password ||
      url.port
    ) {
      return undefined;
    }

    return url.href;
  } catch {
    return undefined;
  }
};

const displayText = (value: unknown, fallback = "Not Available"): string => {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
};

const formatAmount = (amount: unknown): string => {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) {
    return "Amount Not Available";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
};

const formatDate = (value?: string, includeTime = false): string => {
  if (!value) {
    return "Not Set";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not Available";
  }

  return includeTime ? date.toLocaleString() : date.toLocaleDateString();
};

const getPaymentMethod = (method?: string): string => {
  const normalized =
    typeof method === "string" ? method.trim().toLowerCase() : "";

  switch (normalized) {
    case "stripe":
      return "Stripe";

    case "bank_transfer":
    case "bank transfer":
      return "Bank Transfer";

    case "paystack":
      return "Paystack";

    case "paypal":
      return "PayPal";

    default:
      return displayText(method, "Not Selected");
  }
};

const getPaymentStatus = (status?: string): string => {
  const normalized =
    typeof status === "string" ? status.trim().toLowerCase() : "";

  switch (normalized) {
    case "paid":
      return "Paid";

    case "pending":
      return "Pending";

    case "unpaid":
      return "Unpaid";

    case "failed":
      return "Failed";

    case "rejected":
      return "Rejected";

    case "refunded":
      return "Refunded";

    default:
      return displayText(status, "Not Available");
  }
};

const getPaymentStatusClass = (status?: string): string => {
  const normalized = getPaymentStatus(status);

  if (normalized === "Paid") {
    return "text-green-700 font-semibold";
  }

  if (
    normalized === "Failed" ||
    normalized === "Rejected" ||
    normalized === "Refunded"
  ) {
    return "text-red-700 font-semibold";
  }

  if (normalized === "Pending" || normalized === "Unpaid") {
    return "text-orange-600 font-semibold";
  }

  return "text-gray-600 font-semibold";
};

const getInitiationStatus = (application: Application): string => {
  const status =
    typeof application.initiationStatus === "string"
      ? application.initiationStatus.trim().toLowerCase()
      : "";

  if (status === "completed") {
    return "Completed";
  }

  if (status === "scheduled") {
    return "Scheduled";
  }

  if (status && status !== "pending") {
    return displayText(application.initiationStatus);
  }

  const paymentStatus = getPaymentStatus(application.paymentStatus);

  if (paymentStatus === "Paid") {
    return "Ready to Schedule";
  }

  if (paymentStatus === "Pending" || paymentStatus === "Unpaid") {
    return "Pending Payment";
  }

  return displayText(application.initiationStatus, "Not Available");
};

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    switch (error.response?.status) {
      case 400:
        return "The request was invalid.";

      case 401:
        return "Your administrator session has expired. Please log in again.";

      case 403:
        return "You do not have permission to perform this action.";

      case 404:
        return "The requested record could not be found.";

      case 409:
        return "The record may have changed. Please refresh and try again.";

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
    return "Administrator login required. Please log in again.";
  }

  return fallback;
};

interface DetailProps {
  label: string;
  value: string;
  className?: string;
}

const Detail = ({ label, value, className = "" }: DetailProps) => (
  <p className="break-words whitespace-pre-wrap">
    <strong>{label}:</strong> <span className={className}>{value}</span>
  </p>
);

interface StatusItemProps {
  label: string;
  value: string;
  className?: string;
}

const StatusItem = ({
  label,
  value,
  className = "text-gray-900",
}: StatusItemProps) => (
  <div className="min-w-0">
    <p className="text-sm text-gray-500">{label}</p>

    <p className={`font-bold break-words ${className}`}>{value}</p>
  </div>
);

const ApprovedMembers = () => {
  const [applications, setApplications] = useState<Application[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");

  const [resendingId, setResendingId] = useState<string | null>(null);

  const [selectedMember, setSelectedMember] = useState<Application | null>(
    null,
  );

  const requestId = useRef(0);
  const actionLock = useRef(false);

  const activeRequest = useRef<AbortController | null>(null);

  const fetchApprovedApplications = useCallback(async () => {
    if (actionLock.current) {
      return;
    }

    activeRequest.current?.abort();

    const controller = new AbortController();
    activeRequest.current = controller;

    const currentRequest = ++requestId.current;

    setLoading(true);
    setLoadFailed(false);
    setError("");
    setSelectedMember(null);

    try {
      const response = await axios.get<ApprovedApplicationsResponse>(
        `${serverUrl}/api/membership-applications/approved`,
        {
          ...getAdminAuthConfig(),
          signal: controller.signal,
          timeout: 20000,
        },
      );

      if (controller.signal.aborted || currentRequest !== requestId.current) {
        return;
      }

      if (
        response.data?.success === false ||
        !Array.isArray(response.data?.applications)
      ) {
        throw new Error("Invalid application response.");
      }

      const records = response.data.applications;

      if (
        records.some(
          (record) =>
            !record || typeof record !== "object" || !isValidId(record._id),
        )
      ) {
        throw new Error("Invalid application records.");
      }

      setApplications(records);
    } catch (err: unknown) {
      if (controller.signal.aborted || currentRequest !== requestId.current) {
        return;
      }

      setApplications([]);
      setLoadFailed(true);

      setError(
        getErrorMessage(
          err,
          "Unable to load approved members. Please refresh and try again.",
        ),
      );
    } finally {
      if (!controller.signal.aborted && currentRequest === requestId.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchApprovedApplications();

    return () => {
      requestId.current += 1;
      activeRequest.current?.abort();
    };
  }, [fetchApprovedApplications]);

  useEffect(() => {
    if (!selectedMember) {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedMember(null);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [selectedMember]);

  const resendEmail = async (id: string) => {
    if (actionLock.current || loading || loadFailed || !isValidId(id)) {
      return;
    }

    const applicant = applications.find(
      (application) => application._id === id,
    );

    if (!applicant || !isApproved(applicant)) {
      alert(
        "This applicant could not be verified as approved. Please refresh the records.",
      );

      return;
    }

    const confirmed = window.confirm(
      `Resend the membership approval email?\n\nApplicant: ${displayText(
        applicant.fullName,
      )}\nEmail: ${displayText(
        applicant.email,
      )}\n\nThis will send a real email to the applicant.`,
    );

    if (!confirmed) {
      return;
    }

    actionLock.current = true;
    setResendingId(id);

    try {
      const response = await axios.post<EmailResponse>(
        `${serverUrl}/api/membership-applications/resend-approval-email/${id}`,
        {},
        {
          ...getAdminAuthConfig(),
          timeout: 30000,
        },
      );

      if (response.data?.success !== true) {
        throw new Error("Email result could not be confirmed.");
      }

      alert(
        displayText(
          response.data.message,
          "Approval email request completed successfully.",
        ),
      );
    } catch (err: unknown) {
      alert(
        getErrorMessage(
          err,
          "Unable to confirm whether the approval email was sent. Check before retrying to avoid duplicate emails.",
        ),
      );
    } finally {
      actionLock.current = false;
      setResendingId(null);
    }
  };

  const approvedCount = applications.filter(isApproved).length;

  const paidCount = applications.filter(
    (application) =>
      isApproved(application) &&
      getPaymentStatus(application.paymentStatus) === "Paid",
  ).length;

  const pendingCount = applications.filter(
    (application) =>
      isApproved(application) &&
      ["Pending", "Unpaid"].includes(
        getPaymentStatus(application.paymentStatus),
      ),
  ).length;

  const showSummary = !loading && !loadFailed;

  return (
    <div className="p-4 md:p-8">
      {/* HEADER */}

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-green-700">
            Approved Members
          </h1>

          <p className="text-gray-600 mt-2">
            Applicants whose application fee has been paid and whose membership
            application has been approved.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchApprovedApplications()}
          disabled={loading || resendingId !== null || selectedMember !== null}
          className="bg-gray-800 hover:bg-gray-900 disabled:opacity-50 text-white px-5 py-3 rounded-lg font-semibold"
        >
          {loading ? "Refreshing..." : "🔄 Refresh"}
        </button>
      </div>

      {/* SUMMARY */}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <div className="bg-white rounded-xl shadow border border-gray-200 p-5">
          <p className="text-sm text-gray-500">Approved Members</p>

          <p className="text-3xl font-bold text-purple-900 mt-2">
            {showSummary ? approvedCount : "—"}
          </p>
        </div>

        <div className="bg-white rounded-xl shadow border border-gray-200 p-5">
          <p className="text-sm text-gray-500">Initiation Paid</p>

          <p className="text-3xl font-bold text-green-700 mt-2">
            {showSummary ? paidCount : "—"}
          </p>
        </div>

        <div className="bg-white rounded-xl shadow border border-gray-200 p-5">
          <p className="text-sm text-gray-500">Pending Initiation Payment</p>

          <p className="text-3xl font-bold text-orange-600 mt-2">
            {showSummary ? pendingCount : "—"}
          </p>
        </div>
      </div>

      {/* LOADING AND ERROR STATES */}

      {loading ? (
        <div role="status" className="bg-white rounded-xl shadow p-8">
          <p className="text-gray-500">Loading approved members...</p>
        </div>
      ) : loadFailed ? (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl p-6"
        >
          <h2 className="text-lg font-bold text-red-800">
            Unable to load approved members
          </h2>

          <p className="text-red-700 mt-2">{error}</p>

          <button
            type="button"
            onClick={() => void fetchApprovedApplications()}
            className="mt-4 bg-red-700 hover:bg-red-800 text-white px-5 py-2 rounded-lg font-semibold"
          >
            Try Again
          </button>
        </div>
      ) : applications.length === 0 ? (
        <div className="bg-white rounded-xl shadow p-8">
          <p className="text-gray-500">No approved members found.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {applications.map((app) => {
            const photoUrl = safeImageUrl(app.photo);

            const paymentStatus = getPaymentStatus(app.paymentStatus);

            const initiationStatus = getInitiationStatus(app);

            return (
              <div
                key={app._id}
                className="bg-white rounded-2xl shadow-lg border border-gray-200 p-6"
              >
                <div className="flex flex-col lg:flex-row gap-6">
                  {/* PASSPORT PHOTOGRAPH */}

                  <div className="shrink-0">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={displayText(app.fullName, "Applicant")}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-40 h-40 rounded-xl object-cover border-4 border-green-600"
                      />
                    ) : (
                      <div className="w-40 h-40 rounded-xl bg-gray-200 flex items-center justify-center text-gray-500 text-center p-3">
                        Photo Not Available
                      </div>
                    )}
                  </div>

                  {/* MEMBER INFORMATION */}

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                      <h2 className="text-2xl font-bold text-purple-900 break-words">
                        {displayText(app.fullName)}
                      </h2>

                      <span
                        className={`inline-flex w-fit px-4 py-2 rounded-full font-bold ${
                          isApproved(app)
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {isApproved(app) ? "✓ " : ""}
                        {displayText(app.status)}
                      </span>
                    </div>

                    {/* BASIC DETAILS */}

                    <div className="grid md:grid-cols-2 gap-3 mt-5">
                      <Detail label="Email" value={displayText(app.email)} />

                      <Detail label="Phone" value={displayText(app.phone)} />

                      <Detail
                        label="Occupation"
                        value={displayText(app.occupation)}
                      />

                      <Detail label="State" value={displayText(app.state)} />

                      <Detail label="City" value={displayText(app.city)} />

                      <Detail
                        label="Application Fee"
                        value={formatAmount(app.applicationFeeAmount)}
                      />

                      <Detail
                        label="Application Fee Method"
                        value={getPaymentMethod(
                          app.applicationFeePaymentMethod,
                        )}
                      />

                      <Detail
                        label="Application Fee Status"
                        value={getPaymentStatus(app.applicationFeeStatus)}
                        className={getPaymentStatusClass(
                          app.applicationFeeStatus,
                        )}
                      />
                    </div>

                    {/* INITIATION PAYMENT */}

                    <div className="mt-6 bg-purple-50 border border-purple-200 rounded-xl p-5">
                      <h3 className="text-lg font-bold text-purple-900 mb-4">
                        Initiation Payment
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                        <StatusItem
                          label="Package"
                          value={displayText(
                            app.initiationPackage,
                            "Not Selected",
                          )}
                        />

                        <StatusItem
                          label="Recorded Amount"
                          value={formatAmount(app.paymentAmount)}
                        />

                        <StatusItem
                          label="Payment"
                          value={paymentStatus}
                          className={getPaymentStatusClass(app.paymentStatus)}
                        />

                        <StatusItem
                          label="Method"
                          value={getPaymentMethod(app.paymentMethod)}
                        />
                      </div>
                    </div>

                    {/* INITIATION SCHEDULE */}

                    <div className="mt-4 bg-gray-50 border border-gray-200 rounded-xl p-4">
                      <div className="grid md:grid-cols-3 gap-4">
                        <StatusItem
                          label="Initiation Status"
                          value={initiationStatus}
                          className={
                            initiationStatus === "Completed"
                              ? "text-green-700"
                              : "text-gray-900"
                          }
                        />

                        <StatusItem
                          label="Initiation Date"
                          value={formatDate(app.initiationDate)}
                        />

                        <StatusItem
                          label="Venue"
                          value={displayText(app.initiationVenue, "Not Set")}
                        />
                      </div>
                    </div>

                    {/* ACTIONS */}

                    <div className="flex flex-wrap gap-4 mt-8">
                      <button
                        type="button"
                        onClick={() => setSelectedMember(app)}
                        disabled={resendingId !== null}
                        className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-6 py-3 rounded-lg font-semibold"
                      >
                        View Full Application
                      </button>

                      <button
                        type="button"
                        onClick={() => void resendEmail(app._id)}
                        disabled={resendingId !== null || !isApproved(app)}
                        className="bg-green-600 hover:bg-green-700 disabled:bg-green-300 text-white px-6 py-3 rounded-lg font-semibold"
                      >
                        {resendingId === app._id
                          ? "Sending..."
                          : "📧 Resend Approval Email"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* FULL APPLICATION MODAL */}

      {selectedMember && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 md:p-5">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="approved-application-title"
            className="bg-white w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-xl"
          >
            {/* MODAL HEADER */}

            <div className="bg-purple-900 text-white p-4 md:p-6 flex justify-between items-center gap-4 sticky top-0 z-10">
              <h2
                id="approved-application-title"
                className="text-lg md:text-2xl font-bold"
              >
                Full Membership Application
              </h2>

              <button
                type="button"
                autoFocus
                onClick={() => setSelectedMember(null)}
                className="bg-red-600 hover:bg-red-700 px-5 py-2 rounded-lg font-semibold"
              >
                Close
              </button>
            </div>

            <div className="p-4 md:p-8 space-y-8">
              {/* PASSPORT AND SIGNATURE */}

              <div className="flex flex-col md:flex-row gap-8">
                <div>
                  <p className="font-bold mb-2">Passport Photograph</p>

                  {safeImageUrl(selectedMember.photo) ? (
                    <img
                      src={safeImageUrl(selectedMember.photo)}
                      alt={displayText(
                        selectedMember.fullName,
                        "Applicant photograph",
                      )}
                      referrerPolicy="no-referrer"
                      className="w-48 h-48 rounded-xl object-cover border"
                    />
                  ) : (
                    <div className="w-48 h-48 rounded-xl bg-gray-100 flex items-center justify-center text-gray-500">
                      Photo Not Available
                    </div>
                  )}
                </div>

                <div>
                  <p className="font-bold mb-2">Signature</p>

                  {safeImageUrl(selectedMember.signature) ? (
                    <img
                      src={safeImageUrl(selectedMember.signature)}
                      alt="Applicant signature"
                      referrerPolicy="no-referrer"
                      className="w-48 h-32 object-contain border rounded-xl"
                    />
                  ) : (
                    <div className="w-48 h-32 rounded-xl bg-gray-100 flex items-center justify-center text-gray-500">
                      Signature Not Available
                    </div>
                  )}
                </div>
              </div>

              {/* PERSONAL INFORMATION */}

              <div>
                <h3 className="text-xl font-bold text-purple-900 mb-4">
                  Personal Information
                </h3>

                <div className="grid md:grid-cols-2 gap-4">
                  <Detail
                    label="Name"
                    value={displayText(selectedMember.fullName)}
                  />

                  <Detail
                    label="Email"
                    value={displayText(selectedMember.email)}
                  />

                  <Detail
                    label="Phone"
                    value={displayText(selectedMember.phone)}
                  />

                  <Detail
                    label="Gender"
                    value={displayText(selectedMember.gender)}
                  />

                  <Detail
                    label="Date of Birth"
                    value={formatDate(selectedMember.dateOfBirth)}
                  />

                  <Detail
                    label="Marital Status"
                    value={displayText(selectedMember.maritalStatus)}
                  />

                  <Detail
                    label="Occupation"
                    value={displayText(selectedMember.occupation)}
                  />

                  <Detail
                    label="Country"
                    value={displayText(selectedMember.country)}
                  />

                  <Detail
                    label="State"
                    value={displayText(selectedMember.state)}
                  />

                  <Detail
                    label="City"
                    value={displayText(selectedMember.city)}
                  />

                  <Detail
                    label="Address"
                    value={displayText(selectedMember.address)}
                  />
                </div>
              </div>

              {/* NEXT OF KIN */}

              <div>
                <h3 className="text-xl font-bold text-purple-900 mb-4">
                  Next of Kin
                </h3>

                <div className="grid md:grid-cols-2 gap-4">
                  <Detail
                    label="Name"
                    value={displayText(selectedMember.nextOfKin)}
                  />

                  <Detail
                    label="Phone"
                    value={displayText(selectedMember.nextOfKinPhone)}
                  />
                </div>
              </div>

              {/* MEMBERSHIP INFORMATION */}

              <div>
                <h3 className="text-xl font-bold text-purple-900 mb-4">
                  Membership Information
                </h3>

                <div className="grid md:grid-cols-2 gap-4">
                  <Detail
                    label="Reason for Joining"
                    value={displayText(selectedMember.reason)}
                  />

                  <Detail
                    label="Referred By"
                    value={displayText(selectedMember.referredBy)}
                  />

                  <Detail
                    label="Status"
                    value={displayText(selectedMember.status)}
                    className={
                      isApproved(selectedMember)
                        ? "text-green-700 font-bold"
                        : "text-gray-700 font-bold"
                    }
                  />

                  <Detail
                    label="Application Fee"
                    value={formatAmount(selectedMember.applicationFeeAmount)}
                  />

                  <Detail
                    label="Application Fee Status"
                    value={getPaymentStatus(
                      selectedMember.applicationFeeStatus,
                    )}
                    className={getPaymentStatusClass(
                      selectedMember.applicationFeeStatus,
                    )}
                  />

                  <Detail
                    label="Application Fee Method"
                    value={getPaymentMethod(
                      selectedMember.applicationFeePaymentMethod,
                    )}
                  />

                  <Detail
                    label="Application Fee Reference"
                    value={displayText(selectedMember.applicationFeeReference)}
                  />

                  <Detail
                    label="Application Fee Date"
                    value={formatDate(selectedMember.applicationFeeDate, true)}
                  />
                </div>
              </div>

              {/* INITIATION PAYMENT */}

              <div className="bg-purple-50 border border-purple-200 p-6 rounded-xl">
                <h3 className="text-xl font-bold text-purple-900 mb-4">
                  Initiation Payment
                </h3>

                <div className="grid md:grid-cols-2 gap-4">
                  <Detail
                    label="Package"
                    value={displayText(
                      selectedMember.initiationPackage,
                      "Not Selected",
                    )}
                  />

                  <Detail
                    label="Recorded Amount"
                    value={formatAmount(selectedMember.paymentAmount)}
                  />

                  <Detail
                    label="Payment Status"
                    value={getPaymentStatus(selectedMember.paymentStatus)}
                    className={getPaymentStatusClass(
                      selectedMember.paymentStatus,
                    )}
                  />

                  <Detail
                    label="Payment Method"
                    value={getPaymentMethod(selectedMember.paymentMethod)}
                  />

                  <Detail
                    label="Payment Reference"
                    value={displayText(selectedMember.paymentReference)}
                  />

                  <Detail
                    label="Payment Date"
                    value={formatDate(selectedMember.paymentDate, true)}
                  />
                </div>
              </div>

              {/* INITIATION SCHEDULE */}

              <div className="bg-green-50 border border-green-200 p-6 rounded-xl">
                <h3 className="text-xl font-bold text-green-800 mb-4">
                  Initiation Schedule
                </h3>

                <div className="space-y-3">
                  <Detail
                    label="Initiation Status"
                    value={getInitiationStatus(selectedMember)}
                  />

                  <Detail
                    label="Initiation Date"
                    value={formatDate(selectedMember.initiationDate)}
                  />

                  <Detail
                    label="Initiation Time"
                    value={displayText(
                      selectedMember.initiationTime,
                      "Not Set",
                    )}
                  />

                  <Detail
                    label="Initiation Venue"
                    value={displayText(
                      selectedMember.initiationVenue,
                      "Not Set",
                    )}
                  />

                  <Detail
                    label="Instructions"
                    value={displayText(
                      selectedMember.initiationInstructions,
                      "Not Set",
                    )}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ApprovedMembers;
