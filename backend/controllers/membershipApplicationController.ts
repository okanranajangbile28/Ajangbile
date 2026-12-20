import { logSafeError } from '../utils/safeLog';
import { Request, Response } from 'express';
import MembershipApplication from '../models/membershipApplicationModel';
import Pricing from '../models/pricingModel';
import { v2 as cloudinary } from 'cloudinary';
import crypto from 'crypto';
import { sendMembershipApprovalEmail } from '../utils/sendEmail';
import { sendMembershipApprovalSMS } from '../utils/sendSMS';
import catchAsync from '../utils/catchAsync';
import AppError from '../utils/appError';
import { sendInitiationEmail } from '../utils/sendInitiationEmail';
import {
  assertApplicationReceiptAuthorizationConfigured,
  createApplicationReceiptAuthorization,
  verifyApplicationReceiptAuthorization,
} from '../utils/applicationReceiptAuthorization';
import { sendSafeControllerError } from '../utils/safeControllerError';

// =======================
// CLOUDINARY CONFIG
// =======================

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

// =======================
// CLOUDINARY UPLOAD HELPER
// =======================

interface UploadedPrivateImage {
  publicId: string;
  secureUrl: string;
}

const uploadToCloudinary = (
  file: Express.Multer.File,
  folder: string,
): Promise<UploadedPrivateImage> => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        type: 'authenticated',
        format: 'webp',
        overwrite: false,
        transformation: [
          {
            width: 1500,
            height: 1500,
            crop: 'limit',
          },
        ],
        public_id: `private-${folder.replace(/[^A-Za-z0-9]+/g, '-')}-${Date.now()}-${crypto
          .randomBytes(8)
          .toString('hex')}`,
      },
      (error, result) => {
        if (error || !result?.public_id || !result.secure_url) {
          reject(new AppError('Confidential image upload failed.', 502));
          return;
        }

        resolve({ publicId: result.public_id, secureUrl: result.secure_url });
      },
    );

    stream.end(file.buffer);
  });
};

// ======================================================
// GET CURRENT APPLICATION FEE
// ======================================================

const getCurrentApplicationFee = async (): Promise<number> => {
  let pricing = await Pricing.findOne();

  if (!pricing) {
    pricing = await Pricing.create({});
  }

  return pricing.applicationFee;
};

// =======================
// CREATE APPLICATION
// =======================

export const createApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const uploadedPublicIds: string[] = [];
  let applicationSaved = false;

  try {
    // Fail before confidential uploads or database writes if the token signer
    // is not configured correctly.
    assertApplicationReceiptAuthorizationConfigured();

    const files = req.files as {
      passportPhoto?: Express.Multer.File[];
      signature?: Express.Multer.File[];
    };

    let photo = '';
    let signature = '';

    if (files?.passportPhoto?.[0]) {
      const uploadedPhoto = await uploadToCloudinary(
        files.passportPhoto[0],
        'membership/passports',
      );
      photo = uploadedPhoto.publicId;
      uploadedPublicIds.push(uploadedPhoto.publicId);
    }

    if (files?.signature?.[0]) {
      const uploadedSignature = await uploadToCloudinary(
        files.signature[0],
        'membership/signatures',
      );
      signature = uploadedSignature.publicId;
      uploadedPublicIds.push(uploadedSignature.publicId);
    }

    if (!photo) {
      res.status(400).json({
        success: false,
        message: 'Passport photograph is required.',
      });

      return;
    }

    if (!signature) {
      res.status(400).json({
        success: false,
        message: 'Signature is required.',
      });

      return;
    }

    // ==================================================
    // GET CURRENT CENTRAL APPLICATION FEE
    // ==================================================

    const currentApplicationFee = await getCurrentApplicationFee();

    // ==================================================
    // CREATE APPLICATION
    // ==================================================

    const application = await MembershipApplication.create({
      ...req.body,

      photo,
      signature,

      status: 'Payment Pending',

      applicationFeeStatus: 'Pending',

      applicationFeeAmount: currentApplicationFee,

      applicationFeeReference: '',

      applicationFeeDate: undefined,
    });

    applicationSaved = true;

    const receiptAuthorizationToken = createApplicationReceiptAuthorization(
      String(application._id),
    );

    res.setHeader('Cache-Control', 'no-store');

    res.status(201).json({
      success: true,
      message:
        'Application created. Payment is required to complete submission.',
      applicationId: application._id,
      receiptAuthorizationToken,
    });
  } catch (error: any) {
    if (!applicationSaved) {
      await Promise.allSettled(
        uploadedPublicIds.map((publicId) =>
          cloudinary.uploader.destroy(publicId, {
            resource_type: 'image',
            type: 'authenticated',
            invalidate: true,
          }),
        ),
      );
    }

    sendSafeControllerError(
      res,
      error,
      'membershipApplicationController.create_membership_application_error',
    );
  }
};

// ======================================================
// SUBMIT APPLICATION FEE BY BANK TRANSFER
// ======================================================

export const submitApplicationFeeBankTransfer = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { applicationId } = req.body;
    const receiptAuthorizationToken = req.get(
      'x-application-receipt-authorization',
    );

    // ==================================================
    // APPLICATION ID
    // ==================================================

    if (
      typeof applicationId !== 'string' ||
      !/^[a-f\d]{24}$/i.test(applicationId)
    ) {
      res.status(400).json({
        success: false,
        message: 'A valid application reference is required.',
      });

      return;
    }

    if (
      !verifyApplicationReceiptAuthorization(
        receiptAuthorizationToken,
        applicationId,
      )
    ) {
      res.status(403).json({
        success: false,
        message:
          'This receipt submission is no longer authorized. Restart the application to continue.',
      });

      return;
    }

    // ==================================================
    // RECEIPT FILE
    // ==================================================

    const files = req.files as {
      applicationFeeReceipt?: Express.Multer.File[];
    };

    const receiptFile = files?.applicationFeeReceipt?.[0];

    if (!receiptFile) {
      res.status(400).json({
        success: false,
        message: 'Please upload your bank transfer receipt.',
      });

      return;
    }

    // ==================================================
    // FIND APPLICATION
    // ==================================================

    const application = await MembershipApplication.findById(applicationId);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Membership application not found.',
      });

      return;
    }

    // ==================================================
    // PREVENT DUPLICATE PAYMENT
    // ==================================================

    if (application.applicationFeeStatus === 'Paid') {
      res.status(400).json({
        success: false,
        message: 'The application fee has already been paid.',
      });

      return;
    }

    if (
      application.applicationFeeBankTransferStatus === 'Pending' &&
      application.applicationFeeBankTransferReceipt
    ) {
      res.status(409).json({
        success: false,
        message:
          'A receipt is already awaiting review. Contact support if you need to replace it.',
      });

      return;
    }

    // ==================================================
    // GET CURRENT CENTRAL APPLICATION FEE
    // ==================================================

    const currentApplicationFee = await getCurrentApplicationFee();

    // ==================================================
    // UPLOAD RECEIPT
    // ==================================================

    const receipt = await uploadToCloudinary(
      receiptFile,
      'membership/application-fee-receipts',
    );

    // ==================================================
    // SAVE BANK TRANSFER PAYMENT
    // ==================================================

    application.applicationFeePaymentMethod = 'bank_transfer';

    application.applicationFeeBankTransferStatus = 'Pending';

    application.applicationFeeBankTransferReference = '';

    application.applicationFeeBankTransferDate = new Date();

    application.applicationFeeBankTransferReceipt = receipt.publicId;

    application.applicationFeeBankTransferReceiptPublicId = receipt.publicId;

    application.applicationFeeStatus = 'Pending';

    application.applicationFeeAmount = currentApplicationFee;

    application.status = 'Payment Pending';

    await application.save();

    // ==================================================
    // SUCCESS
    // ==================================================

    res.status(200).json({
      success: true,
      message:
        'Bank transfer receipt submitted successfully. Your payment is awaiting verification.',
      redirectUrl: '/bank-transfer-success',
    });
  } catch (error: any) {
    sendSafeControllerError(
      res,
      error,
      'membershipApplicationController.application_fee_transfer_submission_failed',
    );
  }
};

// ======================================================
// VERIFY APPLICATION FEE BY BANK TRANSFER
// ======================================================

export const verifyBankTransfer = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const application = await MembershipApplication.findById(req.params.id);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Membership application not found.',
      });

      return;
    }

    if (application.applicationFeePaymentMethod !== 'bank_transfer') {
      res.status(400).json({
        success: false,
        message: 'This application does not have a bank transfer payment.',
      });

      return;
    }

    if (application.applicationFeeStatus === 'Paid') {
      res.status(400).json({
        success: false,
        message: 'The application fee has already been verified.',
      });

      return;
    }

    if (application.applicationFeeBankTransferStatus !== 'Pending') {
      res.status(400).json({
        success: false,
        message: 'This bank transfer is not awaiting verification.',
      });

      return;
    }

    // ==================================================
    // PRESERVE THE ORIGINAL APPLICATION FEE AMOUNT
    // ==================================================

    if (
      application.applicationFeeAmount === undefined ||
      application.applicationFeeAmount === null
    ) {
      application.applicationFeeAmount = await getCurrentApplicationFee();
    }

    // ==================================================
    // VERIFY PAYMENT
    // ==================================================

    application.applicationFeeBankTransferStatus = 'Verified';

    application.applicationFeeStatus = 'Paid';

    application.applicationFeeDate = new Date();

    application.applicationFeeReference =
      application.applicationFeeBankTransferReference;

    application.status = 'Pending';

    await application.save();

    console.log('======================================');
    console.log('✅ BANK TRANSFER VERIFIED');
    console.log('======================================');

    res.status(200).json({
      success: true,
      message: 'Bank transfer verified successfully.',
      application,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.application_fee_transfer_verification_failed',
      error,
    );

    res.status(500).json({
      success: false,
      message: 'Unable to verify the bank transfer. Please try again later.',
    });
  }
};

// =======================
// GET ALL APPLICATIONS
// =======================

export const getApplications = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applications = await MembershipApplication.find().sort({
      createdAt: -1,
    });

    res.status(200).json({
      success: true,
      count: applications.length,
      applications,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.get_applications_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Failed to fetch applications.',
    });
  }
};

// =======================
// GET SINGLE APPLICATION
// =======================

export const getApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const application = await MembershipApplication.findById(req.params.id);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Application not found.',
      });

      return;
    }

    res.status(200).json({
      success: true,
      application,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.get_application_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Failed to fetch application.',
    });
  }
};

// =======================
// UPDATE APPLICATION
// =======================

export const updateApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const application = await MembershipApplication.findByIdAndUpdate(
      req.params.id,
      req.body,
      {
        returnDocument: 'after',
        runValidators: true,
      },
    );

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Application not found.',
      });

      return;
    }

    res.status(200).json({
      success: true,
      application,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.update_application_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Unable to update the application. Please try again later.',
    });
  }
};

// =======================
// APPROVE APPLICATION
// =======================

export const approveApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const application = await MembershipApplication.findById(req.params.id);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Application not found.',
      });

      return;
    }

    // ==========================================
    // APPLICATION FEE MUST BE PAID FIRST
    // ==========================================

    if (application.applicationFeeStatus !== 'Paid') {
      res.status(400).json({
        success: false,
        message:
          'This application cannot be approved because the application fee has not been paid.',
      });

      return;
    }

    // ==========================================
    // APPLICATION MUST BE PENDING
    // ==========================================

    if (application.status !== 'Pending') {
      res.status(400).json({
        success: false,
        message: 'Only applications with a Pending status can be approved.',
      });

      return;
    }

    // ==========================================
    // APPROVE APPLICATION
    // ==========================================

    application.status = 'Accepted';

    // Reset initiation payment information
    application.paymentStatus = 'Pending';
    application.paymentAmount = 0;
    application.paymentReference = '';
    application.paymentDate = undefined;

    // Package will be selected later
    application.initiationPackage = undefined;

    // Clear initiation details
    application.initiationDate = undefined;
    application.initiationTime = '';
    application.initiationVenue = '';
    application.initiationInstructions = '';

    await application.save();

    // ==========================================
    // SEND APPROVAL EMAIL
    // ==========================================

    let emailSent = true;

    try {
      await sendMembershipApprovalEmail({
        fullName: application.fullName,
        email: application.email,
        applicationId: application.id,
      });
    } catch (error) {
      emailSent = false;
      logSafeError(
        'membershipApplicationController.approval_email_delivery_failed',
        error,
      );
    }

    // ==========================================
    // SEND APPROVAL SMS
    // ==========================================

    try {
      await sendMembershipApprovalSMS({
        phone: application.phone,
        fullName: application.fullName,
        initiationDate: application.initiationDate,
        initiationTime: application.initiationTime,
        initiationVenue: application.initiationVenue,
        initiationFee: application.initiationFee,
      });
    } catch (err) {
      logSafeError("membershipApplicationController.sms_sending_failed", err);
    }

    res.status(200).json({
      success: true,
      message: emailSent
        ? 'Application approved successfully.'
        : 'Application approved, but the confirmation email could not be sent.',
      emailSent,
      application,
    });
  } catch (error: any) {
    logSafeError("membershipApplicationController.membership_application_approval_failed", error);

    res.status(500).json({
      success: false,
      message:
        'Unable to approve this application. Refresh the list and verify its status before retrying.',
    });
  }
};

// ======================================================
// RESEND APPROVAL EMAIL
// ======================================================

export const updateApprovedApplicationEmail = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applicationId = req.params.id;
    const requestKeys = Object.keys(req.body || {});

    if (!/^[a-f\d]{24}$/i.test(applicationId)) {
      res.status(400).json({
        success: false,
        message: 'A valid application ID is required.',
      });
      return;
    }

    if (
      requestKeys.length !== 2 ||
      !requestKeys.includes('email') ||
      !requestKeys.includes('expectedCurrentEmail') ||
      typeof req.body.email !== 'string' ||
      typeof req.body.expectedCurrentEmail !== 'string'
    ) {
      res.status(400).json({
        success: false,
        message: 'Only the new email address and current email are accepted.',
      });
      return;
    }

    const email = req.body.email.trim().toLowerCase();
    const expectedCurrentEmail = req.body.expectedCurrentEmail
      .trim()
      .toLowerCase();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (
      email.length > 254 ||
      expectedCurrentEmail.length > 254 ||
      !emailPattern.test(email) ||
      !emailPattern.test(expectedCurrentEmail)
    ) {
      res.status(400).json({
        success: false,
        message: 'Enter a valid email address.',
      });
      return;
    }

    const application = await MembershipApplication.findById(applicationId);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Application not found.',
      });
      return;
    }

    if (
      application.status !== 'Accepted' ||
      application.applicationFeeStatus !== 'Paid'
    ) {
      res.status(400).json({
        success: false,
        message:
          'Only approved applicants with a paid application fee can be updated here.',
      });
      return;
    }

    if (application.email.trim().toLowerCase() !== expectedCurrentEmail) {
      res.status(409).json({
        success: false,
        message:
          'The applicant email has changed. Refresh the approved applicants list and try again.',
      });
      return;
    }

    application.email = email;
    await application.save();

    res.status(200).json({
      success: true,
      message:
        'Applicant email updated. Review the address, then resend the approval email separately.',
      application: {
        _id: String(application._id),
        email: application.email,
      },
    });
  } catch (error) {
    logSafeError(
      'membershipApplicationController.approved_applicant_email_update_failed',
      error,
    );

    res.status(500).json({
      success: false,
      message:
        'Unable to update applicant email. Refresh and verify the current address before trying again.',
    });
  }
};

export const resendApprovalEmail = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const application = await MembershipApplication.findById(req.params.id);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Application not found.',
      });

      return;
    }

    // Only accepted applicants should receive
    // the membership approval email.
    if (application.status !== 'Accepted') {
      res.status(400).json({
        success: false,
        message: 'Approval email can only be resent to an accepted applicant.',
      });

      return;
    }

    // The application fee must already be paid.
    if (application.applicationFeeStatus !== 'Paid') {
      res.status(400).json({
        success: false,
        message:
          'The approval email cannot be resent because the application fee has not been paid.',
      });

      return;
    }

    await sendMembershipApprovalEmail({
      fullName: application.fullName,
      email: application.email,
      applicationId: application.id,
    });

    res.status(200).json({
      success: true,
      message: 'Approval email resent successfully.',
    });
  } catch (error: any) {
    logSafeError("membershipApplicationController.resend_approval_email_error", error);

    res.status(500).json({
      success: false,
      message: 'Unable to resend the approval email. Please try again later.',
    });
  }
};

// =======================
// REJECT APPLICATION
// =======================

export const rejectApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const application = await MembershipApplication.findById(req.params.id);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Application not found.',
      });

      return;
    }

    application.status = 'Rejected';

    await application.save();

    res.status(200).json({
      success: true,
      message: 'Application rejected successfully.',
      application,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.reject_application_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Unable to reject the application. Please try again later.',
    });
  }
};

// =======================
// GET PAYMENT-PENDING APPLICATIONS
// =======================

export const getPaymentPendingApplications = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applications = await MembershipApplication.find({
      status: 'Payment Pending',
    }).sort({
      createdAt: -1,
    });

    res.status(200).json({
      success: true,
      applications,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.get_payment_pending_applications_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Unable to fetch payment-pending applications. Please try again later.',
    });
  }
};

// =======================
// GET PENDING APPLICATIONS
// =======================

export const getPendingApplications = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applications = await MembershipApplication.find({
      status: 'Pending',
      applicationFeeStatus: 'Paid',
    }).sort({
      createdAt: -1,
    });

    res.status(200).json({
      success: true,
      applications,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.get_pending_applications_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Failed to fetch pending applications.',
    });
  }
};

// =======================
// GET APPROVED APPLICANTS
// =======================

export const getApprovedApplications = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applications = await MembershipApplication.find({
      status: 'Accepted',
      applicationFeeStatus: 'Paid',
    }).sort({
      initiationDate: 1,
    });

    const visibleApplications = applications.map((application) => {
      const hasBankTransferRecord = Boolean(
        application.bankTransferStatus &&
          (application.paymentMethod === 'bank_transfer' ||
            application.bankTransferReference ||
            application.bankTransferReceipt),
      );

      if (application.paymentStatus === 'Paid' || hasBankTransferRecord) {
        return application;
      }

      const normalizedApplication = application.toObject();
      normalizedApplication.initiationPackage = undefined;
      normalizedApplication.paymentAmount = undefined;
      normalizedApplication.paymentMethod = undefined;
      normalizedApplication.paymentReference = undefined;
      normalizedApplication.paymentDate = undefined;

      return normalizedApplication;
    });

    res.status(200).json({
      success: true,
      applications: visibleApplications,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.get_approved_applications_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Failed to fetch approved applications.',
    });
  }
};

// =======================
// GET REJECTED APPLICANTS
// =======================

export const getRejectedApplications = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const applications = await MembershipApplication.find({
      status: 'Rejected',
    }).sort({
      updatedAt: -1,
    });

    res.status(200).json({
      success: true,
      applications,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.get_rejected_applications_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Failed to fetch rejected applications.',
    });
  }
};

// =======================
// DELETE APPLICATION
// =======================

export const deleteApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const application = await MembershipApplication.findByIdAndDelete(
      req.params.id,
    );

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Application not found.',
      });

      return;
    }

    res.status(200).json({
      success: true,
      message: 'Application deleted successfully.',
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.delete_application_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Unable to delete the application. Please try again later.',
    });
  }
};

// =======================================================
// MARK MEMBER AS PAID
// =======================================================
// This is for the INITIATION payment stage.
// The application fee must already have been paid.

export const markAsPaid = catchAsync(
  async (req: Request, res: Response, next) => {
    const application = await MembershipApplication.findById(req.params.id);

    if (!application) {
      return next(new AppError('Application not found.', 404));
    }

    // Application fee must be paid first
    if (application.applicationFeeStatus !== 'Paid') {
      return next(
        new AppError(
          'The application fee must be paid before this member can be marked as Paid.',
          400,
        ),
      );
    }

    // Application must already be accepted
    if (application.status !== 'Accepted') {
      return next(
        new AppError(
          'Only an accepted application can be marked as Paid.',
          400,
        ),
      );
    }

    application.status = 'Paid';

    application.paymentStatus = 'Paid';

    application.paymentDate = new Date();

    await application.save();

    res.status(200).json({
      status: 'success',
      message: 'Member marked as Paid.',
      application,
    });
  },
);

// ======================================================
// GET PAID MEMBERS
// ======================================================

export const getPaidApplications = catchAsync(
  async (req: Request, res: Response) => {
    const applications = await MembershipApplication.find({
      status: 'Paid',
    }).sort({
      createdAt: -1,
    });

    res.status(200).json({
      status: 'success',
      results: applications.length,
      applications,
    });
  },
);

// ======================================================
// SCHEDULE & SEND INITIATION
// ======================================================

export const scheduleAndSendInitiation = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const application = await MembershipApplication.findById(req.params.id);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Application not found.',
      });

      return;
    }

    // ==================================================
    // INITIATION PAYMENT MUST BE PAID FIRST
    // ==================================================

    if (application.paymentStatus !== 'Paid') {
      res.status(400).json({
        success: false,
        message:
          'Initiation cannot be scheduled because the initiation payment has not been completed.',
      });

      return;
    }

    // ==================================================
    // APPLICATION MUST BE PAID
    // ==================================================

    if (application.status !== 'Paid') {
      res.status(400).json({
        success: false,
        message: 'This application is not ready for initiation scheduling.',
      });

      return;
    }

    // ==================================================
    // SAVE INITIATION DETAILS
    // ==================================================

    application.initiationDate = req.body.initiationDate;

    application.initiationTime = req.body.initiationTime;

    application.initiationVenue = req.body.initiationVenue;

    application.initiationInstructions = req.body.initiationInstructions;

    // ==================================================
    // SEND INITIATION EMAIL
    // ==================================================

    await sendInitiationEmail({
      fullName: application.fullName,
      email: application.email,
      initiationDate: application.initiationDate,
      initiationTime: application.initiationTime || '',
      initiationVenue: application.initiationVenue || '',
      initiationInstructions: application.initiationInstructions || '',
    });

    // ==================================================
    // MARK INITIATION AS SCHEDULED
    // ==================================================

    application.initiationStatus = 'Scheduled';

    await application.save();

    res.status(200).json({
      success: true,
      message: 'Initiation scheduled and email sent successfully.',
      application,
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.schedule_initiation_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Unable to schedule initiation. Please try again later.',
    });
  }
};

// ======================================================
// RESEND INITIATION EMAIL
// ======================================================

export const resendInitiationEmail = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const application = await MembershipApplication.findById(req.params.id);

    if (!application) {
      res.status(404).json({
        success: false,
        message: 'Application not found.',
      });

      return;
    }

    // Convert 24-hour time to 12-hour AM/PM
    const formattedTime = application.initiationTime
      ? new Date(`1970-01-01T${application.initiationTime}`).toLocaleTimeString(
          'en-US',
          {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          },
        )
      : '';

    await sendInitiationEmail({
      fullName: application.fullName,
      email: application.email,
      initiationDate: application.initiationDate,
      initiationTime: formattedTime,
      initiationVenue: application.initiationVenue || '',
      initiationInstructions: application.initiationInstructions || '',
    });

    res.status(200).json({
      success: true,
      message: 'Initiation email resent successfully.',
    });
  } catch (error: any) {
    logSafeError(
      'membershipApplicationController.resend_initiation_email_failed',
      error,
    );
    res.status(500).json({
      success: false,
      message: 'Unable to resend the initiation email. Please try again later.',
    });
  }
};
