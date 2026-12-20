import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  registerMember,
  loginMember,
  logoutOgboniMember,
  getOgboniMemberSession,
  getOgboniLearningContent,
  getAllMembers,
  getMemberDirectory,
  getRejectedMembers,
  approveMember,
  rejectMember,
  deleteMember,
  forgotPassword,
  resetPassword,
  updateMemberProfile,
} from '../controllers/ogboniController';

import { uploadPhoto, cloudUpload } from '../controllers/imageHandler';

import {
  protectOgboniMember,
  restrictToOwnProfile,
} from '../middleware/ogboniAuth';

import { protect, restrictTo } from '../controllers/authControllers';
import {
  secureAdminMediaResponse,
  secureApprovedMemberMediaResponse,
} from '../utils/privateCloudinaryMedia';

const router = express.Router();

// ================= RATE LIMITERS =================

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many registration attempts. Please try again later.',
  },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again in 15 minutes.',
  },
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many password recovery requests. Please try again later.',
  },
});

const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many password reset attempts. Please try again later.',
  },
});

const profileUpdateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many profile update requests. Please try again later.',
  },
});

// ================= PUBLIC ROUTES =================

router.post(
  '/signup',
  signupLimiter,
  uploadPhoto(),
  cloudUpload('ogboni-members', { deliveryType: 'authenticated' }),
  registerMember,
);

router.post('/login', loginLimiter, loginMember);

router.post('/logout', logoutOgboniMember);

router.post('/forgot-password', forgotPasswordLimiter, forgotPassword);

router.patch('/reset-password/:token', resetPasswordLimiter, resetPassword);

// ================= APPROVED MEMBER ROUTES =================

router.get(
  '/session',
  protectOgboniMember,
  secureApprovedMemberMediaResponse,
  getOgboniMemberSession,
);

router.get('/learning', protectOgboniMember, getOgboniLearningContent);

router.get(
  '/directory',
  protectOgboniMember,
  secureApprovedMemberMediaResponse,
  getMemberDirectory,
);

router.patch(
  '/update-profile/:id',
  profileUpdateLimiter,
  protectOgboniMember,
  restrictToOwnProfile,
  secureApprovedMemberMediaResponse,
  uploadPhoto(),
  cloudUpload('ogboni-members', { deliveryType: 'authenticated' }),
  updateMemberProfile,
);

// ================= ADMINISTRATIVE ROUTES =================

router.use(protect);
router.use(restrictTo('admin'));
router.use(secureAdminMediaResponse);

router.get('/members', getAllMembers);

router.get('/rejected', getRejectedMembers);

router.patch('/approve/:id', approveMember);

router.delete('/reject/:id', rejectMember);

router.delete('/members/:id', deleteMember);

export default router;
