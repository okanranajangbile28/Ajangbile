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

  country?: string;
  state?: string;
  city?: string;
  address?: string;

  occupation?: string;

  nextOfKin?: string;
  nextOfKinPhone?: string;

  reason?: string;

  previousInstitution?: boolean;
  institutionName?: string;
  referredBy?: string;

  photo?: string;
  signature?: string;

  declarationAccepted?: boolean;
  ndaAccepted?: boolean;

  status: string;
  adminNotes?: string;

  paymentStatus?: string;
  paymentAmount?: number;
  paymentReference?: string;
  paymentDate?: string;

  initiationPackage?: string;

  initiationStatus?: "Pending" | "Scheduled" | "Completed";

  initiationDate?: string;
  initiationTime?: string;
  initiationVenue?: string;
  initiationInstructions?: string;
}

interface PaidMembersResponse {
  success?: boolean;
  applications: Application[];
}

interface ActionResponse {
  success?: boolean;
  message?: string;
}

const serverUrl = import.meta.env.VITE_SERVER_URL;

const initialFormData = {
  initiationDate: "",
  initiationTime: "",
  initiationVenue: "",
  initiationInstructions: "",
};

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
// SECURITY HELPERS
// ======================================================

const isValidId = (id: string) => {
  return /^[a-fA-F0-9]{24}$/.test(id);
};

const isPaidMember = (member: Application) => {
  return member.paymentStatus === "Paid";
};

const getSafeImageUrl = (value?: string) => {
  if (!value || value.length > 2048) {
    return "";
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
      return "";
    }

    return url.href;
  } catch {
    return "";
  }
};

const getErrorMessage = (err: unknown, fallback: string) => {
  if (axios.isAxiosError(err)) {
    switch (err.response?.status) {
      case 400:
        return "Invalid request. Please check the information provided.";

      case 401:
        return "Your administrator session has expired. Please log in again.";

      case 403:
        return "You do not have permission to perform this action.";

      case 404:
        return "The requested application could not be found.";

      case 409:
        return "This application has already changed. Please refresh and try again.";

      case 429:
        return "Too many requests. Please wait and try again.";

      default:
        return fallback;
    }
  }

  if (err instanceof Error && err.message === "Administrator login required.") {
    return err.message;
  }

  return fallback;
};

// ======================================================
// FORMATTING HELPERS
// ======================================================

const formatDate = (value?: string, includeTime = false) => {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return includeTime ? date.toLocaleString() : date.toLocaleDateString();
};

const formatDateInput = (value?: string) => {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toISOString().split("T")[0];
};

const formatAmount = (value?: number) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return "-";
  }

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
  }).format(value);
};

const formatBoolean = (value?: boolean) => {
  if (value === true) return "Yes";
  if (value === false) return "No";

  return "-";
};

const getInitiationStatusClass = (status?: string) => {
  switch (status) {
    case "Scheduled":
      return "font-bold text-purple-700";

    case "Completed":
      return "font-bold text-green-700";

    default:
      return "font-bold text-orange-600";
  }
};

// ======================================================
// MAIN COMPONENT
// ======================================================

const PaidMembers = () => {
  const [members, setMembers] = useState<Application[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");

  const [selectedMember, setSelectedMember] = useState<Application | null>(
    null,
  );

  const [showScheduleModal, setShowScheduleModal] = useState(false);

  const [showApplicationModal, setShowApplicationModal] = useState(false);

  const [formData, setFormData] = useState(initialFormData);

  const [scheduling, setScheduling] = useState(false);

  const [resendingId, setResendingId] = useState<string | null>(null);

  const actionLock = useRef(false);
  const requestId = useRef(0);

  const busy = scheduling || resendingId !== null;

  // ======================================================
  // FETCH PAID MEMBERS
  // ======================================================

  const fetchPaidMembers = useCallback(async () => {
    const currentRequest = ++requestId.current;

    try {
      setLoading(true);
      setLoadFailed(false);
      setError("");

      const res = await axios.get<PaidMembersResponse>(
        `${serverUrl}/api/membership-applications/paid`,
        getAdminAuthConfig(),
      );

      if (currentRequest !== requestId.current) {
        return;
      }

      if (res.data.success === false || !Array.isArray(res.data.applications)) {
        throw new Error("Invalid paid members response.");
      }

      setMembers(res.data.applications);
    } catch (err: unknown) {
      if (currentRequest !== requestId.current) {
        return;
      }

      setMembers([]);
      setLoadFailed(true);

      setError(getErrorMessage(err, "Unable to load paid members."));
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false);
      }
    }
  }, []);

  // ======================================================
  // LOAD PAID MEMBERS
  // ======================================================

  useEffect(() => {
    void fetchPaidMembers();

    return () => {
      requestId.current += 1;
    };
  }, [fetchPaidMembers]);

  // ======================================================
  // OPEN FULL APPLICATION
  // ======================================================

  const openApplicationModal = (member: Application) => {
    if (actionLock.current || loadFailed) {
      return;
    }

    setError("");
    setSelectedMember(member);
    setShowScheduleModal(false);
    setShowApplicationModal(true);
  };

  // ======================================================
  // OPEN SCHEDULE MODAL
  // ======================================================

  const openScheduleModal = (member: Application) => {
    if (actionLock.current || loadFailed || !isValidId(member._id)) {
      return;
    }

    if (!isPaidMember(member)) {
      setError("Only applicants with confirmed payments can be scheduled.");
      return;
    }

    if (member.initiationStatus === "Completed") {
      setError("This applicant has already completed initiation.");
      return;
    }

    setError("");
    setSelectedMember(member);
    setShowApplicationModal(false);

    setFormData({
      initiationDate: formatDateInput(member.initiationDate),

      initiationTime: member.initiationTime || "",

      initiationVenue: member.initiationVenue || "",

      initiationInstructions: member.initiationInstructions || "",
    });

    setShowScheduleModal(true);
  };

  // ======================================================
  // CLOSE AND RESET MODALS
  // ======================================================

  const resetScheduleModal = () => {
    setShowScheduleModal(false);
    setSelectedMember(null);
    setFormData(initialFormData);
    setError("");
  };

  const closeScheduleModal = () => {
    if (actionLock.current) return;

    resetScheduleModal();
  };

  const closeApplicationModal = () => {
    if (actionLock.current) return;

    setShowApplicationModal(false);
    setSelectedMember(null);
    setError("");
  };

  // ======================================================
  // SCHEDULE & SEND INITIATION EMAIL
  // ======================================================

  const scheduleAndSendInitiation = async () => {
    if (actionLock.current || !selectedMember || loadFailed) {
      return;
    }

    if (
      !isValidId(selectedMember._id) ||
      !isPaidMember(selectedMember) ||
      selectedMember.initiationStatus === "Completed"
    ) {
      setError("This applicant is not eligible for initiation scheduling.");
      return;
    }

    if (
      !formData.initiationDate ||
      Number.isNaN(new Date(formData.initiationDate).getTime())
    ) {
      setError("Please select a valid initiation date.");
      return;
    }

    if (
      !formData.initiationTime.trim() ||
      formData.initiationTime.trim().length > 100
    ) {
      setError("Please enter a valid initiation time.");
      return;
    }

    if (
      !formData.initiationVenue.trim() ||
      formData.initiationVenue.trim().length > 500
    ) {
      setError("Please enter a valid initiation venue.");
      return;
    }

    if (formData.initiationInstructions.trim().length > 5000) {
      setError("Initiation instructions cannot exceed 5,000 characters.");
      return;
    }

    const confirmed = window.confirm(
      `Schedule initiation for ${selectedMember.fullName} and send the initiation details to ${selectedMember.email}?`,
    );

    if (!confirmed) return;

    actionLock.current = true;

    try {
      setScheduling(true);
      setError("");

      const response = await axios.post<ActionResponse>(
        `${serverUrl}/api/membership-applications/schedule-initiation/${selectedMember._id}`,
        {
          initiationDate: formData.initiationDate,

          initiationTime: formData.initiationTime.trim(),

          initiationVenue: formData.initiationVenue.trim(),

          initiationInstructions: formData.initiationInstructions.trim(),
        },
        getAdminAuthConfig(),
      );

      if (response.data.success !== true) {
        throw new Error("Scheduling was not confirmed.");
      }

      window.alert(response.data.message || "Initiation scheduling completed.");

      resetScheduleModal();

      await fetchPaidMembers();
    } catch (err: unknown) {
      setError(
        getErrorMessage(
          err,
          "Unable to confirm initiation scheduling. Refresh the member record before trying again.",
        ),
      );
    } finally {
      actionLock.current = false;
      setScheduling(false);
    }
  };

  // ======================================================
  // RESEND INITIATION EMAIL
  // ======================================================

  const resendInitiationEmail = async (memberId: string) => {
    if (actionLock.current || loadFailed || !isValidId(memberId)) {
      return;
    }

    const member = members.find((item) => item._id === memberId);

    if (
      !member ||
      !isPaidMember(member) ||
      member.initiationStatus !== "Scheduled"
    ) {
      setError(
        "Only paid applicants with scheduled initiations can receive this email.",
      );
      return;
    }

    const confirmed = window.confirm(
      `Resend the initiation details to ${member.fullName} at ${member.email}?`,
    );

    if (!confirmed) return;

    actionLock.current = true;

    try {
      setResendingId(memberId);
      setError("");

      const response = await axios.post<ActionResponse>(
        `${serverUrl}/api/membership-applications/resend-initiation-email/${memberId}`,
        {},
        getAdminAuthConfig(),
      );

      if (response.data.success === false) {
        throw new Error("Email request failed.");
      }

      window.alert(
        response.data.message || "Initiation email resend request completed.",
      );
    } catch (err: unknown) {
      setError(
        getErrorMessage(
          err,
          "Unable to confirm that the initiation email was resent.",
        ),
      );
    } finally {
      actionLock.current = false;
      setResendingId(null);
    }
  };

  // ======================================================
  // LOADING
  // ======================================================

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div role="status" className="text-lg text-gray-600">
          Loading paid members...
        </div>
      </div>
    );
  }

  // ======================================================
  // PAGE
  // ======================================================

  return (
    <div className="p-4 md:p-8">
      {/* PAGE HEADER */}

      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-purple-900">Paid Members</h1>

          <p className="mt-2 text-gray-500">
            Members who have completed their initiation payment.
          </p>
        </div>

        <button
          type="button"
          disabled={busy || showScheduleModal || showApplicationModal}
          onClick={() => {
            void fetchPaidMembers();
          }}
          className="rounded-lg bg-purple-700 px-5 py-3 font-semibold text-white transition hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {/* PAGE ERROR */}

      {error && !showScheduleModal && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* SUMMARY */}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl bg-white p-5 shadow">
          <p className="text-sm text-gray-500">Paid Members</p>

          <p className="mt-2 text-2xl font-bold text-green-700">
            {loadFailed ? "-" : members.filter(isPaidMember).length}
          </p>
        </div>

        <div className="rounded-xl bg-white p-5 shadow">
          <p className="text-sm text-gray-500">Awaiting Initiation</p>

          <p className="mt-2 text-2xl font-bold text-orange-600">
            {loadFailed
              ? "-"
              : members.filter(
                  (member) =>
                    isPaidMember(member) &&
                    (!member.initiationStatus ||
                      member.initiationStatus === "Pending"),
                ).length}
          </p>
        </div>

        <div className="rounded-xl bg-white p-5 shadow">
          <p className="text-sm text-gray-500">Scheduled Initiations</p>

          <p className="mt-2 text-2xl font-bold text-purple-700">
            {loadFailed
              ? "-"
              : members.filter(
                  (member) =>
                    isPaidMember(member) &&
                    member.initiationStatus === "Scheduled",
                ).length}
          </p>
        </div>
      </div>

      {/* FAILED REQUEST / EMPTY STATE */}

      {loadFailed ? (
        <div className="rounded-xl bg-white p-8 shadow">
          <h2 className="font-bold text-gray-800">Paid members unavailable</h2>

          <p className="mt-2 text-gray-500">
            Unable to retrieve the paid member records. Please refresh or log in
            again.
          </p>
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-xl bg-white p-8 shadow">
          <p className="text-gray-500">No paid members yet.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {members.map((member) => (
            <div
              key={member._id}
              className="rounded-2xl border bg-white p-6 shadow-lg"
            >
              <div className="flex flex-col gap-6 md:flex-row">
                {/* PHOTO */}

                <div>
                  {getSafeImageUrl(member.photo) ? (
                    <img
                      src={getSafeImageUrl(member.photo)}
                      alt={member.fullName}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-36 w-36 rounded-xl border-4 border-purple-900 object-cover"
                    />
                  ) : (
                    <div className="flex h-36 w-36 items-center justify-center rounded-xl bg-gray-200 text-sm text-gray-500">
                      Photo unavailable
                    </div>
                  )}
                </div>

                {/* MEMBER INFORMATION */}

                <div className="min-w-0 flex-1">
                  <h2 className="break-words text-2xl font-bold text-purple-900">
                    {member.fullName}
                  </h2>

                  <p className="mt-2 break-all">
                    <strong>Email:</strong> {member.email || "-"}
                  </p>

                  <p>
                    <strong>Phone:</strong> {member.phone || "-"}
                  </p>

                  <p>
                    <strong>Occupation:</strong> {member.occupation || "-"}
                  </p>

                  <p>
                    <strong>State:</strong> {member.state || "-"}
                  </p>

                  <p>
                    <strong>City:</strong> {member.city || "-"}
                  </p>

                  {/* PAYMENT STATUS */}

                  <p className="mt-3">
                    <strong>Payment Status:</strong>{" "}
                    <span
                      className={
                        isPaidMember(member)
                          ? "font-bold text-green-700"
                          : "font-bold text-orange-600"
                      }
                    >
                      {member.paymentStatus || "Unknown"}
                    </span>
                  </p>

                  {/* PAYMENT AMOUNT */}

                  <p>
                    <strong>Payment Amount:</strong>{" "}
                    <span className="font-semibold text-gray-800">
                      {formatAmount(member.paymentAmount)}
                    </span>
                  </p>

                  {/* PACKAGE */}

                  <p>
                    <strong>Initiation Package:</strong>{" "}
                    {member.initiationPackage || "-"}
                  </p>

                  {/* INITIATION STATUS */}

                  <p>
                    <strong>Initiation Status:</strong>{" "}
                    <span
                      className={getInitiationStatusClass(
                        member.initiationStatus,
                      )}
                    >
                      {member.initiationStatus || "Pending"}
                    </span>
                  </p>

                  {/* SCHEDULE DETAILS */}

                  {member.initiationStatus === "Scheduled" && (
                    <div className="mt-4 rounded-lg border border-purple-100 bg-purple-50 p-4">
                      <p>
                        <strong>Initiation Date:</strong>{" "}
                        {formatDate(member.initiationDate)}
                      </p>

                      <p>
                        <strong>Initiation Time:</strong>{" "}
                        {member.initiationTime || "-"}
                      </p>

                      <p className="break-words">
                        <strong>Venue:</strong> {member.initiationVenue || "-"}
                      </p>
                    </div>
                  )}

                  {/* ACTION BUTTONS */}

                  <div className="mt-6 flex flex-wrap gap-4">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        openApplicationModal(member);
                      }}
                      className="rounded-lg bg-blue-600 px-6 py-3 text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      View Full Application
                    </button>

                    {isPaidMember(member) &&
                      member.initiationStatus !== "Completed" &&
                      (member.initiationStatus === "Scheduled" ? (
                        <button
                          type="button"
                          disabled={busy || !isValidId(member._id)}
                          onClick={() => {
                            void resendInitiationEmail(member._id);
                          }}
                          className="rounded-lg bg-purple-700 px-6 py-3 font-semibold text-white transition hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {resendingId === member._id
                            ? "Resending..."
                            : "Resend Initiation Email"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || !isValidId(member._id)}
                          onClick={() => {
                            openScheduleModal(member);
                          }}
                          className="rounded-lg bg-green-700 px-6 py-3 font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Schedule & Send Initiation
                        </button>
                      ))}

                    {member.initiationStatus === "Completed" && (
                      <span className="inline-flex items-center rounded-lg bg-green-100 px-5 py-3 font-semibold text-green-800">
                        Initiation Completed
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ======================================================
          SCHEDULE INITIATION MODAL
      ====================================================== */}

      {showScheduleModal && selectedMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-5">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="paid-member-schedule-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl md:p-8"
          >
            <h2
              id="paid-member-schedule-title"
              className="mb-6 text-2xl font-bold text-purple-900 md:text-3xl"
            >
              Schedule & Send Initiation
            </h2>

            <p className="mb-6 text-gray-600">
              Scheduling initiation for{" "}
              <strong>{selectedMember.fullName}</strong>
            </p>

            <div className="mb-6 rounded-lg bg-green-50 p-4 text-green-800">
              <p className="font-bold">Initiation Payment Confirmed</p>

              <p className="mt-1">
                Package: {selectedMember.initiationPackage || "-"}
              </p>

              <p>Amount: {formatAmount(selectedMember.paymentAmount)}</p>
            </div>

            <fieldset disabled={scheduling} className="space-y-5">
              {/* DATE */}

              <div>
                <label
                  htmlFor="paid-initiation-date"
                  className="mb-2 block font-semibold text-gray-700"
                >
                  Initiation Date
                </label>

                <input
                  id="paid-initiation-date"
                  name="initiationDate"
                  type="date"
                  className="w-full rounded-lg border p-3 disabled:bg-gray-100"
                  value={formData.initiationDate}
                  onChange={(e) =>
                    setFormData((previous) => ({
                      ...previous,
                      initiationDate: e.target.value,
                    }))
                  }
                />
              </div>

              {/* TIME */}

              <div>
                <label
                  htmlFor="paid-initiation-time"
                  className="mb-2 block font-semibold text-gray-700"
                >
                  Initiation Time
                </label>

                <input
                  id="paid-initiation-time"
                  name="initiationTime"
                  type="text"
                  placeholder="e.g. 10:00 AM"
                  maxLength={100}
                  className="w-full rounded-lg border p-3 disabled:bg-gray-100"
                  value={formData.initiationTime}
                  onChange={(e) =>
                    setFormData((previous) => ({
                      ...previous,
                      initiationTime: e.target.value,
                    }))
                  }
                />
              </div>

              {/* VENUE */}

              <div>
                <label
                  htmlFor="paid-initiation-venue"
                  className="mb-2 block font-semibold text-gray-700"
                >
                  Initiation Venue
                </label>

                <input
                  id="paid-initiation-venue"
                  name="initiationVenue"
                  type="text"
                  placeholder="e.g. Iledi Ajangbile"
                  maxLength={500}
                  className="w-full rounded-lg border p-3 disabled:bg-gray-100"
                  value={formData.initiationVenue}
                  onChange={(e) =>
                    setFormData((previous) => ({
                      ...previous,
                      initiationVenue: e.target.value,
                    }))
                  }
                />
              </div>

              {/* INSTRUCTIONS */}

              <div>
                <label
                  htmlFor="paid-initiation-instructions"
                  className="mb-2 block font-semibold text-gray-700"
                >
                  Initiation Instructions
                </label>

                <textarea
                  id="paid-initiation-instructions"
                  name="initiationInstructions"
                  rows={5}
                  maxLength={5000}
                  placeholder="Enter any instructions the applicant should know..."
                  className="w-full rounded-lg border p-3 disabled:bg-gray-100"
                  value={formData.initiationInstructions}
                  onChange={(e) =>
                    setFormData((previous) => ({
                      ...previous,
                      initiationInstructions: e.target.value,
                    }))
                  }
                />

                <p className="mt-1 text-right text-xs text-gray-500">
                  {formData.initiationInstructions.length}/5000
                </p>
              </div>
            </fieldset>

            {/* ERROR */}

            {error && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            {/* EMAIL NOTICE */}

            <div className="mt-6 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
              The initiation details will be submitted for saving and sending to
              the applicant's registered email address.
              <p className="mt-2 break-all font-semibold">
                {selectedMember.email}
              </p>
            </div>

            {/* MODAL BUTTONS */}

            <div className="mt-8 flex flex-col-reverse gap-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={scheduling}
                onClick={closeScheduleModal}
                className="rounded-lg bg-gray-300 px-6 py-3 transition hover:bg-gray-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={scheduling}
                onClick={() => {
                  void scheduleAndSendInitiation();
                }}
                className="rounded-lg bg-green-700 px-6 py-3 font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {scheduling ? "Sending..." : "Send Initiation Email"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================
          FULL APPLICATION MODAL
      ====================================================== */}

      {showApplicationModal && selectedMember && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="paid-member-application-title"
            className="mx-auto my-10 w-full max-w-5xl rounded-2xl bg-white p-5 shadow-2xl md:p-8"
          >
            {/* HEADER */}

            <div className="mb-8 flex items-center justify-between gap-4">
              <h2
                id="paid-member-application-title"
                className="text-2xl font-bold text-purple-900 md:text-3xl"
              >
                Membership Application
              </h2>

              <button
                type="button"
                onClick={closeApplicationModal}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white transition hover:bg-red-700"
              >
                Back
              </button>
            </div>

            <div className="grid gap-8 md:grid-cols-3">
              {/* PHOTO / SIGNATURE */}

              <div>
                {getSafeImageUrl(selectedMember.photo) ? (
                  <img
                    src={getSafeImageUrl(selectedMember.photo)}
                    alt={selectedMember.fullName}
                    referrerPolicy="no-referrer"
                    className="w-full rounded-xl border-4 border-purple-900 object-cover"
                  />
                ) : (
                  <div className="flex h-80 w-full items-center justify-center rounded-xl border-4 border-purple-900 bg-gray-200 font-semibold text-gray-600">
                    Passport Photo Unavailable
                  </div>
                )}

                <p className="mt-4 font-bold text-purple-900">
                  Passport Photograph
                </p>

                {getSafeImageUrl(selectedMember.signature) ? (
                  <>
                    <img
                      src={getSafeImageUrl(selectedMember.signature)}
                      alt="Applicant signature"
                      referrerPolicy="no-referrer"
                      className="mt-6 w-full rounded-lg border"
                    />

                    <p className="mt-2 font-bold text-purple-900">Signature</p>
                  </>
                ) : (
                  <div className="mt-6 flex h-32 w-full items-center justify-center rounded-lg border bg-gray-200 font-semibold text-gray-600">
                    Signature Unavailable
                  </div>
                )}
              </div>

              {/* APPLICATION DETAILS */}

              <div className="min-w-0 space-y-3 break-words md:col-span-2">
                <p>
                  <strong>Full Name:</strong> {selectedMember.fullName || "-"}
                </p>

                <p className="break-all">
                  <strong>Email:</strong> {selectedMember.email || "-"}
                </p>

                <p>
                  <strong>Phone:</strong> {selectedMember.phone || "-"}
                </p>

                <hr />

                <p>
                  <strong>Gender:</strong> {selectedMember.gender || "-"}
                </p>

                <p>
                  <strong>Date of Birth:</strong>{" "}
                  {formatDate(selectedMember.dateOfBirth)}
                </p>

                <p>
                  <strong>Marital Status:</strong>{" "}
                  {selectedMember.maritalStatus || "-"}
                </p>

                <hr />

                <p>
                  <strong>Country:</strong> {selectedMember.country || "-"}
                </p>

                <p>
                  <strong>State:</strong> {selectedMember.state || "-"}
                </p>

                <p>
                  <strong>City:</strong> {selectedMember.city || "-"}
                </p>

                <p>
                  <strong>Address:</strong> {selectedMember.address || "-"}
                </p>

                <hr />

                <p>
                  <strong>Occupation:</strong>{" "}
                  {selectedMember.occupation || "-"}
                </p>

                <hr />

                <p>
                  <strong>Next of Kin:</strong>{" "}
                  {selectedMember.nextOfKin || "-"}
                </p>

                <p>
                  <strong>Next of Kin Phone:</strong>{" "}
                  {selectedMember.nextOfKinPhone || "-"}
                </p>

                <hr />

                <p>
                  <strong>Reason for Joining:</strong>
                </p>

                <div className="whitespace-pre-wrap rounded-lg bg-gray-100 p-4">
                  {selectedMember.reason || "-"}
                </div>

                <hr />

                <p>
                  <strong>Previous Institution:</strong>{" "}
                  {formatBoolean(selectedMember.previousInstitution)}
                </p>

                {selectedMember.previousInstitution && (
                  <p>
                    <strong>Institution Name:</strong>{" "}
                    {selectedMember.institutionName || "-"}
                  </p>
                )}

                <p>
                  <strong>Referred By:</strong>{" "}
                  {selectedMember.referredBy || "-"}
                </p>

                <hr />

                <p>
                  <strong>Declaration Accepted:</strong>{" "}
                  {formatBoolean(selectedMember.declarationAccepted)}
                </p>

                <p>
                  <strong>NDA Accepted:</strong>{" "}
                  {formatBoolean(selectedMember.ndaAccepted)}
                </p>

                <hr />

                {/* PAYMENT INFORMATION */}

                <h3 className="text-xl font-bold text-purple-900">
                  Payment Information
                </h3>

                <p>
                  <strong>Payment Status:</strong>{" "}
                  <span
                    className={
                      isPaidMember(selectedMember)
                        ? "font-bold text-green-700"
                        : "font-bold text-orange-600"
                    }
                  >
                    {selectedMember.paymentStatus || "-"}
                  </span>
                </p>

                <p>
                  <strong>Amount:</strong>{" "}
                  {formatAmount(selectedMember.paymentAmount)}
                </p>

                <p className="break-all">
                  <strong>Reference:</strong>{" "}
                  {selectedMember.paymentReference || "-"}
                </p>

                <p>
                  <strong>Payment Date:</strong>{" "}
                  {formatDate(selectedMember.paymentDate, true)}
                </p>

                <hr />

                {/* INITIATION INFORMATION */}

                <h3 className="text-xl font-bold text-purple-900">
                  Initiation
                </h3>

                <p>
                  <strong>Package:</strong>{" "}
                  {selectedMember.initiationPackage || "-"}
                </p>

                <p>
                  <strong>Status:</strong>{" "}
                  <span
                    className={getInitiationStatusClass(
                      selectedMember.initiationStatus,
                    )}
                  >
                    {selectedMember.initiationStatus || "Pending"}
                  </span>
                </p>

                <p>
                  <strong>Date:</strong>{" "}
                  {formatDate(selectedMember.initiationDate)}
                </p>

                <p>
                  <strong>Time:</strong> {selectedMember.initiationTime || "-"}
                </p>

                <p>
                  <strong>Venue:</strong>{" "}
                  {selectedMember.initiationVenue || "-"}
                </p>

                <p>
                  <strong>Instructions:</strong>
                </p>

                <div className="whitespace-pre-wrap rounded-lg border bg-yellow-50 p-4">
                  {selectedMember.initiationInstructions || "-"}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaidMembers;
