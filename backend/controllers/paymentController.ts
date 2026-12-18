import Stripe from 'stripe';
import { Request, Response } from 'express';
import MembershipApplication from '../models/membershipApplicationModel';
import Pricing from '../models/pricingModel';
import { sendInitiationPaymentReceiptEmail } from '../utils/sendEmail';
import { receiveStripeWebhook } from '../services/stripeWebhookIngress';
import { validatePaidCheckoutSession } from '../services/stripeCheckoutValidation';
import {
  createPrivateUploadToken,
  verifyPrivateUploadToken,
} from '../utils/privateCloudinaryMedia';

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

// ======================================================
// INITIATION PACKAGE INFORMATION
// ======================================================
//
// Prices are now loaded from the central Pricing model.
// Names and descriptions remain here.
//

const initiationPackages = {
  Basic: {
    name: 'Basic Initiation Package',
    description:
      'Irilẹ̀ (Right of Passage), Ikúta (3rd Day Ritual), Ikojá (7th Day Ritual)',
  },

  Standard: {
    name: 'Standard Initiation Package',
    description:
      'Irilẹ̀ (Right of Passage), Ikúta (3rd Day Ritual), Ikojá (7th Day Ritual), Ibori',
  },

  Premium: {
    name: 'Premium Initiation Package',
    description:
      'Irilẹ̀ (Right of Passage), Ikúta (3rd Day Ritual), Ikojá (7th Day Ritual), Ibori, Eran Oro, Ikorita',
  },
} as const;

type PackageName = keyof typeof initiationPackages;

// ======================================================
// GET CURRENT PRICING
// ======================================================

const getCurrentPricing = async () => {
  let pricing = await Pricing.findOne();

  if (!pricing) {
    pricing = await Pricing.create({});
  }

  return pricing;
};

// ======================================================
// BANK TRANSFER DETAILS
// ======================================================

const BANK_TRANSFER_DETAILS = {
  bankName: process.env.BANK_TRANSFER_BANK_NAME || '',
  accountName: process.env.BANK_TRANSFER_ACCOUNT_NAME || '',
  accountNumber: process.env.BANK_TRANSFER_ACCOUNT_NUMBER || '',
  additionalInfo: process.env.BANK_TRANSFER_ADDITIONAL_INFO || '',
};

// ======================================================
// INITIALIZE MEMBERSHIP APPLICATION FEE - STRIPE
// ======================================================

export const initializeApplicationFeePayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (!stripe) {
      res.status(500).json({
        success: false,
        message: 'Stripe is not configured.',
      });
      return;
    }

    const applicationId = req.query.applicationId as string;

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

    if (application.applicationFeeStatus === 'Paid') {
      res.status(400).json({
        success: false,
        message: 'The membership application fee has already been paid.',
      });
      return;
    }

    // Get current central pricing
    const pricing = await getCurrentPricing();

    // Convert USD to Stripe cents
    const applicationFeeAmount = Math.round(pricing.applicationFee * 100);

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',

      payment_method_types: ['card'],

      customer_email: application.email,

      line_items: [
        {
          price_data: {
            currency: 'usd',

            product_data: {
              name: 'Membership Application Fee',

              description:
                'Membership application processing fee for Ajangbile Heritage.',

              metadata: {
                applicationId: String(application._id),
                paymentType: 'application_fee',
              },
            },

            unit_amount: applicationFeeAmount,
          },

          quantity: 1,
        },
      ],

      billing_address_collection: 'required',

      phone_number_collection: {
        enabled: true,
      },

      metadata: {
        applicationId: String(application._id),
        paymentType: 'application_fee',
        expectedAmountCents: String(applicationFeeAmount),
      },

      success_url:
        `${process.env.CLIENT_URL}/application-fee-success` +
        `?session_id={CHECKOUT_SESSION_ID}`,

      cancel_url: `${process.env.CLIENT_URL}/become-member`,
    });

    if (!session.url) {
      res.status(500).json({
        success: false,
        message: 'Stripe checkout URL was not created.',
      });
      return;
    }

    application.applicationFeeReference = session.id;
    application.applicationFeeAmount = pricing.applicationFee;

    await application.save();

    res.redirect(session.url);
  } catch (error: any) {
    console.error('❌ Stripe application fee error:');
    console.error(error);

    res.status(500).json({
      success: false,
      message:
        error?.message ||
        'Unable to initialize membership application payment.',
    });
  }
};

// ======================================================
// INITIALIZE MEMBERSHIP INITIATION PAYMENT - STRIPE
// ======================================================

export const initializeInitiationPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (!stripe) {
      res.status(500).json({
        success: false,
        message: 'Stripe is not configured.',
      });
      return;
    }

    const applicationId = req.query.applicationId as string;
    const packageName = req.query.packageName as PackageName;

    if (!applicationId || !packageName) {
      res.status(400).json({
        success: false,
        message: 'Missing applicationId or package.',
      });
      return;
    }

    if (!(packageName in initiationPackages)) {
      res.status(400).json({
        success: false,
        message: 'Invalid initiation package.',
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

    if (application.status !== 'Accepted') {
      res.status(400).json({
        success: false,
        message:
          'This membership application has not been approved for initiation payment.',
      });
      return;
    }

    if (application.paymentStatus === 'Paid') {
      res.status(400).json({
        success: false,
        message: 'Initiation payment has already been completed.',
      });
      return;
    }

    // Get current central pricing
    const pricing = await getCurrentPricing();

    const packagePrices = {
      Basic: pricing.basicInitiation,
      Standard: pricing.standardInitiation,
      Premium: pricing.premiumInitiation,
    };

    const selectedPackage = initiationPackages[packageName];

    const amountUSD = packagePrices[packageName];

    // Convert USD to Stripe cents
    const amountInCents = Math.round(amountUSD * 100);

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',

      payment_method_types: ['card'],

      customer_email: application.email,

      line_items: [
        {
          price_data: {
            currency: 'usd',

            product_data: {
              name: selectedPackage.name,

              description: selectedPackage.description,

              metadata: {
                applicationId: String(application._id),
                packageName,
                paymentType: 'initiation_fee',
                expectedAmountCents: String(amountInCents),
              },
            },

            unit_amount: amountInCents,
          },

          quantity: 1,
        },
      ],

      billing_address_collection: 'required',

      phone_number_collection: {
        enabled: true,
      },

      metadata: {
        applicationId: String(application._id),
        packageName,
        paymentType: 'initiation_fee',
        expectedAmountCents: String(amountInCents),
      },

      success_url:
        `${process.env.CLIENT_URL}/payment-success` +
        `?session_id={CHECKOUT_SESSION_ID}`,

      cancel_url: `${process.env.CLIENT_URL}/ogboni-login`,
    });

    if (!session.url) {
      res.status(500).json({
        success: false,
        message: 'Stripe checkout URL was not created.',
      });
      return;
    }

    // The chosen package and amount remain in this Stripe session's metadata
    // until payment is confirmed. An abandoned checkout is not a payment
    // record; processMembershipCheckout saves these fields after confirmation.

    res.redirect(session.url);
  } catch (error: any) {
    console.error('❌ Stripe initiation payment error:');
    console.error(error);

    res.status(500).json({
      success: false,
      message: error?.message || 'Unable to initialize initiation payment.',
    });
  }
};

// ======================================================
// GET BANK TRANSFER DETAILS FOR INITIATION
// ======================================================
//
// IMPORTANT:
// This endpoint only displays bank-transfer information.
//
// It does NOT set paymentMethod to bank_transfer.
//

export const getInitiationBankTransferDetails = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applicationId = req.query.applicationId as string;

    const packageName = (req.query.packageName ||
      req.query.package) as PackageName;

    if (!applicationId || !packageName) {
      res.status(400).json({
        success: false,
        message: 'Missing applicationId or package.',
      });
      return;
    }

    if (!(packageName in initiationPackages)) {
      res.status(400).json({
        success: false,
        message: 'Invalid initiation package.',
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

    if (application.status !== 'Accepted') {
      res.status(400).json({
        success: false,
        message:
          'This membership application has not been approved for initiation payment.',
      });
      return;
    }

    if (application.paymentStatus === 'Paid') {
      res.status(400).json({
        success: false,
        message: 'Initiation payment has already been completed.',
      });
      return;
    }

    // Get current central pricing
    const pricing = await getCurrentPricing();

    const packagePrices = {
      Basic: pricing.basicInitiation,
      Standard: pricing.standardInitiation,
      Premium: pricing.premiumInitiation,
    };

    const selectedPackage = initiationPackages[packageName];

    const amountUSD = packagePrices[packageName];

    res.status(200).json({
      success: true,

      payment: {
        applicationId: String(application._id),
        packageName,
        packageDisplayName: selectedPackage.name,
        amountUSD,
      },

      bankDetails: BANK_TRANSFER_DETAILS,

      notice:
        'Please send the current Naira equivalent of the USD amount shown above. Exchange rates may change, so confirm the current equivalent before making your transfer.',

      receiptNotice:
        'Please save a screenshot of your payment receipt. The payment receipt will be required when you submit your transfer confirmation.',
    });
  } catch (error: any) {
    console.error('❌ Bank transfer details error:');
    console.error(error);

    res.status(500).json({
      success: false,
      message:
        error?.message || 'Unable to load bank transfer payment details.',
    });
  }
};

// ======================================================
// SUBMIT INITIATION BANK TRANSFER
// ======================================================
//
// The customer is officially classified as a bank-transfer
// payer only when they submit their transfer receipt.
//
// Payment remains Pending until an admin verifies it.
//

export const submitInitiationBankTransfer = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const {
      applicationId,
      packageName,
      receiptToken,
      receiptUrl,
      transferReference,
    } = req.body;
    const submittedReceiptToken = receiptToken || receiptUrl;

    if (!applicationId || !packageName || !submittedReceiptToken) {
      res.status(400).json({
        success: false,
        message: 'Application ID, package and payment receipt are required.',
      });
      return;
    }

    if (!(packageName in initiationPackages)) {
      res.status(400).json({
        success: false,
        message: 'Invalid initiation package.',
      });
      return;
    }

    const receiptPublicId = verifyPrivateUploadToken(
      submittedReceiptToken,
      'initiation-transfer-receipt',
    );

    const application = await MembershipApplication.findById(applicationId);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Membership application not found.',
      });
      return;
    }

    if (application.status !== 'Accepted') {
      res.status(400).json({
        success: false,
        message:
          'This membership application has not been approved for initiation payment.',
      });
      return;
    }

    if (application.paymentStatus === 'Paid') {
      res.status(400).json({
        success: false,
        message: 'Initiation payment has already been completed.',
      });
      return;
    }

    // Get current central pricing
    const pricing = await getCurrentPricing();

    const packagePrices = {
      Basic: pricing.basicInitiation,
      Standard: pricing.standardInitiation,
      Premium: pricing.premiumInitiation,
    };

    const amountUSD = packagePrices[packageName as PackageName];

    application.initiationPackage = packageName;

    application.paymentAmount = amountUSD;

    // The payment is now officially a bank transfer.
    application.paymentMethod = 'bank_transfer';

    application.bankTransferStatus = 'Pending';

    application.bankTransferReference = transferReference || '';

    application.bankTransferReceipt = receiptPublicId;

    application.bankTransferReceiptPublicId = receiptPublicId;

    application.bankTransferDate = new Date();

    application.paymentStatus = 'Pending';

    // Do not leave a previous Stripe Checkout Session ID
    // in the main paymentReference field.
    application.paymentReference = '';

    await application.save();

    res.status(200).json({
      success: true,

      message: 'Your transfer receipt has been submitted successfully.',

      redirectUrl: '/bank-transfer-success',
    });
  } catch (error: any) {
    console.error('❌ Bank transfer submission error:');
    console.error(error);

    res.status(500).json({
      success: false,
      message: error?.message || 'Unable to submit your bank transfer receipt.',
    });
  }
};

// ======================================================
// ADMIN VERIFY INITIATION BANK TRANSFER
// ======================================================

export const verifyInitiationBankTransfer = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applicationId = req.params.applicationId;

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

    if (
      application.paymentMethod !== 'bank_transfer' ||
      application.bankTransferStatus !== 'Pending'
    ) {
      res.status(400).json({
        success: false,
        message: 'There is no pending bank transfer awaiting verification.',
      });
      return;
    }

    application.bankTransferStatus = 'Verified';

    application.paymentStatus = 'Paid';

    application.paymentReference =
      application.bankTransferReference || 'BANK_TRANSFER';

    application.paymentDate = new Date();

    application.status = 'Paid';

    await application.save();

    res.status(200).json({
      success: true,
      message: 'Bank transfer verified successfully.',
      application,
    });
  } catch (error: any) {
    console.error('❌ Bank transfer verification error:');
    console.error(error);

    res.status(500).json({
      success: false,
      message: error?.message || 'Unable to verify bank transfer.',
    });
  }
};

// ======================================================
// ADMIN REJECT INITIATION BANK TRANSFER
// ======================================================

export const rejectInitiationBankTransfer = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applicationId = req.params.applicationId;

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

    if (
      application.paymentMethod !== 'bank_transfer' ||
      application.bankTransferStatus !== 'Pending'
    ) {
      res.status(400).json({
        success: false,
        message: 'There is no pending bank transfer awaiting rejection.',
      });
      return;
    }

    application.bankTransferStatus = 'Rejected';

    application.paymentStatus = 'Pending';

    await application.save();

    res.status(200).json({
      success: true,
      message: 'Bank transfer rejected.',
      application,
    });
  } catch (error: any) {
    console.error('❌ Bank transfer rejection error:');
    console.error(error);

    res.status(500).json({
      success: false,
      message: error?.message || 'Unable to reject bank transfer.',
    });
  }
};

// ======================================================
export const processMembershipCheckout = async (
  session: Stripe.Checkout.Session,
): Promise<void> => {
  const amountCents = validatePaidCheckoutSession(session);
  const applicationId = session.metadata?.applicationId;
  const paymentType = session.metadata?.paymentType;
  const packageName = session.metadata?.packageName;

  if (
    !applicationId ||
    (paymentType !== 'application_fee' && paymentType !== 'initiation_fee')
  ) {
    throw new Error('Stripe membership session metadata is invalid.');
  }

  const application = await MembershipApplication.findById(applicationId);

  if (!application) {
    throw new Error('Stripe membership application was not found.');
  }

  const amountPaid = amountCents / 100;
  const paymentReference =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.id;

  const sendInitiationReceipt = async (
    receiptApplication: {
      _id: unknown;
      email?: string;
      fullName?: string;
      paymentAmount?: number;
      initiationPackage?: string;
    },
    receiptDate: Date,
  ) => {
    if (!receiptApplication.email) {
      console.error('[StripeWebhook] Initiation receipt has no recipient email.', {
        applicationId: String(receiptApplication._id),
      });
      return;
    }

    try {
      await sendInitiationPaymentReceiptEmail({
        email: receiptApplication.email,
        fullName: receiptApplication.fullName || 'Member',
        packageName:
          receiptApplication.initiationPackage || packageName || 'Membership',
        amount: Number(receiptApplication.paymentAmount ?? amountPaid),
        paymentReference,
        paymentDate: receiptDate,
        paymentMethod: 'Stripe',
        idempotencyKey: `initiation-payment-receipt/${String(receiptApplication._id)}`,
      });
    } catch (error) {
      console.error('[StripeWebhook] Initiation receipt email could not be sent.', {
        applicationId: String(receiptApplication._id),
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  };

  if (paymentType === 'application_fee') {
    if (application.applicationFeeStatus === 'Paid') {
      return;
    }

    if (
      application.applicationFeeReference === session.id &&
      Number.isFinite(application.applicationFeeAmount) &&
      Math.round(Number(application.applicationFeeAmount) * 100) !== amountCents
    ) {
      throw new Error('Stripe application fee amount does not match its record.');
    }

    if (application.applicationFeeBankTransferStatus === 'Verified') {
      console.warn(
        '[StripeWebhook] Application fee already has a verified bank transfer.',
      );
      return;
    }

    const result = await MembershipApplication.updateOne(
      {
        _id: application._id,
        applicationFeeStatus: { $ne: 'Paid' },
        applicationFeeBankTransferStatus: { $ne: 'Verified' },
      },
      {
        $set: {
          applicationFeeStatus: 'Paid',
          applicationFeeAmount: amountPaid,
          applicationFeeReference: paymentReference,
          applicationFeeDate: new Date(),
          applicationFeePaymentMethod: 'stripe',
        },
      },
    );

    if (result.matchedCount === 0) {
      const latestApplication = await MembershipApplication.findById(
        application._id,
      );

      if (
        latestApplication?.applicationFeeStatus !== 'Paid' &&
        latestApplication?.applicationFeeBankTransferStatus !== 'Verified'
      ) {
        throw new Error('Membership application fee changed before confirmation.');
      }

      return;
    }

    await MembershipApplication.updateOne(
      { _id: application._id, status: 'Payment Pending' },
      { $set: { status: 'Pending' } },
    );
    return;
  }

  if (
    packageName !== 'Basic' &&
    packageName !== 'Standard' &&
    packageName !== 'Premium'
  ) {
    throw new Error('Stripe initiation package is invalid.');
  }

  if (application.paymentStatus === 'Paid') {
    const paymentDate = application.paymentDate
      ? new Date(application.paymentDate)
      : undefined;
    const withinResendRetryWindow =
      paymentDate &&
      Date.now() - paymentDate.getTime() < 23 * 60 * 60 * 1_000;

    // The webhook worker and Stripe return route can both confirm the same
    // session. Reuse Resend's idempotency key so a retry after a transient
    // email error cannot create a duplicate receipt.
    if (
      application.paymentMethod === 'stripe' &&
      application.paymentReference === paymentReference &&
      withinResendRetryWindow
    ) {
      await sendInitiationReceipt(application, paymentDate);
    }
    return;
  }

  if (application.status !== 'Accepted') {
    throw new Error('Membership application is not eligible for initiation payment.');
  }

  if (
    application.paymentReference === session.id &&
    Number.isFinite(application.paymentAmount) &&
    Math.round(Number(application.paymentAmount) * 100) !== amountCents
  ) {
    throw new Error('Stripe initiation amount does not match its payment record.');
  }

  const paymentDate = new Date();
  const result = await MembershipApplication.updateOne(
    {
      _id: application._id,
      status: 'Accepted',
      paymentStatus: { $ne: 'Paid' },
    },
    {
      $set: {
        paymentStatus: 'Paid',
        paymentMethod: 'stripe',
        paymentReference,
        paymentDate,
        paymentAmount: amountPaid,
        initiationPackage: packageName,
        status: 'Paid',
      },
    },
  );

  if (result.matchedCount === 0) {
    const latestApplication = await MembershipApplication.findById(
      application._id,
    );

    if (latestApplication?.paymentStatus !== 'Paid') {
      throw new Error('Initiation payment changed before confirmation.');
    }

    if (
      latestApplication.paymentMethod === 'stripe' &&
      latestApplication.paymentReference === paymentReference
    ) {
      const latestPaymentDate = latestApplication.paymentDate
        ? new Date(latestApplication.paymentDate)
        : paymentDate;
      const withinResendRetryWindow =
        Date.now() - latestPaymentDate.getTime() < 23 * 60 * 60 * 1_000;

      if (withinResendRetryWindow) {
        await sendInitiationReceipt(latestApplication, latestPaymentDate);
      }
    }

    return;
  }

  await sendInitiationReceipt(
    {
      _id: application._id,
      email: application.email,
      fullName: application.fullName,
      paymentAmount: amountPaid,
      initiationPackage: packageName,
    },
    paymentDate,
  );
};

export const stripeInitiationWebhook = async (
  req: Request,
  res: Response,
): Promise<void> =>
  receiveStripeWebhook(req, res, 'STRIPE_MEMBERSHIP_WEBHOOK_SECRET');

// VERIFY STRIPE PAYMENT
// ======================================================

export const verifyPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (!stripe) {
      res.status(500).json({
        success: false,
        message: 'Stripe is not configured.',
      });
      return;
    }

    const sessionId = req.query.session_id || req.query.sessionId;

    if (!sessionId) {
      res.status(400).json({
        success: false,
        message: 'Stripe session ID missing.',
      });
      return;
    }

    const session = await stripe.checkout.sessions.retrieve(
      sessionId as string,
    );

    if (session.payment_status !== 'paid') {
      res.status(400).json({
        success: false,
        message: 'Payment has not been completed.',
      });
      return;
    }

    await processMembershipCheckout(session);

    res.redirect(`${process.env.CLIENT_URL}/payment-success`);
  } catch (error: any) {
    console.error('❌ Stripe payment verification error:');

    console.error(error);

    res.status(500).json({
      success: false,
      message: error?.message || 'Unable to verify payment.',
    });
  }
};

// ======================================================
// UPLOAD INITIATION BANK TRANSFER RECEIPT
// ======================================================

export const uploadInitiationBankTransferReceipt = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const images = req.body.images as string[] | undefined;

    if (!images || !images.length) {
      res.status(400).json({
        success: false,
        message: 'Please upload a payment receipt.',
      });
      return;
    }

    const receiptToken = createPrivateUploadToken(
      images[0],
      'initiation-transfer-receipt',
    );

    res.set('Cache-Control', 'no-store');
    res.status(200).json({
      success: true,
      message: 'Payment receipt uploaded successfully.',
      receiptToken,
      // Kept temporarily for deployed frontends that still read this field.
      // The value is an expiring submission token, never a media URL.
      receiptUrl: receiptToken,
    });
  } catch (error: any) {
    console.error('❌ Receipt upload error:');
    console.error(error);

    res.status(500).json({
      success: false,
      message: error?.message || 'Unable to upload payment receipt.',
    });
  }
};
