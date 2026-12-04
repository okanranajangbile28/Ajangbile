import express from 'express';
import rateLimit from 'express-rate-limit';

import { getPricing, updatePricing } from '../controllers/pricingController';

import { protect, restrictTo } from '../controllers/authControllers';

const router = express.Router();

// ======================================================
// PRICING UPDATE RATE LIMIT
// ======================================================

const pricingUpdateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  max: 20,

  standardHeaders: true,

  legacyHeaders: false,

  message: {
    success: false,
    message: 'Too many pricing update requests. Please try again later.',
  },
});

// ======================================================
// PUBLIC PRICING
// ======================================================

router.get('/', getPricing);

// ======================================================
// PROTECTED ADMINISTRATOR PRICING
// ======================================================

router.put(
  '/',
  protect,
  restrictTo('admin', 'developer'),
  pricingUpdateLimiter,
  updatePricing,
);

export default router;
