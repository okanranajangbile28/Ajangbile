import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  createApplication,
  getApplications,
  getApplication,
  updateApplication,
  deleteApplication,
  approveApplication,
  rejectApplication,
  getPendingApplications,
  getApprovedApplications,
  getRejectedApplications,
  getPaidApplications,
  markAsPaid,
  scheduleAndSendInitiation,
  resendInitiationEmail,
  resendApprovalEmail,
  updateApprovedApplicationEmail,
  submitApplicationFeeBankTransfer,
  verifyBankTransfer,
} from '../controllers/membershipApplicationController';

import { multiplePhotos } from '../controllers/imageHandler';

import { protect, restrictTo } from '../controllers/authControllers';
import { secureAdminMediaResponse } from '../utils/privateCloudinaryMedia';
import { requireApplicationReceiptAuthorization } from '../utils/applicationReceiptAuthorization';

const router = express.Router();

const applicationSubmissionLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message: 'Too many application submissions. Please try again later.',
  },
});

const receiptSubmissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message: 'Too many payment receipt submissions. Please try again later.',
  },
});

// ==========================================
// PUBLIC
// ==========================================

// Submit Membership Application
router.post(
  '/',
  applicationSubmissionLimiter,
  multiplePhotos([
    {
      name: 'passportPhoto',
      maxCount: 1,
    },
    {
      name: 'signature',
      maxCount: 1,
    },
  ]),
  createApplication,
);

// Submit Application Fee by Bank Transfer
router.post(
  '/application-fee/bank-transfer',
  receiptSubmissionLimiter,
  requireApplicationReceiptAuthorization,
  multiplePhotos([
    {
      name: 'applicationFeeReceipt',
      maxCount: 1,
    },
  ]),
  submitApplicationFeeBankTransfer,
);

// ==========================================
// ADMIN / DEVELOPER ONLY
// ==========================================

// Everything below this point requires:
// 1. Authentication
// 2. Admin or Developer role

router.use(protect, restrictTo('admin', 'developer'));
router.use(secureAdminMediaResponse);

// ==========================================
// ADMIN
// ==========================================

// All Applications
router.get('/', getApplications);

// Pending Applications
router.get('/pending', getPendingApplications);

// Approved Applicants
router.get('/approved', getApprovedApplications);

// Paid Applicants
router.get('/paid', getPaidApplications);

// Rejected Applicants
router.get('/rejected', getRejectedApplications);

// Verify Application Fee Bank Transfer
router.patch('/verify-application-fee-transfer/:id', verifyBankTransfer);

// Single Application
router.get('/:id', getApplication);

// Approve Application
router.patch('/approve/:id', approveApplication);

// Resend Approval Email
router.post('/resend-approval-email/:id', resendApprovalEmail);

// Update only the contact email for an approved applicant
router.patch('/update-email/:id', updateApprovedApplicationEmail);

// Mark Applicant as Paid
router.patch('/mark-paid/:id', markAsPaid);

// Reject Application
router.patch('/reject/:id', rejectApplication);

// Edit Application
router.patch('/:id', updateApplication);

// Delete Application
router.delete('/:id', deleteApplication);

// Schedule initiation and send email
router.post('/schedule-initiation/:id', scheduleAndSendInitiation);

// Resend initiation email
router.post('/resend-initiation-email/:id', resendInitiationEmail);

export default router;
