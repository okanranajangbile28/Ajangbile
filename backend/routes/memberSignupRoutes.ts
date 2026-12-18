import express from 'express';
import rateLimit from 'express-rate-limit';

import { signupRequest } from '../controllers/memberSignupController';

import { uploadPhoto, cloudUpload } from '../controllers/imageHandler';

const router = express.Router();

// ======================================================
// MEMBERSHIP SIGNUP RATE LIMITER
// ======================================================

const memberSignupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message:
      'Too many membership application attempts. Please try again later.',
  },
});

// ======================================================
// EXISTING MEMBER REQUESTS AN ONLINE LOGIN ACCOUNT
// ======================================================

router.post(
  '/signup',
  memberSignupLimiter,
  uploadPhoto(),
  cloudUpload('member-signups', { deliveryType: 'authenticated' }),
  signupRequest,
);

export default router;
