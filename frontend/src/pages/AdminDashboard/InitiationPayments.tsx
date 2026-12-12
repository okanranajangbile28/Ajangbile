import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  CheckCircle,
  XCircle,
  ExternalLink,
  RefreshCw,
  CreditCard,
  Building2,
  CalendarDays,
  Clock3,
  MapPin,
  Send,
  Loader2,
} from "lucide-react";

interface InitiationPayment {
  _id: string;
  fullName?: string;
  email?: string;
  phone?: string;
  initiationPackage?: "Basic" | "Standard" | "Premium";
  paymentAmount?: number;
  paymentMethod?: "stripe" | "bank_transfer";
  paymentStatus?: "Pending" | "Paid";
  paymentReference?: string;
  paymentDate?: string;
  bankTransferStatus?: "Pending" | "Verified" | "Rejected";
  bankTransferReference?: string;
  bankTransferReceipt?: string;
  bankTransferDate?: string;
  status?: string;
  createdAt?: string;
  initiationDate?: string;
  initiationTime?: string;
  initiationVenue?: string;
  initiationInstructions?: string;
  initiationStatus?: "Pending" | "Scheduled" | "Completed";
}

interface InitiationPaymentsResponse {
  success: boolean;
  count: number;
  applications: InitiationPayment[];
}

interface ScheduleResponse {
  success: boolean;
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

const isValidId = (id: string) => {
  return /^[a-fA-F0-9]{24}$/.test(id);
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
        return "The requested record could not be found.";
      case 409:
        return "This record has already changed. Please refresh and try again.";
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

const getSafeReceiptUrl = (value?: string) => {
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

const formatDate = (value?: string) => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString();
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
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount < 0) {
    return "—";
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
};

const isPendingBankTransfer = (payment: InitiationPayment) => {
  return (
    payment.paymentMethod === "bank_transfer" &&
    payment.bankTransferStatus === "Pending" &&
    payment.paymentStatus === "Pending"
  );
};

const getPaymentStatus = (payment: InitiationPayment) => {
  if (payment.paymentStatus === "Paid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
        <CheckCircle size={14} />
        Paid
      </span>
    );
  }

  if (payment.bankTransferStatus === "Rejected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700">
        <XCircle size={14} />
        Rejected
      </span>
    );
  }

  if (isPendingBankTransfer(payment)) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-yellow-100 px-3 py-1 text-xs font-semibold text-yellow-700">
        Pending Verification
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
      Pending
    </span>
  );
};

const getPackageBadge = (packageName?: string) => {
  switch (packageName) {
    case "Basic":
      return (
        <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
          Basic
        </span>
      );

    case "Standard":
      return (
        <span className="rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-700">
          Standard
        </span>
      );

    case "Premium":
      return (
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
          Premium
        </span>
      );

    default:
      return <span className="text-gray-400">—</span>;
  }
};

const getPaymentMethod = (payment: InitiationPayment) => {
  if (payment.paymentMethod === "stripe") {
    return (
      <span className="inline-flex items-center gap-1 text-indigo-600">
        <CreditCard size={15} />
        Stripe
      </span>
    );
  }

  if (payment.paymentMethod === "bank_transfer") {
    return (
      <span className="inline-flex items-center gap-1 text-blue-600">
        <Building2 size={15} />
        Bank Transfer
      </span>
    );
  }

  return <span className="text-gray-400">Awaiting payment</span>;
};

const InitiationPayments = () => {
  const [payments, setPayments] = useState<InitiationPayment[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [error, setError] = useState("");

  const [showScheduleModal, setShowScheduleModal] = useState(false);

  const [selectedPayment, setSelectedPayment] =
    useState<InitiationPayment | null>(null);

  const [initiationDate, setInitiationDate] = useState("");

  const [initiationTime, setInitiationTime] = useState("");

  const [initiationVenue, setInitiationVenue] = useState("");

  const [initiationInstructions, setInitiationInstructions] = useState("");

  const [scheduling, setScheduling] = useState(false);

  const actionLock = useRef(false);
  const requestId = useRef(0);

  // ======================================================
  // FETCH INITIATION PAYMENTS
  // ======================================================

  const fetchPayments = useCallback(async () => {
    const currentRequest = ++requestId.current;

    try {
      setLoading(true);
      setLoadFailed(false);
      setError("");

      const response = await axios.get<InitiationPaymentsResponse>(
        `${serverUrl}/api/admin/initiation-payments`,
        getAdminAuthConfig(),
      );

      if (currentRequest !== requestId.current) {
        return;
      }

      if (
        !response.data.success ||
        !Array.isArray(response.data.applications)
      ) {
        throw new Error("Invalid payment response.");
      }

      setPayments(response.data.applications);
    } catch (err: unknown) {
      if (currentRequest !== requestId.current) {
        return;
      }

      setPayments([]);
      setLoadFailed(true);

      setError(getErrorMessage(err, "Unable to load initiation payments."));
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchPayments();

    return () => {
      requestId.current += 1;
    };
  }, [fetchPayments]);

  // ======================================================
  // VERIFY BANK TRANSFER
  // ======================================================

  const handleVerify = async (applicationId: string) => {
    if (actionLock.current || loadFailed || !isValidId(applicationId)) {
      return;
    }

    const payment = payments.find((item) => item._id === applicationId);

    if (!payment || !isPendingBankTransfer(payment)) {
      setError("This payment is not awaiting verification.");
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to verify this bank transfer?\n\nOnly continue if you have confirmed that the actual payment has been received in the bank account.",
    );

    if (!confirmed) return;

    actionLock.current = true;

    try {
      setProcessingId(applicationId);
      setError("");

      await axios.patch(
        `${serverUrl}/api/admin/initiation-payments/${applicationId}/verify`,
        {},
        getAdminAuthConfig(),
      );

      window.alert("Bank transfer verification submitted successfully.");

      await fetchPayments();
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Unable to verify this bank transfer."));
    } finally {
      actionLock.current = false;
      setProcessingId(null);
    }
  };

  // ======================================================
  // REJECT BANK TRANSFER
  // ======================================================

  const handleReject = async (applicationId: string) => {
    if (actionLock.current || loadFailed || !isValidId(applicationId)) {
      return;
    }

    const payment = payments.find((item) => item._id === applicationId);

    if (!payment || !isPendingBankTransfer(payment)) {
      setError("This payment is not awaiting verification.");
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to reject this bank transfer?",
    );

    if (!confirmed) return;

    actionLock.current = true;

    try {
      setProcessingId(applicationId);
      setError("");

      await axios.patch(
        `${serverUrl}/api/admin/initiation-payments/${applicationId}/reject`,
        {},
        getAdminAuthConfig(),
      );

      window.alert("Bank transfer rejection submitted successfully.");

      await fetchPayments();
    } catch (err: unknown) {
      setError(getErrorMessage(err, "Unable to reject this bank transfer."));
    } finally {
      actionLock.current = false;
      setProcessingId(null);
    }
  };

  // ======================================================
  // SCHEDULE MODAL
  // ======================================================

  const openScheduleModal = (payment: InitiationPayment) => {
    if (
      actionLock.current ||
      loadFailed ||
      payment.paymentStatus !== "Paid" ||
      !isValidId(payment._id)
    ) {
      return;
    }

    setSelectedPayment(payment);

    setInitiationDate(formatDateInput(payment.initiationDate));

    setInitiationTime(payment.initiationTime || "");

    setInitiationVenue(payment.initiationVenue || "");

    setInitiationInstructions(payment.initiationInstructions || "");

    setError("");
    setShowScheduleModal(true);
  };

  const resetScheduleModal = () => {
    setShowScheduleModal(false);
    setSelectedPayment(null);
    setInitiationDate("");
    setInitiationTime("");
    setInitiationVenue("");
    setInitiationInstructions("");
    setError("");
  };

  const closeScheduleModal = () => {
    if (actionLock.current) return;

    resetScheduleModal();
  };

  // ======================================================
  // SCHEDULE INITIATION AND SEND EMAIL
  // ======================================================

  const handleScheduleAndSend = async () => {
    if (actionLock.current || !selectedPayment || loadFailed) {
      return;
    }

    if (
      !isValidId(selectedPayment._id) ||
      selectedPayment.paymentStatus !== "Paid"
    ) {
      setError("Only applicants with confirmed payments can be scheduled.");
      return;
    }

    if (!initiationDate || Number.isNaN(new Date(initiationDate).getTime())) {
      setError("Please select a valid initiation date.");
      return;
    }

    if (!initiationTime.trim() || initiationTime.trim().length > 100) {
      setError("Please enter a valid initiation time.");
      return;
    }

    if (!initiationVenue.trim() || initiationVenue.trim().length > 500) {
      setError("Please enter a valid initiation venue.");
      return;
    }

    if (
      !initiationInstructions.trim() ||
      initiationInstructions.trim().length > 5000
    ) {
      setError(
        "Please enter initiation instructions of no more than 5,000 characters.",
      );
      return;
    }

    const confirmed = window.confirm(
      `Schedule the initiation for ${
        selectedPayment.fullName || "this applicant"
      } and send the initiation details by email?`,
    );

    if (!confirmed) return;

    actionLock.current = true;

    try {
      setScheduling(true);
      setError("");

      const response = await axios.post<ScheduleResponse>(
        `${serverUrl}/api/membership-applications/schedule-initiation/${selectedPayment._id}`,
        {
          initiationDate,
          initiationTime: initiationTime.trim(),
          initiationVenue: initiationVenue.trim(),
          initiationInstructions: initiationInstructions.trim(),
        },
        getAdminAuthConfig(),
      );

      if (!response.data.success) {
        throw new Error("Unable to schedule the initiation.");
      }

      window.alert(response.data.message || "Initiation scheduling completed.");

      resetScheduleModal();

      await fetchPayments();
    } catch (err: unknown) {
      setError(
        getErrorMessage(
          err,
          "Unable to complete initiation scheduling. Refresh the payment record before trying again.",
        ),
      );
    } finally {
      actionLock.current = false;
      setScheduling(false);
    }
  };

  // ======================================================
  // RECEIPT LINKS
  // ======================================================

  const renderReceipt = (payment: InitiationPayment, mobile = false) => {
    const receiptUrl = getSafeReceiptUrl(payment.bankTransferReceipt);

    if (!receiptUrl) {
      if (payment.bankTransferReceipt) {
        return (
          <span className="text-xs text-red-600">Invalid receipt link</span>
        );
      }

      return mobile ? null : (
        <span className="text-xs text-gray-400">No receipt</span>
      );
    }

    return (
      <a
        href={receiptUrl}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className={
          mobile
            ? "mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gray-100 px-4 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-200"
            : "inline-flex items-center gap-1 rounded-lg bg-gray-100 px-3 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-200"
        }
      >
        {mobile ? "View Payment Receipt" : "View Receipt"}

        <ExternalLink size={14} />
      </a>
    );
  };

  // ======================================================
  // PAYMENT ACTIONS
  // ======================================================

  const renderActions = (payment: InitiationPayment, mobile = false) => {
    const disabled =
      processingId !== null ||
      scheduling ||
      loadFailed ||
      !isValidId(payment._id);

    const processing = processingId === payment._id;

    if (isPendingBankTransfer(payment)) {
      return (
        <div className={mobile ? "mt-4 grid grid-cols-2 gap-3" : "flex gap-2"}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              void handleVerify(payment._id);
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg bg-green-600 font-semibold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50 ${
              mobile ? "px-4 py-3 text-sm" : "px-3 py-2 text-xs"
            }`}
          >
            {processing ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <CheckCircle size={14} />
            )}
            Verify
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              void handleReject(payment._id);
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg bg-red-600 font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 ${
              mobile ? "px-4 py-3 text-sm" : "px-3 py-2 text-xs"
            }`}
          >
            <XCircle size={14} />
            Reject
          </button>
        </div>
      );
    }

    if (payment.paymentStatus === "Paid") {
      return (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            openScheduleModal(payment);
          }}
          className={`inline-flex items-center justify-center gap-2 rounded-lg bg-purple-700 font-semibold text-white transition hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50 ${
            mobile ? "mt-4 w-full px-4 py-3 text-sm" : "px-3 py-2 text-xs"
          }`}
        >
          <CalendarDays size={16} />

          {payment.initiationStatus === "Scheduled"
            ? mobile
              ? "Update & Resend Initiation Details"
              : "Update & Resend"
            : "Schedule Initiation"}
        </button>
      );
    }

    return mobile ? null : <span className="text-xs text-gray-400">—</span>;
  };

  // ======================================================
  // LOADING
  // ======================================================

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div role="status" className="flex items-center gap-3 text-gray-600">
          <RefreshCw className="animate-spin" size={22} />
          Loading initiation payments...
        </div>
      </div>
    );
  }

  // ======================================================
  // SUMMARY
  // ======================================================

  const summaryCards = [
    {
      title: "Initiation Records",
      value: payments.length,
      Icon: CreditCard,
      textClass: "text-gray-800",
      iconClass: "bg-purple-100 text-purple-700",
    },
    {
      title: "Bank Transfers",
      value: payments.filter(
        (payment) => payment.paymentMethod === "bank_transfer",
      ).length,
      Icon: Building2,
      textClass: "text-gray-800",
      iconClass: "bg-blue-100 text-blue-700",
    },
    {
      title: "Awaiting Verification",
      value: payments.filter(isPendingBankTransfer).length,
      Icon: RefreshCw,
      textClass: "text-yellow-600",
      iconClass: "bg-yellow-100 text-yellow-700",
    },
    {
      title: "Paid",
      value: payments.filter((payment) => payment.paymentStatus === "Paid")
        .length,
      Icon: CheckCircle,
      textClass: "text-green-600",
      iconClass: "bg-green-100 text-green-700",
    },
  ];

  // ======================================================
  // PAGE
  // ======================================================

  return (
    <div className="p-4 md:p-6">
      {/* HEADER */}

      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">
            Initiation Payments
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Review paid payments and outstanding applicant obligations, verify
            bank transfers, and schedule paid applicants for initiation.
          </p>
        </div>

        <button
          type="button"
          disabled={processingId !== null || scheduling}
          onClick={() => {
            void fetchPayments();
          }}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-purple-800 disabled:opacity-50"
        >
          <RefreshCw size={17} />
          Refresh
        </button>
      </div>

      {/* ERROR */}

      {error && !showScheduleModal && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* SUMMARY CARDS */}

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {summaryCards.map(({ title, value, Icon, textClass, iconClass }) => (
          <div key={title} className="rounded-xl bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">{title}</p>

                <p className={`mt-1 text-2xl font-bold ${textClass}`}>
                  {loadFailed ? "—" : value}
                </p>
              </div>

              <div className={`rounded-lg p-3 ${iconClass}`}>
                <Icon size={24} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* FAILED REQUEST */}

      {loadFailed ? (
        <div className="rounded-xl bg-white p-10 text-center shadow-sm">
          <XCircle size={40} className="mx-auto mb-4 text-red-500" />

          <h2 className="text-lg font-semibold text-gray-700">
            Payments unavailable
          </h2>

          <p className="mt-2 text-sm text-gray-500">
            Payment records could not be retrieved. Please refresh the page or
            log in again.
          </p>
        </div>
      ) : payments.length === 0 ? (
        /* EMPTY STATE */

        <div className="rounded-xl bg-white p-10 text-center shadow-sm">
          <CreditCard size={40} className="mx-auto mb-4 text-gray-400" />

          <h2 className="text-lg font-semibold text-gray-700">
            No initiation payments yet
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            Initiation payments will appear here once applicants select an
            initiation package.
          </p>
        </div>
      ) : (
        <>
          {/* DESKTOP TABLE */}

          <div className="hidden overflow-hidden rounded-xl bg-white shadow-sm lg:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-100 text-xs uppercase text-gray-600">
                  <tr>
                    <th className="px-5 py-4">Applicant</th>

                    <th className="px-5 py-4">Package</th>

                    <th className="px-5 py-4">Amount</th>

                    <th className="px-5 py-4">Method</th>

                    <th className="px-5 py-4">Status</th>

                    <th className="px-5 py-4">Reference</th>

                    <th className="px-5 py-4">Receipt</th>

                    <th className="px-5 py-4">Date</th>

                    <th className="px-5 py-4">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {payments.map((payment) => (
                    <tr
                      key={payment._id}
                      className="transition hover:bg-gray-50"
                    >
                      <td className="px-5 py-4">
                        <div className="font-semibold text-gray-800">
                          {payment.fullName || "Unknown"}
                        </div>

                        <div className="text-xs text-gray-500">
                          {payment.email || "No email"}
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        {getPackageBadge(payment.initiationPackage)}
                      </td>

                      <td className="px-5 py-4 font-semibold text-gray-800">
                        {formatAmount(payment.paymentAmount)}
                      </td>

                      <td className="px-5 py-4">{getPaymentMethod(payment)}</td>

                      <td className="px-5 py-4">{getPaymentStatus(payment)}</td>

                      <td className="max-w-[180px] truncate px-5 py-4 text-xs text-gray-500">
                        {payment.bankTransferReference ||
                          payment.paymentReference ||
                          "—"}
                      </td>

                      <td className="px-5 py-4">{renderReceipt(payment)}</td>

                      <td className="whitespace-nowrap px-5 py-4 text-xs text-gray-500">
                        {formatDate(
                          payment.bankTransferDate ||
                            payment.paymentDate ||
                            payment.createdAt,
                        )}
                      </td>

                      <td className="px-5 py-4">{renderActions(payment)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* MOBILE CARDS */}

          <div className="space-y-4 lg:hidden">
            {payments.map((payment) => (
              <div
                key={payment._id}
                className="rounded-xl bg-white p-5 shadow-sm"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-gray-800">
                      {payment.fullName || "Unknown Applicant"}
                    </h3>

                    <p className="text-xs text-gray-500">
                      {payment.email || "No email"}
                    </p>
                  </div>

                  {getPaymentStatus(payment)}
                </div>

                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-gray-400">Package</p>

                    <div className="mt-1">
                      {getPackageBadge(payment.initiationPackage)}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">Amount</p>

                    <p className="mt-1 font-bold text-gray-800">
                      {formatAmount(payment.paymentAmount)}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">Method</p>

                    <div className="mt-1 font-medium text-gray-700">
                      {getPaymentMethod(payment)}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-gray-400">Date</p>

                    <p className="mt-1 text-xs text-gray-600">
                      {formatDate(
                        payment.bankTransferDate ||
                          payment.paymentDate ||
                          payment.createdAt,
                      )}
                    </p>
                  </div>
                </div>

                {(payment.bankTransferReference ||
                  payment.paymentReference) && (
                  <div className="mt-4">
                    <p className="text-xs text-gray-400">Payment Reference</p>

                    <p className="mt-1 break-all text-sm text-gray-700">
                      {payment.bankTransferReference ||
                        payment.paymentReference}
                    </p>
                  </div>
                )}

                {renderReceipt(payment, true)}

                {renderActions(payment, true)}
              </div>
            ))}
          </div>
        </>
      )}

      {/* SCHEDULE MODAL */}

      {showScheduleModal && selectedPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="initiation-modal-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
          >
            {/* MODAL HEADER */}

            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b bg-purple-900 px-6 py-5 text-white">
              <div>
                <h2 id="initiation-modal-title" className="text-xl font-bold">
                  Schedule Initiation
                </h2>

                <p className="mt-1 text-sm text-purple-100">
                  {selectedPayment.fullName || "Applicant"}
                </p>

                <p className="text-xs text-purple-200">
                  {selectedPayment.email || "No email"}
                </p>
              </div>

              <button
                type="button"
                aria-label="Close scheduling dialog"
                onClick={closeScheduleModal}
                disabled={scheduling}
                className="rounded-lg px-3 py-2 text-xl text-white hover:bg-purple-800 disabled:opacity-50"
              >
                ×
              </button>
            </div>

            <div className="p-6">
              {/* PAYMENT SUMMARY */}

              <div className="mb-6 rounded-xl bg-green-50 p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <CheckCircle size={22} className="text-green-600" />

                  <span className="font-bold text-green-800">
                    Initiation Payment Paid
                  </span>

                  {getPackageBadge(selectedPayment.initiationPackage)}

                  <span className="font-bold text-green-800">
                    {formatAmount(selectedPayment.paymentAmount)}
                  </span>
                </div>
              </div>

              {/* DATE */}

              <div className="mb-5">
                <label
                  htmlFor="initiation-date"
                  className="mb-2 block text-sm font-semibold text-gray-700"
                >
                  <span className="inline-flex items-center gap-2">
                    <CalendarDays size={17} />
                    Initiation Date
                  </span>
                </label>

                <input
                  id="initiation-date"
                  name="initiationDate"
                  type="date"
                  value={initiationDate}
                  onChange={(event) => setInitiationDate(event.target.value)}
                  disabled={scheduling}
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-200 disabled:bg-gray-100"
                />
              </div>

              {/* TIME */}

              <div className="mb-5">
                <label
                  htmlFor="initiation-time"
                  className="mb-2 block text-sm font-semibold text-gray-700"
                >
                  <span className="inline-flex items-center gap-2">
                    <Clock3 size={17} />
                    Initiation Time
                  </span>
                </label>

                <input
                  id="initiation-time"
                  name="initiationTime"
                  type="text"
                  value={initiationTime}
                  onChange={(event) => setInitiationTime(event.target.value)}
                  placeholder="e.g. 10:00 AM"
                  maxLength={100}
                  disabled={scheduling}
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-200 disabled:bg-gray-100"
                />
              </div>

              {/* VENUE */}

              <div className="mb-5">
                <label
                  htmlFor="initiation-venue"
                  className="mb-2 block text-sm font-semibold text-gray-700"
                >
                  <span className="inline-flex items-center gap-2">
                    <MapPin size={17} />
                    Initiation Venue
                  </span>
                </label>

                <input
                  id="initiation-venue"
                  name="initiationVenue"
                  type="text"
                  value={initiationVenue}
                  onChange={(event) => setInitiationVenue(event.target.value)}
                  placeholder="Enter the initiation venue"
                  maxLength={500}
                  disabled={scheduling}
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-200 disabled:bg-gray-100"
                />
              </div>

              {/* INSTRUCTIONS */}

              <div className="mb-5">
                <label
                  htmlFor="initiation-instructions"
                  className="mb-2 block text-sm font-semibold text-gray-700"
                >
                  Initiation Instructions
                </label>

                <textarea
                  id="initiation-instructions"
                  name="initiationInstructions"
                  value={initiationInstructions}
                  onChange={(event) =>
                    setInitiationInstructions(event.target.value)
                  }
                  placeholder="Enter everything the applicant needs to know before attending the initiation."
                  rows={6}
                  maxLength={5000}
                  disabled={scheduling}
                  className="w-full resize-none rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-200 disabled:bg-gray-100"
                />
              </div>

              {/* MODAL ERROR */}

              {error && (
                <div
                  role="alert"
                  className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              {/* NOTICE */}

              <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="text-sm leading-6 text-blue-800">
                  When you click the button below, the initiation date, time,
                  venue and instructions will be submitted to the server for
                  saving and sending the initiation email to the applicant.
                </p>
              </div>

              {/* BUTTONS */}

              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeScheduleModal}
                  disabled={scheduling}
                  className="rounded-lg border border-gray-300 px-5 py-3 font-semibold text-gray-700 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void handleScheduleAndSend();
                  }}
                  disabled={scheduling}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-purple-700 px-5 py-3 font-bold text-white transition hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {scheduling ? (
                    <>
                      <Loader2 size={19} className="animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send size={19} />
                      Schedule & Send Details
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InitiationPayments;
