import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  getMe,
  getUser,
  updateMe,
  deleteMe,
  getAllUsers,
  createUser,
  updateUser,
  deleteUser,
} from '../controllers/userController';

import {
  signup,
  login,
  adminLogin,
  logout,
  forgotPassword,
  adminForgotPassword,
  resetPassword,
  protect,
  updatePassword,
  restrictTo,
} from '../controllers/authControllers';

import {
  signupRequest,
  getSignupRequests,
  approveSignupRequest,
  rejectSignupRequest,
} from '../controllers/memberSignupController';

import { uploadPhoto, cloudUpload } from '../controllers/imageHandler';
import { secureAuthenticatedUserMediaResponse } from '../utils/privateCloudinaryMedia';

const router = express.Router();

// ======================================================
// LOGIN RATE LIMITER
// ======================================================

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,

  message: {
    status: 'fail',
    message: 'Too many login attempts. Please try again in 15 minutes.',
  },
});

// ======================================================
// ADMIN LOGIN RATE LIMITER
// ======================================================

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,

  message: {
    status: 'fail',
    message: 'Too many admin login attempts. Please try again in 15 minutes.',
  },
});

// ======================================================
// REGISTRATION RATE LIMITER
// ======================================================

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    status: 'fail',
    message: 'Too many registration requests. Please try again later.',
  },
});

// ======================================================
// PASSWORD RECOVERY RATE LIMITER
// ======================================================

const passwordRecoveryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    status: 'fail',
    message:
      'Too many password recovery requests. Please try again in one hour.',
  },
});

// ======================================================
// PASSWORD RESET RATE LIMITER
// ======================================================

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    status: 'fail',
    message: 'Too many password reset attempts. Please try again later.',
  },
});

// ======================================================
// PROFILE UPDATE RATE LIMITER
// ======================================================

const profileUpdateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    status: 'fail',
    message: 'Too many profile update requests. Please try again later.',
  },
});

// ======================================================
// PUBLIC AUTHENTICATION ROUTES
// ======================================================

// Normal user signup
router.post(
  '/signup',
  signupLimiter,
  uploadPhoto(),
  cloudUpload('users', { deliveryType: 'authenticated' }),
  signup,
);

// Pending signup request
router.post('/signup-request', signupLimiter, signupRequest);

// Normal login
router.post('/login', loginLimiter, login);

// Admin login
router.post('/admin-login', adminLoginLimiter, adminLogin);

// Admin forgot password
router.post(
  '/admin-forgot-password',
  passwordRecoveryLimiter,
  adminForgotPassword,
);

// Logout
// Existing GET route retained for frontend compatibility.
router.get('/logout', logout);

router.post('/logout', logout);

// Forgot password
router.post('/forgotPassword', passwordRecoveryLimiter, forgotPassword);

// Reset password
router.patch('/resetPassword/:token', passwordResetLimiter, resetPassword);

// ======================================================
// AUTHENTICATION REQUIRED BELOW THIS POINT
// ======================================================

router.use(protect);
router.use(secureAuthenticatedUserMediaResponse);

// ======================================================
// PROTECTED USER ROUTES
// ======================================================

// Retrieve current user
router.get('/me', getMe, getUser);

// Update password
router.patch('/updateMyPassword', passwordResetLimiter, updatePassword);

// Update profile
router.patch(
  '/updateMe',
  profileUpdateLimiter,
  uploadPhoto(),
  cloudUpload('users', { deliveryType: 'authenticated' }),
  updateMe,
);

// Deactivate own account
router.delete('/deleteMe', deleteMe);

// ======================================================
// ADMINISTRATOR ACCESS ONLY
// ======================================================

router.use(restrictTo('admin'));

// ======================================================
// PENDING SIGNUP REQUESTS
// ======================================================

router.get('/signup-requests', getSignupRequests);

router.patch('/signup-requests/:id/approve', approveSignupRequest);

router.patch('/signup-requests/:id/reject', rejectSignupRequest);

// ======================================================
// ADMIN USER MANAGEMENT
// ======================================================

router.route('/').get(getAllUsers).post(createUser);

router.route('/:id').get(getUser).patch(updateUser).delete(deleteUser);

// ======================================================
// EXPORT
// ======================================================

export default router;
