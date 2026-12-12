import { Request, Response } from 'express';
import MembershipApplication from '../models/membershipApplicationModel';
import { sendInitiationPaymentReceiptEmail } from '../utils/sendEmail';

// ======================================================
// HELPERS
// ======================================================

const isStripeReference = (reference?: string): boolean => {
  if (!reference) {
    return false;
  }

  return reference.startsWith('pi_') || reference.startsWith('cs_');
};

const getPackageAmount = (packageName?: string): number | undefined => {
  switch (packageName) {
    case 'Basic':
      return 224;

    case 'Standard':
      return 450;

    case 'Premium':
      return 750;

    default:
      return undefined;
  }
};

// ======================================================
// NORMALIZE INITIATION PAYMENT
// ======================================================
//
// Some older records were Stripe payments but were
// incorrectly saved with:
//
// paymentMethod: "bank_transfer"
//
// Stripe references allow us to identify those records
// safely without changing genuine bank-transfer payments.
// ======================================================

const normalizeInitiationPayment = (application: any) => {
  const normalized = {
    ...application,
  };

  const stripePayment = isStripeReference(application.paymentReference);
  const hasTransferRecord = Boolean(
    application.bankTransferStatus &&
      (application.paymentMethod === 'bank_transfer' ||
        application.bankTransferReference ||
        application.bankTransferReceipt),
  );

  if (application.paymentStatus !== 'Paid' && !hasTransferRecord) {
    // Legacy checkout initialization wrote the selected package before the
    // Stripe payment completed. Do not present those abandoned selections as
    // payment records in admin responses.
    normalized.initiationPackage = undefined;
    normalized.paymentAmount = undefined;
    normalized.paymentMethod = undefined;
    normalized.paymentReference = undefined;
    normalized.paymentDate = undefined;
  }

  if (stripePayment && application.paymentStatus === 'Paid') {
    normalized.paymentMethod = 'stripe';

    const correctAmount = getPackageAmount(application.initiationPackage);

    if (
      correctAmount !== undefined &&
      !Number.isFinite(normalized.paymentAmount)
    ) {
      normalized.paymentAmount = correctAmount;
    }

    // Old Stripe records should not display bank-transfer
    // status information.
    normalized.bankTransferStatus = undefined;
    normalized.bankTransferReference = '';
    normalized.bankTransferReceipt = '';
    normalized.bankTransferReceiptPublicId = '';
  } else if (stripePayment && hasTransferRecord) {
    // Older checkout initialization overwrote the current payment reference
    // after a transfer receipt had already been submitted. Preserve the real
    // transfer in the admin response so it can still be reviewed.
    normalized.paymentMethod = 'bank_transfer';
    normalized.paymentReference = application.bankTransferReference;
  } else if (stripePayment) {
    // An unpaid Checkout Session is an attempt, not a payment transaction.
    // Keep the applicant's outstanding obligation visible without exposing
    // the abandoned session as a payment reference.
    normalized.paymentMethod = undefined;
    normalized.paymentReference = undefined;
    normalized.bankTransferStatus = undefined;
    normalized.bankTransferReference = '';
    normalized.bankTransferReceipt = '';
    normalized.bankTransferReceiptPublicId = '';
  }

  return normalized;
};

// ======================================================
// GET ALL INITIATION PAYMENTS
// ======================================================

export const getAllInitiationPayments = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applications = await MembershipApplication.find({
      initiationPackage: {
        $in: ['Basic', 'Standard', 'Premium'],
      },
      $or: [
        { paymentStatus: 'Paid' },
        {
          bankTransferStatus: { $in: ['Pending', 'Verified', 'Rejected'] },
          $or: [
            { paymentMethod: 'bank_transfer' },
            { bankTransferReference: { $exists: true, $ne: '' } },
            { bankTransferReceipt: { $exists: true, $ne: '' } },
          ],
        },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    const normalizedApplications = applications.map(normalizeInitiationPayment);

    res.status(200).json({
      success: true,
      count: normalizedApplications.length,
      applications: normalizedApplications,
    });
  } catch (error: unknown) {
    console.error('❌ Error fetching initiation payments:', error);

    const message =
      error instanceof Error
        ? error.message
        : 'Unable to fetch initiation payments.';

    res.status(500).json({
      success: false,
      message,
    });
  }
};

// ======================================================
// GET PENDING INITIATION BANK TRANSFERS
// ======================================================

export const getPendingInitiationPayments = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applications = await MembershipApplication.find({
      initiationPackage: {
        $in: ['Basic', 'Standard', 'Premium'],
      },

      bankTransferStatus: 'Pending',

      paymentStatus: 'Pending',

      $or: [
        { paymentMethod: 'bank_transfer' },
        { bankTransferReference: { $exists: true, $ne: '' } },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    const bankTransferApplications = applications
      .filter((application) => Boolean(application.bankTransferReference))
      .map(normalizeInitiationPayment);

    res.status(200).json({
      success: true,
      count: bankTransferApplications.length,
      applications: bankTransferApplications,
    });
  } catch (error: unknown) {
    console.error('❌ Error fetching pending initiation payments:', error);

    const message =
      error instanceof Error
        ? error.message
        : 'Unable to fetch pending initiation payments.';

    res.status(500).json({
      success: false,
      message,
    });
  }
};

// ======================================================
// GET SINGLE INITIATION PAYMENT
// ======================================================

export const getInitiationPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { applicationId } = req.params;

    if (!applicationId) {
      res.status(400).json({
        success: false,
        message: 'Missing application ID.',
      });

      return;
    }

    const application =
      await MembershipApplication.findById(applicationId).lean();

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Membership application not found.',
      });

      return;
    }

    const normalizedApplication = normalizeInitiationPayment(application);

    res.status(200).json({
      success: true,
      application: normalizedApplication,
    });
  } catch (error: unknown) {
    console.error('❌ Error fetching initiation payment:', error);

    const message =
      error instanceof Error
        ? error.message
        : 'Unable to fetch initiation payment.';

    res.status(500).json({
      success: false,
      message,
    });
  }
};

// ======================================================
// VERIFY INITIATION BANK TRANSFER
// ======================================================

export const verifyInitiationBankTransfer = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { applicationId } = req.params;

    if (!applicationId) {
      res.status(400).json({
        success: false,
        message: 'Missing application ID.',
      });

      return;
    }

    const application = await MembershipApplication.findById(applicationId);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Membership application not found.',
      });

      return;
    }

    // ==================================================
    // PROTECT AGAINST OLD STRIPE RECORDS
    // ==================================================

    const hasPendingBankTransfer =
      application.bankTransferStatus === 'Pending' &&
      Boolean(application.bankTransferReference);

    if (
      isStripeReference(application.paymentReference) &&
      !hasPendingBankTransfer
    ) {
      res.status(400).json({
        success: false,
        message:
          'This payment is a Stripe payment and cannot be manually verified as a bank transfer.',
      });

      return;
    }

    // ==================================================
    // ONLY BANK TRANSFERS CAN BE MANUALLY VERIFIED
    // ==================================================

    if (
      application.paymentMethod !== 'bank_transfer' &&
      !hasPendingBankTransfer
    ) {
      res.status(400).json({
        success: false,
        message:
          'Only bank transfer initiation payments can be manually verified.',
      });

      return;
    }

    // ==================================================
    // ALREADY PAID
    // ==================================================

    if (
      application.paymentStatus === 'Paid' ||
      application.bankTransferStatus === 'Verified'
    ) {
      res.status(400).json({
        success: false,
        message: 'This initiation payment has already been verified.',
      });

      return;
    }

    // ==================================================
    // ALREADY REJECTED
    // ==================================================

    if (application.bankTransferStatus === 'Rejected') {
      res.status(400).json({
        success: false,
        message:
          'This bank transfer has already been rejected and cannot be verified.',
      });

      return;
    }

    // ==================================================
    // VERIFY PAYMENT
    // ==================================================

    const paymentReference =
      application.bankTransferReference || 'BANK_TRANSFER';
    const paymentDate = new Date();
    const verification = await MembershipApplication.updateOne(
      {
        _id: application._id,
        paymentStatus: { $ne: 'Paid' },
        bankTransferStatus: { $nin: ['Verified', 'Rejected'] },
      },
      {
        $set: {
          bankTransferStatus: 'Verified',
          paymentStatus: 'Paid',
          paymentReference,
          paymentDate,
          status: 'Paid',
        },
      },
    );

    if (verification.matchedCount === 0) {
      res.status(409).json({
        success: false,
        message: 'This initiation payment changed before it could be verified.',
      });
      return;
    }

    application.bankTransferStatus = 'Verified';
    application.paymentStatus = 'Paid';
    application.paymentReference = paymentReference;
    application.paymentDate = paymentDate;
    application.status = 'Paid';

    let receiptEmailSent = false;
    try {
      await sendInitiationPaymentReceiptEmail({
        email: application.email,
        fullName: application.fullName || 'Member',
        packageName: application.initiationPackage || 'Membership',
        amount: Number(application.paymentAmount || 0),
        paymentReference,
        paymentDate,
        paymentMethod: 'Bank transfer',
        idempotencyKey: `initiation-payment-receipt/${String(application._id)}`,
      });
      receiptEmailSent = true;
    } catch (error) {
      console.error('❌ Initiation payment verified but receipt email failed:', {
        applicationId: String(application._id),
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
    }

    console.log('======================================');
    console.log('✅ INITIATION BANK TRANSFER VERIFIED');
    console.log(`Application ID: ${application._id}`);
    console.log(`Applicant: ${application.fullName || 'Not provided'}`);
    console.log(`Package: ${application.initiationPackage || 'Not provided'}`);
    console.log(
      `Amount: $${Number(application.paymentAmount || 0).toFixed(2)}`,
    );
    console.log(`Email: ${application.email || 'Not provided'}`);
    console.log(`Payment Status: ${application.paymentStatus}`);
    console.log(`Bank Transfer Status: ${application.bankTransferStatus}`);
    console.log('======================================');

    res.status(200).json({
      success: true,
      message: receiptEmailSent
        ? 'Initiation bank transfer verified and receipt emailed successfully.'
        : 'Initiation bank transfer verified, but the receipt email could not be sent.',
      receiptEmailSent,
      application,
    });
  } catch (error: unknown) {
    console.error('❌ Error verifying initiation bank transfer:', error);

    const message =
      error instanceof Error
        ? error.message
        : 'Unable to verify initiation bank transfer.';

    res.status(500).json({
      success: false,
      message,
    });
  }
};

// ======================================================
// REJECT INITIATION BANK TRANSFER
// ======================================================

export const rejectInitiationBankTransfer = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { applicationId } = req.params;

    if (!applicationId) {
      res.status(400).json({
        success: false,
        message: 'Missing application ID.',
      });

      return;
    }

    const application = await MembershipApplication.findById(applicationId);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Membership application not found.',
      });

      return;
    }

    // ==================================================
    // PROTECT AGAINST OLD STRIPE RECORDS
    // ==================================================

    const hasPendingBankTransfer =
      application.bankTransferStatus === 'Pending' &&
      Boolean(application.bankTransferReference);

    if (
      isStripeReference(application.paymentReference) &&
      !hasPendingBankTransfer
    ) {
      res.status(400).json({
        success: false,
        message:
          'This payment is a Stripe payment and cannot be manually rejected as a bank transfer.',
      });

      return;
    }

    // ==================================================
    // ONLY BANK TRANSFERS CAN BE MANUALLY REJECTED
    // ==================================================

    if (
      application.paymentMethod !== 'bank_transfer' &&
      !hasPendingBankTransfer
    ) {
      res.status(400).json({
        success: false,
        message:
          'Only bank transfer initiation payments can be manually rejected.',
      });

      return;
    }

    // ==================================================
    // ALREADY PAID
    // ==================================================

    if (
      application.paymentStatus === 'Paid' ||
      application.bankTransferStatus === 'Verified'
    ) {
      res.status(400).json({
        success: false,
        message:
          'This initiation payment has already been verified and cannot be rejected.',
      });

      return;
    }

    // ==================================================
    // ALREADY REJECTED
    // ==================================================

    if (application.bankTransferStatus === 'Rejected') {
      res.status(400).json({
        success: false,
        message: 'This bank transfer has already been rejected.',
      });

      return;
    }

    // ==================================================
    // REJECT PAYMENT
    // ==================================================

    application.bankTransferStatus = 'Rejected';

    application.paymentStatus = 'Pending';

    await application.save();

    console.log('======================================');
    console.log('❌ INITIATION BANK TRANSFER REJECTED');
    console.log(`Application ID: ${application._id}`);
    console.log(`Applicant: ${application.fullName || 'Not provided'}`);
    console.log(`Package: ${application.initiationPackage || 'Not provided'}`);
    console.log(
      `Amount: $${Number(application.paymentAmount || 0).toFixed(2)}`,
    );
    console.log(`Email: ${application.email || 'Not provided'}`);
    console.log(`Payment Status: ${application.paymentStatus}`);
    console.log(`Bank Transfer Status: ${application.bankTransferStatus}`);
    console.log('======================================');

    res.status(200).json({
      success: true,
      message: 'Initiation bank transfer rejected.',
      application,
    });
  } catch (error: unknown) {
    console.error('❌ Error rejecting initiation bank transfer:', error);

    const message =
      error instanceof Error
        ? error.message
        : 'Unable to reject initiation bank transfer.';

    res.status(500).json({
      success: false,
      message,
    });
  }
};
