import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";

interface Application {
  _id: string;

  fullName: string;
  email: string;
  phone: string;

  gender: string;
  dateOfBirth: string;
  maritalStatus: string;

  country: string;
  state: string;
  city: string;
  address: string;

  occupation: string;

  nextOfKin: string;
  nextOfKinPhone: string;

  reason: string;

  previousInstitution: boolean;
  institutionName?: string;

  photo: string;
  signature: string;

  declarationAccepted: boolean;
  ndaAccepted: boolean;

  status: string;

  applicationFeeStatus?: "Pending" | "Paid";
  applicationFeeAmount?: number;
  applicationFeeReference?: string;
  applicationFeeDate?: string;

  applicationFeePaymentMethod?: "stripe" | "bank_transfer";

  applicationFeeBankTransferReceipt?: string;
  applicationFeeBankTransferStatus?: "Pending" | "Verified" | "Rejected";
  applicationFeeBankTransferReference?: string;
  applicationFeeBankTransferDate?: string;

  adminNotes?: string;

  createdAt: string;
}

interface ApplicationsResponse {
  success?: boolean;
  applications?: Application[];
}

interface ActionResponse {
  success?: boolean;
  message?: string;
}

const statuses = [
  "Payment Pending",
  "Pending",
  "Interview Scheduled",
  "Initiation Scheduled",
  "Accepted",
  "Rejected",
  "Completed",
  "Paid",
] as const;

type ApplicationStatus = (typeof statuses)[number];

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
    timeout: 30000,
  };
};

const isValidId = (value: unknown): value is string => {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
};

const displayText = (value: unknown, fallback = "Not Available"): string => {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
};

const normalize = (value: unknown): string => {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
};

const isValidAmount = (amount: unknown): amount is number => {
  return typeof amount === "number" && Number.isFinite(amount) && amount >= 0;
};

const formatAmount = (amount: unknown): string => {
  if (!isValidAmount(amount)) {
    return "Amount Not Available";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
};

const formatDate = (value: unknown, includeTime = false): string => {
  if (typeof value !== "string" || !value) {
    return "Not Available";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not Available";
  }

  return includeTime ? date.toLocaleString() : date.toLocaleDateString();
};

const formatBoolean = (value: unknown): string => {
  if (value === true) return "Yes";
  if (value === false) return "No";

  return "Not Available";
};

const formatAgreement = (value: unknown): string => {
  if (value === true) return "Accepted";
  if (value === false) return "Not Accepted";

  return "Not Available";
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

const getPaymentMethod = (value: unknown): string => {
  switch (normalize(value)) {
    case "stripe":
      return "Stripe";

    case "bank_transfer":
    case "bank transfer":
      return "Bank Transfer";

    case "paystack":
      return "Paystack";

    default:
      return displayText(value, "Not Selected");
  }
};

const isApplicationFeePaid = (application: Application): boolean => {
  return normalize(application.applicationFeeStatus) === "paid";
};

const isBankTransfer = (application: Application): boolean => {
  return (
    getPaymentMethod(application.applicationFeePaymentMethod) ===
    "Bank Transfer"
  );
};

const canVerifyBankTransfer = (application: Application): boolean => {
  return (
    isValidId(application._id) &&
    isBankTransfer(application) &&
    normalize(application.applicationFeeStatus) === "pending" &&
    normalize(application.applicationFeeBankTransferStatus) === "pending" &&
    !["rejected", "completed"].includes(normalize(application.status)) &&
    isValidAmount(application.applicationFeeAmount) &&
    application.applicationFeeAmount > 0 &&
    Boolean(safeImageUrl(application.applicationFeeBankTransferReceipt))
  );
};

const getStatusClass = (value: unknown): string => {
  switch (normalize(value)) {
    case "paid":
    case "verified":
    case "accepted":
    case "approved":
    case "completed":
      return "bg-green-100 text-green-800";

    case "rejected":
    case "failed":
      return "bg-red-100 text-red-800";

    case "pending":
    case "payment pending":
      return "bg-orange-100 text-orange-800";

    default:
      return "bg-gray-100 text-gray-700";
  }
};

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    switch (error.response?.status) {
      case 400:
        return "The request was invalid or the application is not eligible for this action.";

      case 401:
        return "Your administrator session has expired. Please log in again.";

      case 403:
        return "You do not have permission to perform this action.";

      case 404:
        return "The application could not be found.";

      case 409:
        return "The application may have changed. Please refresh before continuing.";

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

// Prevent manual status changes from bypassing
// dedicated payment, approval and initiation workflows.

const canManuallySetStatus = (
  application: Application,
  nextStatus: ApplicationStatus,
): boolean => {
  if (!isValidId(application._id)) {
    return false;
  }

  const currentStatus = normalize(application.status);

  if (
    [
      "accepted",
      "approved",
      "paid",
      "completed",
      "rejected",
      "initiation scheduled",
    ].includes(currentStatus)
  ) {
    return false;
  }

  if (nextStatus === "Interview Scheduled") {
    return isApplicationFeePaid(application) && currentStatus === "pending";
  }

  return false;
};

interface DetailProps {
  label: string;
  value: string;
}

const Detail = ({ label, value }: DetailProps) => (
  <p className="break-words whitespace-pre-wrap">
    <strong>{label}:</strong> {value}
  </p>
);

const StatusBadge = ({ value }: { value: unknown }) => (
  <span
    className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${getStatusClass(
      value,
    )}`}
  >
    {displayText(value)}
  </span>
);

interface SafeImageProps {
  value: unknown;
  alt: string;
  className?: string;
}

const SafeImage = ({ value, alt, className = "" }: SafeImageProps) => {
  const url = safeImageUrl(value);

  if (!url) {
    return (
      <div
        className={`bg-gray-100 flex items-center justify-center text-gray-500 text-center p-3 ${className}`}
      >
        Image Not Available
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      className={className}
    />
  );
};

const MembershipApplications = () => {
  const [applications, setApplications] = useState<Application[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");

  const [selected, setSelected] = useState<Application | null>(null);

  const [processingId, setProcessingId] = useState<string | null>(null);

  const [processingAction, setProcessingAction] = useState<
    "verify" | "status" | "delete" | null
  >(null);

  const [notice, setNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const actionLock = useRef(false);
  const requestId = useRef(0);

  const activeRequest = useRef<AbortController | null>(null);

  // ======================================================
  // FETCH APPLICATIONS
  // ======================================================

  const fetchApplications = useCallback(async () => {
    activeRequest.current?.abort();

    const controller = new AbortController();

    activeRequest.current = controller;

    const currentRequest = ++requestId.current;

    setLoading(true);
    setLoadFailed(false);
    setError("");

    try {
      const response = await axios.get<ApplicationsResponse>(
        `${serverUrl}/api/membership-applications`,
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
        response.data?.success !== true ||
        !Array.isArray(response.data.applications)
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

      setSelected((currentSelected) => {
        if (!currentSelected) {
          return null;
        }

        return (
          records.find((record) => record._id === currentSelected._id) || null
        );
      });
    } catch (err: unknown) {
      if (controller.signal.aborted || currentRequest !== requestId.current) {
        return;
      }

      setApplications([]);
      setSelected(null);
      setLoadFailed(true);

      setError(
        getErrorMessage(
          err,
          "Unable to load membership applications. Please refresh and try again.",
        ),
      );
    } finally {
      if (!controller.signal.aborted && currentRequest === requestId.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchApplications();

    return () => {
      requestId.current += 1;
      activeRequest.current?.abort();
    };
  }, [fetchApplications]);

  useEffect(() => {
    if (!selected) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !actionLock.current) {
        setSelected(null);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [selected]);

  const refreshApplications = () => {
    if (actionLock.current || loading || selected) {
      return;
    }

    setNotice(null);

    void fetchApplications();
  };

  const closeModal = () => {
    if (!actionLock.current) {
      setSelected(null);
    }
  };

  // ======================================================
  // SHARED ADMINISTRATOR ACTION HANDLER
  // ======================================================

  const performAction = async (
    id: string,
    action: "verify" | "status" | "delete",
    request: () => Promise<void>,
    successMessage: string,
  ) => {
    if (actionLock.current || loading || loadFailed || !isValidId(id)) {
      return;
    }

    actionLock.current = true;

    setProcessingId(id);
    setProcessingAction(action);
    setNotice(null);

    try {
      await request();

      if (action === "delete") {
        setSelected(null);
      }

      setNotice({
        type: "success",
        message: successMessage,
      });
    } catch (err: unknown) {
      setNotice({
        type: "error",
        message: getErrorMessage(
          err,
          "Unable to confirm the result of this action. The server may already have processed it. Check the refreshed records before retrying.",
        ),
      });
    } finally {
      try {
        await fetchApplications();
      } finally {
        actionLock.current = false;

        setProcessingId(null);
        setProcessingAction(null);
      }
    }
  };

  // ======================================================
  // VERIFY APPLICATION FEE BANK TRANSFER
  // ======================================================

  const verifyBankTransfer = async (id: string) => {
    if (actionLock.current || loading || loadFailed || !isValidId(id)) {
      return;
    }

    const application = applications.find((record) => record._id === id);

    if (!application || !canVerifyBankTransfer(application)) {
      setNotice({
        type: "error",
        message:
          "This bank transfer is not eligible for verification. Check the payment status, recorded amount and receipt.",
      });

      return;
    }

    const confirmed = window.confirm(
      `Verify this application fee bank transfer?\n\n` +
        `Applicant: ${displayText(application.fullName)}\n` +
        `Email: ${displayText(application.email)}\n` +
        `Recorded application fee: ${formatAmount(
          application.applicationFeeAmount,
        )}\n\n` +
        `Confirm that you have independently checked the actual funds received in the bank account, including the correct currency and amount.\n\n` +
        `A submitted receipt alone is not proof that funds have been received.`,
    );

    if (!confirmed) return;

    await performAction(
      id,
      "verify",
      async () => {
        const response = await axios.patch<ActionResponse>(
          `${serverUrl}/api/membership-applications/verify-application-fee-transfer/${id}`,
          {},
          getAdminAuthConfig(),
        );

        if (response.data?.success !== true) {
          throw new Error("Verification result could not be confirmed.");
        }
      },
      "The server confirmed application fee verification.",
    );
  };

  // ======================================================
  // UPDATE APPLICATION STATUS
  // ======================================================

  const updateStatus = async (id: string, status: ApplicationStatus) => {
    if (
      actionLock.current ||
      loading ||
      loadFailed ||
      !isValidId(id) ||
      !statuses.includes(status)
    ) {
      return;
    }

    const application = applications.find((record) => record._id === id);

    if (!application || application.status === status) {
      return;
    }

    if (!canManuallySetStatus(application, status)) {
      setNotice({
        type: "error",
        message:
          "Use the dedicated payment verification, approval, rejection or initiation management section for this status change.",
      });

      return;
    }

    const confirmed = window.confirm(
      `Update application status?\n\n` +
        `Applicant: ${displayText(application.fullName)}\n` +
        `Current status: ${displayText(application.status)}\n` +
        `New status: ${status}`,
    );

    if (!confirmed) return;

    await performAction(
      id,
      "status",
      async () => {
        const response = await axios.patch<ActionResponse>(
          `${serverUrl}/api/membership-applications/${id}`,
          { status },
          getAdminAuthConfig(),
        );

        if (response.data?.success !== true) {
          throw new Error("Status update could not be confirmed.");
        }
      },
      "Application status updated successfully.",
    );
  };

  // ======================================================
  // DELETE APPLICATION
  // ======================================================

  const canDeleteApplication = (application: Application): boolean => {
    return (
      isValidId(application._id) &&
      normalize(application.applicationFeeStatus) === "pending" &&
      ["payment pending", "pending", "rejected"].includes(
        normalize(application.status),
      ) &&
      !application.applicationFeeReference &&
      !application.applicationFeeDate &&
      !application.applicationFeeBankTransferReceipt &&
      !application.applicationFeeBankTransferReference &&
      !application.applicationFeeBankTransferDate &&
      !["pending", "verified"].includes(
        normalize(application.applicationFeeBankTransferStatus),
      )
    );
  };

  const deleteApplication = async (id: string) => {
    if (actionLock.current || loading || loadFailed || !isValidId(id)) {
      return;
    }

    const application = applications.find((record) => record._id === id);

    if (!application || !canDeleteApplication(application)) {
      setNotice({
        type: "error",
        message:
          "Deletion is restricted for applications with payment records, submitted receipts or protected membership statuses.",
      });

      return;
    }

    const confirmed = window.confirm(
      `Permanently delete this application?\n\n` +
        `Applicant: ${displayText(application.fullName)}\n` +
        `Email: ${displayText(application.email)}\n\n` +
        `This action may not be reversible.`,
    );

    if (!confirmed) return;

    await performAction(
      id,
      "delete",
      async () => {
        const response = await axios.delete<ActionResponse>(
          `${serverUrl}/api/membership-applications/${id}`,
          getAdminAuthConfig(),
        );

        if (response.status !== 204 && response.data?.success !== true) {
          throw new Error("Deletion result could not be confirmed.");
        }
      },
      "Application deletion completed successfully.",
    );
  };

  // ======================================================
  // SUMMARY
  // ======================================================

  const isProcessing = processingId !== null;

  const showSummary = !loading && !loadFailed;

  const paidApplications = applications.filter(isApplicationFeePaid).length;

  const awaitingVerification = applications.filter(
    (application) =>
      isBankTransfer(application) &&
      normalize(application.applicationFeeStatus) === "pending" &&
      normalize(application.applicationFeeBankTransferStatus) === "pending",
  ).length;

  const receiptUrl = selected
    ? safeImageUrl(selected.applicationFeeBankTransferReceipt)
    : undefined;

  // ======================================================
  // PAGE
  // ======================================================

  return (
    <div className="p-4 md:p-8">
      {/* HEADER */}

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-purple-950">
            Membership Applications
          </h1>

          <p className="text-gray-600 mt-2">
            Review and manage new membership applications and verify application
            fee payments.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshApplications}
          disabled={loading || isProcessing || selected !== null}
          className="bg-gray-800 hover:bg-gray-900 disabled:opacity-50 text-white px-5 py-3 rounded-lg font-semibold"
        >
          {loading ? "Refreshing..." : "🔄 Refresh"}
        </button>
      </div>

      {/* SUMMARY CARDS */}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <div className="bg-white border rounded-xl shadow p-5">
          <p className="text-sm text-gray-500">Total Applications</p>

          <p className="text-3xl font-bold text-purple-950 mt-2">
            {showSummary ? applications.length : "—"}
          </p>
        </div>

        <div className="bg-white border rounded-xl shadow p-5">
          <p className="text-sm text-gray-500">Application Fees Paid</p>

          <p className="text-3xl font-bold text-green-700 mt-2">
            {showSummary ? paidApplications : "—"}
          </p>
        </div>

        <div className="bg-white border rounded-xl shadow p-5">
          <p className="text-sm text-gray-500">
            Bank Transfers Awaiting Verification
          </p>

          <p className="text-3xl font-bold text-orange-600 mt-2">
            {showSummary ? awaitingVerification : "—"}
          </p>
        </div>
      </div>

      {/* NOTIFICATIONS */}

      {notice && (
        <div
          role={notice.type === "error" ? "alert" : "status"}
          className={`rounded-xl border p-4 mb-6 ${
            notice.type === "success"
              ? "bg-green-50 border-green-200 text-green-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex justify-between items-start gap-4">
            <p>{notice.message}</p>

            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="text-lg font-bold"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* APPLICATIONS TABLE */}

      {loading ? (
        <div role="status" className="bg-white rounded-xl shadow p-8">
          Loading membership applications...
        </div>
      ) : loadFailed ? (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl p-6"
        >
          <h2 className="text-lg font-bold text-red-800">
            Unable to load membership applications
          </h2>

          <p className="text-red-700 mt-2">{error}</p>

          <button
            type="button"
            onClick={refreshApplications}
            disabled={isProcessing}
            className="mt-4 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white px-5 py-2 rounded-lg"
          >
            Try Again
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-purple-950 text-white">
                <tr>
                  <th className="p-4 text-left">Applicant</th>

                  <th className="p-4 text-left">Contact</th>

                  <th className="p-4 text-left">Application Fee</th>

                  <th className="p-4 text-left">Status</th>

                  <th className="p-4 text-left">Action</th>
                </tr>
              </thead>

              <tbody>
                {applications.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-gray-500">
                      No membership applications found.
                    </td>
                  </tr>
                ) : (
                  applications.map((application) => {
                    const bankTransfer = isBankTransfer(application);

                    const hasReceipt = Boolean(
                      safeImageUrl(
                        application.applicationFeeBankTransferReceipt,
                      ),
                    );

                    const verifying =
                      processingId === application._id &&
                      processingAction === "verify";

                    const deleting =
                      processingId === application._id &&
                      processingAction === "delete";

                    const statusKnown = statuses.some(
                      (status) => status === application.status,
                    );

                    return (
                      <tr
                        key={application._id}
                        className="border-b hover:bg-gray-50"
                      >
                        {/* APPLICANT */}

                        <td className="p-4">
                          <div className="flex items-center gap-4">
                            <SafeImage
                              value={application.photo}
                              alt={displayText(
                                application.fullName,
                                "Applicant",
                              )}
                              className="w-14 h-14 rounded-full object-cover shrink-0"
                            />

                            <div className="min-w-0">
                              <p className="font-bold break-words">
                                {displayText(application.fullName)}
                              </p>

                              <p className="text-sm text-gray-500">
                                {displayText(application.occupation)}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* CONTACT */}

                        <td className="p-4 break-words">
                          <p>{displayText(application.email)}</p>

                          <p>{displayText(application.phone)}</p>
                        </td>

                        {/* APPLICATION FEE */}

                        <td className="p-4">
                          <div className="space-y-2">
                            <p className="font-semibold">
                              {formatAmount(application.applicationFeeAmount)}
                            </p>

                            <p className="text-sm">
                              {getPaymentMethod(
                                application.applicationFeePaymentMethod,
                              )}
                            </p>

                            <StatusBadge
                              value={application.applicationFeeStatus}
                            />

                            {bankTransfer && (
                              <>
                                <p className="text-xs text-gray-600">
                                  Transfer Status:{" "}
                                  {displayText(
                                    application.applicationFeeBankTransferStatus,
                                  )}
                                </p>

                                <p
                                  className={`text-xs font-semibold ${
                                    hasReceipt
                                      ? "text-green-700"
                                      : "text-orange-600"
                                  }`}
                                >
                                  {hasReceipt
                                    ? "Receipt Submitted"
                                    : "Receipt Missing or Unavailable"}
                                </p>
                              </>
                            )}
                          </div>
                        </td>

                        {/* APPLICATION STATUS */}

                        <td className="p-4">
                          <div className="space-y-2">
                            <StatusBadge value={application.status} />

                            <select
                              id={`application-status-${application._id}`}
                              name={`application-status-${application._id}`}
                              aria-label={`Application status for ${displayText(
                                application.fullName,
                              )}`}
                              value={application.status || ""}
                              disabled={
                                isProcessing ||
                                selected !== null ||
                                !statuses.some((status) =>
                                  canManuallySetStatus(application, status),
                                )
                              }
                              onChange={(event) =>
                                void updateStatus(
                                  application._id,
                                  event.target.value as ApplicationStatus,
                                )
                              }
                              className="border rounded-lg p-2 disabled:bg-gray-100 disabled:text-gray-500"
                            >
                              {!statusKnown && (
                                <option
                                  value={application.status || ""}
                                  disabled
                                >
                                  {displayText(application.status)}
                                </option>
                              )}

                              {statuses.map((status) => (
                                <option
                                  key={status}
                                  value={status}
                                  disabled={
                                    status !== application.status &&
                                    !canManuallySetStatus(application, status)
                                  }
                                >
                                  {status}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>

                        {/* ADMINISTRATOR ACTIONS */}

                        <td className="p-4">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setSelected(application)}
                              disabled={isProcessing || selected !== null}
                              className="bg-yellow-500 hover:bg-yellow-600 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-semibold"
                            >
                              View
                            </button>

                            {canVerifyBankTransfer(application) && (
                              <button
                                type="button"
                                onClick={() =>
                                  void verifyBankTransfer(application._id)
                                }
                                disabled={isProcessing || selected !== null}
                                className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-semibold"
                              >
                                {verifying
                                  ? "Verifying..."
                                  : "Verify Bank Transfer"}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                void deleteApplication(application._id)
                              }
                              disabled={
                                isProcessing ||
                                selected !== null ||
                                !canDeleteApplication(application)
                              }
                              title={
                                canDeleteApplication(application)
                                  ? "Delete application"
                                  : "Protected application or payment record"
                              }
                              className="bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white px-4 py-2 rounded-lg font-semibold"
                            >
                              {deleting ? "Deleting..." : "Delete"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* APPLICANT DETAILS MODAL */}

      {selected && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 md:p-6 z-50">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="applicant-details-title"
            className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-xl"
          >
            {/* MODAL HEADER */}

            <div className="flex justify-between items-center gap-4 bg-purple-950 text-white p-5 md:p-6 sticky top-0 z-10">
              <h2
                id="applicant-details-title"
                className="text-xl md:text-3xl font-bold"
              >
                Applicant Details
              </h2>

              <button
                type="button"
                autoFocus
                onClick={closeModal}
                disabled={isProcessing}
                className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-bold"
              >
                Close
              </button>
            </div>

            <div className="p-5 md:p-8 space-y-8">
              {/* MODAL NOTIFICATIONS */}

              {notice && (
                <div
                  role={notice.type === "error" ? "alert" : "status"}
                  className={`border rounded-xl p-4 ${
                    notice.type === "success"
                      ? "bg-green-50 text-green-800 border-green-200"
                      : "bg-red-50 text-red-800 border-red-200"
                  }`}
                >
                  {notice.message}
                </div>
              )}

              {/* PASSPORT AND SIGNATURE */}

              <div className="grid md:grid-cols-2 gap-6">
                <div>
                  <p className="font-semibold mb-2">Passport Photograph</p>

                  <SafeImage
                    value={selected.photo}
                    alt="Applicant passport photograph"
                    className="rounded-xl w-full max-h-80 object-contain border"
                  />
                </div>

                <div>
                  <p className="font-semibold mb-2">Signature</p>

                  <SafeImage
                    value={selected.signature}
                    alt="Applicant signature"
                    className="rounded-xl w-full max-h-80 object-contain border"
                  />
                </div>
              </div>

              {/* PERSONAL INFORMATION */}

              <div>
                <h3 className="text-xl font-bold text-purple-950 mb-4">
                  Personal Information
                </h3>

                <div className="grid md:grid-cols-2 gap-4">
                  <Detail label="Name" value={displayText(selected.fullName)} />

                  <Detail label="Email" value={displayText(selected.email)} />

                  <Detail label="Phone" value={displayText(selected.phone)} />

                  <Detail label="Gender" value={displayText(selected.gender)} />

                  <Detail
                    label="Date of Birth"
                    value={formatDate(selected.dateOfBirth)}
                  />

                  <Detail
                    label="Marital Status"
                    value={displayText(selected.maritalStatus)}
                  />

                  <Detail
                    label="Country"
                    value={displayText(selected.country)}
                  />

                  <Detail label="State" value={displayText(selected.state)} />

                  <Detail label="City" value={displayText(selected.city)} />

                  <Detail
                    label="Address"
                    value={displayText(selected.address)}
                  />

                  <Detail
                    label="Occupation"
                    value={displayText(selected.occupation)}
                  />

                  <Detail
                    label="Submitted"
                    value={formatDate(selected.createdAt, true)}
                  />

                  <Detail
                    label="Application Status"
                    value={displayText(selected.status)}
                  />
                </div>
              </div>

              {/* NEXT OF KIN */}

              <div>
                <h3 className="text-xl font-bold text-purple-950 mb-4">
                  Next of Kin
                </h3>

                <div className="grid md:grid-cols-2 gap-4">
                  <Detail
                    label="Name"
                    value={displayText(selected.nextOfKin)}
                  />

                  <Detail
                    label="Phone"
                    value={displayText(selected.nextOfKinPhone)}
                  />
                </div>
              </div>

              {/* PREVIOUS INSTITUTION */}

              <div>
                <h3 className="text-xl font-bold text-purple-950 mb-4">
                  Membership Background
                </h3>

                <div className="space-y-3">
                  <Detail
                    label="Previous Institution"
                    value={formatBoolean(selected.previousInstitution)}
                  />

                  {selected.previousInstitution === true && (
                    <Detail
                      label="Institution Name"
                      value={displayText(selected.institutionName)}
                    />
                  )}

                  <div>
                    <p className="font-bold mb-2">Reason for Joining</p>

                    <p className="bg-gray-100 p-4 rounded-xl whitespace-pre-wrap break-words">
                      {displayText(selected.reason)}
                    </p>
                  </div>
                </div>
              </div>

              {/* APPLICATION FEE PAYMENT */}

              <div className="border rounded-2xl p-5 bg-gray-50">
                <h3 className="text-xl font-bold text-purple-950 mb-4">
                  Application Fee Payment
                </h3>

                <div className="grid md:grid-cols-2 gap-4">
                  <Detail
                    label="Recorded Amount"
                    value={formatAmount(selected.applicationFeeAmount)}
                  />

                  <Detail
                    label="Payment Method"
                    value={getPaymentMethod(
                      selected.applicationFeePaymentMethod,
                    )}
                  />

                  <div>
                    <strong>Payment Status: </strong>

                    <StatusBadge value={selected.applicationFeeStatus} />
                  </div>

                  <Detail
                    label="Payment Reference"
                    value={displayText(selected.applicationFeeReference)}
                  />

                  <Detail
                    label="Payment Date"
                    value={formatDate(selected.applicationFeeDate, true)}
                  />

                  {isBankTransfer(selected) && (
                    <>
                      <Detail
                        label="Bank Transfer Reference"
                        value={displayText(
                          selected.applicationFeeBankTransferReference,
                        )}
                      />

                      <Detail
                        label="Transfer Submitted"
                        value={formatDate(
                          selected.applicationFeeBankTransferDate,
                          true,
                        )}
                      />

                      <div>
                        <strong>Bank Transfer Status: </strong>

                        <StatusBadge
                          value={selected.applicationFeeBankTransferStatus}
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* BANK TRANSFER RECEIPT */}

                {receiptUrl ? (
                  <div className="mt-6 border-t pt-5">
                    <h4 className="text-lg font-bold text-purple-950 mb-3">
                      Application Fee Bank Transfer Receipt
                    </h4>

                    <div className="bg-white border rounded-xl p-4">
                      <p className="text-sm text-gray-600 mb-3">
                        The applicant submitted this receipt as evidence of the
                        application fee bank transfer.
                      </p>

                      <p className="text-sm font-semibold text-orange-700 mb-4">
                        Independently confirm the actual funds received in the
                        bank account before verifying payment. A receipt alone
                        is not proof of payment.
                      </p>

                      <a
                        href={receiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        referrerPolicy="no-referrer"
                        className="inline-flex items-center justify-center bg-purple-950 hover:bg-purple-900 text-white px-5 py-3 rounded-lg font-semibold"
                      >
                        View Payment Receipt
                      </a>
                    </div>

                    <div className="bg-gray-100 rounded-xl p-3 mt-4">
                      <img
                        src={receiptUrl}
                        alt="Application fee bank transfer receipt"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="max-h-96 w-full object-contain rounded-lg bg-white border"
                      />
                    </div>
                  </div>
                ) : isBankTransfer(selected) ? (
                  <div className="mt-6 bg-red-50 border border-red-200 rounded-xl p-4">
                    <p className="text-red-700 font-medium">
                      No valid application fee bank transfer receipt is
                      available for this application.
                    </p>
                  </div>
                ) : null}

                {/* VERIFY BANK TRANSFER */}

                {canVerifyBankTransfer(selected) ? (
                  <button
                    type="button"
                    onClick={() => void verifyBankTransfer(selected._id)}
                    disabled={isProcessing || loading}
                    className="mt-5 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-5 py-3 rounded-lg font-semibold"
                  >
                    {processingId === selected._id &&
                    processingAction === "verify"
                      ? "Verifying..."
                      : "Verify Bank Transfer"}
                  </button>
                ) : isBankTransfer(selected) &&
                  !isApplicationFeePaid(selected) ? (
                  <p className="mt-4 text-sm text-orange-700">
                    Verification is unavailable until the recorded payment
                    information, transfer status and receipt meet the
                    verification requirements.
                  </p>
                ) : null}
              </div>

              {/* DECLARATIONS AND AGREEMENTS */}

              <div>
                <h3 className="text-xl font-bold text-purple-950 mb-4">
                  Declarations and Agreements
                </h3>

                <div className="space-y-3">
                  <Detail
                    label="Declaration"
                    value={formatAgreement(selected.declarationAccepted)}
                  />

                  <Detail
                    label="Confidentiality Agreement"
                    value={formatAgreement(selected.ndaAccepted)}
                  />
                </div>
              </div>

              {/* ADMINISTRATOR NOTES */}

              {selected.adminNotes && (
                <div>
                  <h3 className="text-xl font-bold text-purple-950 mb-4">
                    Administrator Notes
                  </h3>

                  <p className="bg-gray-100 p-4 rounded-xl whitespace-pre-wrap break-words">
                    {displayText(selected.adminNotes)}
                  </p>
                </div>
              )}

              {/* CLOSE MODAL */}

              <div className="pt-4 border-t">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isProcessing}
                  className="bg-purple-950 hover:bg-purple-900 disabled:opacity-50 text-white px-6 py-3 rounded-lg font-semibold"
                >
                  Close Applicant
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MembershipApplications;
