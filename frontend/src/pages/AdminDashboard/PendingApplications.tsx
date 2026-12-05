import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";

interface Application {
  _id: string;
  fullName: string;
  email: string;
  phone: string;
  occupation: string;
  state: string;
  city: string;
  photo: string;
  createdAt: string;
  status?: string;
  applicationFeeStatus?: string;
  applicationFeeAmount?: number;
}

interface ApplicationsResponse {
  success?: boolean;
  applications?: Application[];
}

interface ActionResponse {
  success?: boolean;
  message?: string;
  emailSent?: boolean;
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

const displayText = (value: unknown, fallback = "Not Available"): string => {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
};

const formatDate = (value: unknown): string => {
  if (typeof value !== "string" || !value) {
    return "Not Available";
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Not Available"
    : date.toLocaleDateString();
};

const formatAmount = (value: unknown): string => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "Not Available";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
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
        return "The application could not be found.";

      case 409:
        return "The application may have already been processed. Please refresh.";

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

const canProcessApplication = (application: Application): boolean => {
  if (!isValidId(application._id)) {
    return false;
  }

  // Preserve compatibility with pending-list responses
  // that do not explicitly include the status field.
  if (application.status === undefined) {
    return true;
  }

  return (
    typeof application.status === "string" &&
    application.status.trim().toLowerCase() === "pending"
  );
};

const PendingApplications = () => {
  const [applications, setApplications] = useState<Application[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");

  const [selectedApplication, setSelectedApplication] =
    useState<Application | null>(null);

  const [processingId, setProcessingId] = useState<string | null>(null);

  const [processingAction, setProcessingAction] = useState<
    "approve" | "reject" | null
  >(null);

  const [notice, setNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const actionLock = useRef(false);
  const requestId = useRef(0);

  const activeRequest = useRef<AbortController | null>(null);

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
        `${serverUrl}/api/membership-applications/pending`,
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
          "Unable to load pending applications. Please try again.",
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
    if (!selectedApplication) {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !actionLock.current) {
        setSelectedApplication(null);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, [selectedApplication]);

  const refreshApplications = () => {
    if (actionLock.current || loading || selectedApplication) {
      return;
    }

    setNotice(null);

    void fetchApplications();
  };

  const openApprovalModal = (id: string) => {
    if (actionLock.current || loading || loadFailed || !isValidId(id)) {
      return;
    }

    const application = applications.find((record) => record._id === id);

    if (!application || !canProcessApplication(application)) {
      setNotice({
        type: "error",
        message:
          "This application is no longer available for approval. Please refresh.",
      });

      return;
    }

    setNotice(null);
    setSelectedApplication(application);
  };

  const closeApprovalModal = () => {
    if (actionLock.current) {
      return;
    }

    setSelectedApplication(null);
  };

  const processApplication = async (
    id: string,
    action: "approve" | "reject",
  ) => {
    if (actionLock.current || loading || loadFailed || !isValidId(id)) {
      return;
    }

    const application = applications.find((record) => record._id === id);

    if (!application || !canProcessApplication(application)) {
      setNotice({
        type: "error",
        message:
          "This application may have changed. Please refresh before continuing.",
      });

      return;
    }

    actionLock.current = true;

    setProcessingId(id);
    setProcessingAction(action);
    setNotice(null);

    try {
      const response = await axios.patch<ActionResponse>(
        `${serverUrl}/api/membership-applications/${action}/${id}`,
        {},
        {
          ...getAdminAuthConfig(),
          timeout: 30000,
        },
      );

      if (response.data?.success !== true) {
        throw new Error("Application result could not be confirmed.");
      }

      setSelectedApplication(null);

      setNotice({
        type: "success",
        message:
          action === "approve"
            ? response.data.emailSent === false
              ? "Application approved, but the confirmation email failed. You can resend it from Approved Applicants."
              : "Application approved successfully."
            : "Application rejected successfully.",
      });
    } catch (err: unknown) {
      setSelectedApplication(null);

      if (action === "approve") {
        try {
          const verification = await axios.get<{
            success?: boolean;
            application?: { status?: string };
          }>(`${serverUrl}/api/membership-applications/${id}`, {
            ...getAdminAuthConfig(),
            timeout: 15000,
          });

          if (verification.data.application?.status === "Accepted") {
            setNotice({
              type: "success",
              message:
                "Approval is confirmed in the records. Check the email notification separately if needed.",
            });

            return;
          }
        } catch {
          // Keep the original failure notice when the status cannot be checked.
        }
      }

      setNotice({
        type: "error",
        message: getErrorMessage(
          err,
          action === "approve"
            ? "Unable to confirm the approval result. The application may already have been approved or an email may have been sent. Check the records before retrying."
            : "Unable to confirm the rejection result. Check the records before retrying.",
        ),
      });
    } finally {
      // Refresh after either success or failure because
      // a timed-out request may have reached the server.
      await fetchApplications();

      actionLock.current = false;

      setProcessingId(null);
      setProcessingAction(null);
    }
  };

  const approveApplication = async () => {
    if (!selectedApplication || actionLock.current) {
      return;
    }

    await processApplication(selectedApplication._id, "approve");
  };

  const rejectApplication = async (id: string) => {
    if (
      actionLock.current ||
      loading ||
      loadFailed ||
      selectedApplication ||
      !isValidId(id)
    ) {
      return;
    }

    const application = applications.find((record) => record._id === id);

    if (!application || !canProcessApplication(application)) {
      return;
    }

    const confirmed = window.confirm(
      `Reject this membership application?\n\nApplicant: ${displayText(
        application.fullName,
      )}\nEmail: ${displayText(
        application.email,
      )}\n\nThis will change the applicant's membership application status.`,
    );

    if (!confirmed) {
      return;
    }

    await processApplication(id, "reject");
  };

  const isProcessing = processingId !== null;

  return (
    <div className="p-4 md:p-8">
      {/* HEADER */}

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-purple-900">
            Pending Applications
          </h1>

          <p className="text-gray-600 mt-2">
            Review membership applications awaiting administrator approval.
          </p>
        </div>

        <button
          type="button"
          onClick={refreshApplications}
          disabled={loading || isProcessing || selectedApplication !== null}
          className="bg-gray-800 hover:bg-gray-900 disabled:opacity-50 text-white px-5 py-3 rounded-lg font-semibold"
        >
          {loading ? "Refreshing..." : "🔄 Refresh"}
        </button>
      </div>

      {/* SUMMARY */}

      <div className="bg-white border border-gray-200 rounded-xl shadow p-5 mb-8">
        <p className="text-sm text-gray-500">Pending Applications</p>

        <p className="text-3xl font-bold text-purple-900 mt-2">
          {loading || loadFailed ? "—" : applications.length}
        </p>
      </div>

      {/* ACTION NOTIFICATIONS */}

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
              className="font-bold text-lg"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* APPLICATIONS */}

      {loading ? (
        <div role="status" className="bg-white rounded-xl shadow p-8">
          <p className="text-gray-500">Loading applications...</p>
        </div>
      ) : loadFailed ? (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl p-6"
        >
          <h2 className="text-lg font-bold text-red-800">
            Unable to load pending applications
          </h2>

          <p className="text-red-700 mt-2">{error}</p>

          <button
            type="button"
            onClick={refreshApplications}
            disabled={isProcessing}
            className="mt-4 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white px-5 py-2 rounded-lg font-semibold"
          >
            Try Again
          </button>
        </div>
      ) : applications.length === 0 ? (
        <div className="bg-white rounded-xl shadow p-8">
          <p className="text-gray-500">No pending applications found.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {applications.map((app) => {
            const photoUrl = safeImageUrl(app.photo);

            const canProcess = canProcessApplication(app);

            const processingThisApplication = processingId === app._id;

            return (
              <div
                key={app._id}
                className="bg-white rounded-2xl shadow-lg border border-gray-200 p-6"
              >
                <div className="flex flex-col md:flex-row gap-6">
                  {/* APPLICANT PHOTOGRAPH */}

                  <div className="shrink-0">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={displayText(app.fullName, "Applicant")}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-36 h-36 rounded-xl object-cover border-4 border-purple-900"
                      />
                    ) : (
                      <div className="w-36 h-36 rounded-xl bg-gray-200 flex items-center justify-center text-gray-500 text-center p-3">
                        Photo Not Available
                      </div>
                    )}
                  </div>

                  {/* APPLICANT DETAILS */}

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                      <h2 className="text-2xl font-bold text-purple-900 break-words">
                        {displayText(app.fullName)}
                      </h2>

                      <span className="inline-flex w-fit bg-orange-100 text-orange-800 px-4 py-2 rounded-full font-semibold">
                        {displayText(app.status, "Awaiting Review")}
                      </span>
                    </div>

                    <div className="grid md:grid-cols-2 gap-3 mt-5 break-words">
                      <p>
                        <strong>Email:</strong> {displayText(app.email)}
                      </p>

                      <p>
                        <strong>Phone:</strong> {displayText(app.phone)}
                      </p>

                      <p>
                        <strong>Occupation:</strong>{" "}
                        {displayText(app.occupation)}
                      </p>

                      <p>
                        <strong>State:</strong> {displayText(app.state)}
                      </p>

                      <p>
                        <strong>City:</strong> {displayText(app.city)}
                      </p>

                      <p>
                        <strong>Submitted:</strong> {formatDate(app.createdAt)}
                      </p>
                    </div>

                    {/* APPLICATION FEE */}

                    <div className="mt-5 bg-purple-50 border border-purple-200 rounded-xl p-4">
                      <h3 className="font-bold text-purple-900 mb-3">
                        Application Fee Information
                      </h3>

                      <div className="grid md:grid-cols-2 gap-3">
                        <p>
                          <strong>Recorded Amount:</strong>{" "}
                          {formatAmount(app.applicationFeeAmount)}
                        </p>

                        <p>
                          <strong>Payment Status:</strong>{" "}
                          <span
                            className={
                              displayText(
                                app.applicationFeeStatus,
                              ).toLowerCase() === "paid"
                                ? "text-green-700 font-bold"
                                : "text-gray-700 font-semibold"
                            }
                          >
                            {displayText(app.applicationFeeStatus)}
                          </span>
                        </p>
                      </div>
                    </div>

                    {/* ADMINISTRATOR ACTIONS */}

                    <div className="flex flex-wrap gap-4 mt-6">
                      <button
                        type="button"
                        onClick={() => openApprovalModal(app._id)}
                        disabled={
                          isProcessing ||
                          selectedApplication !== null ||
                          !canProcess
                        }
                        className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-6 py-3 rounded-lg font-semibold"
                      >
                        {processingThisApplication &&
                        processingAction === "approve"
                          ? "Approving..."
                          : "Approve"}
                      </button>

                      <button
                        type="button"
                        onClick={() => void rejectApplication(app._id)}
                        disabled={
                          isProcessing ||
                          selectedApplication !== null ||
                          !canProcess
                        }
                        className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white px-6 py-3 rounded-lg font-semibold"
                      >
                        {processingThisApplication &&
                        processingAction === "reject"
                          ? "Rejecting..."
                          : "Reject"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* APPROVAL CONFIRMATION MODAL */}

      {selectedApplication && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="membership-approval-title"
            className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 md:p-8"
          >
            <h2
              id="membership-approval-title"
              className="text-2xl font-bold text-purple-900 mb-6"
            >
              Approve Membership
            </h2>

            {/* SELECTED APPLICANT */}

            <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 mb-5 break-words">
              <p>
                <strong>Applicant:</strong>{" "}
                {displayText(selectedApplication.fullName)}
              </p>

              <p className="mt-2">
                <strong>Email:</strong> {displayText(selectedApplication.email)}
              </p>

              <p className="mt-2">
                <strong>Application Fee Status:</strong>{" "}
                {displayText(selectedApplication.applicationFeeStatus)}
              </p>
            </div>

            {/* APPROVAL WORKFLOW */}

            <div className="bg-purple-50 border border-purple-200 rounded-xl p-5">
              <h3 className="text-lg font-bold text-purple-900 mb-3">
                Membership Approval
              </h3>

              <p className="text-gray-700 leading-7">
                Approving this application will submit the membership approval
                and request an approval email to the applicant.
              </p>

              <p className="text-gray-700 leading-7 mt-3">
                The approval email contains the three available initiation
                payment packages: Basic, Standard and Premium.
              </p>

              <p className="text-gray-700 leading-7 mt-3">
                After initiation payment has been completed, you can schedule
                the initiation date and send another notification.
              </p>
            </div>

            <div className="mt-4 bg-orange-50 border border-orange-200 rounded-xl p-4">
              <p className="text-orange-800 text-sm">
                Confirm the applicant's information and application fee payment
                before approving. This action may send a real email.
              </p>
            </div>

            {isProcessing && (
              <p role="status" className="mt-4 text-purple-900 font-semibold">
                Processing approval. Please wait...
              </p>
            )}

            {/* CONFIRMATION BUTTONS */}

            <div className="flex flex-wrap justify-end gap-4 mt-8">
              <button
                type="button"
                autoFocus
                onClick={closeApprovalModal}
                disabled={isProcessing}
                className="border px-6 py-3 rounded-lg disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => void approveApplication()}
                disabled={isProcessing || loading || loadFailed}
                className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-6 py-3 rounded-lg font-semibold"
              >
                {isProcessing ? "Processing..." : "Approve & Send Email"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PendingApplications;
