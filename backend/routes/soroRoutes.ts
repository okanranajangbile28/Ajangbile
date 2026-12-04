import express from 'express';
import rateLimit from 'express-rate-limit';

import { protect, restrictTo } from '../controllers/authControllers';

import { syncSoroRss } from '../services/soroRssService';

const router = express.Router();

// ================= AUTHENTICATION =================

router.use(protect);
router.use(restrictTo('admin', 'developer'));

// ================= RATE LIMITING =================

const soroSyncLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many synchronization requests. Please try again later.',
  },
});

// ================= MANUAL RSS SYNCHRONIZATION =================

router.post('/sync', soroSyncLimiter, async (_req, res) => {
  res.set('Cache-Control', 'no-store');

  try {
    const result = await syncSoroRss();

    if (result.busy) {
      res.status(409).json({
        success: false,
        message: 'Soro synchronization is already running.',
        ...result,
      });
      return;
    }

    res.status(200).json({
      success: result.failed === 0,
      message:
        result.failed === 0
          ? 'Soro RSS sync completed.'
          : 'Soro RSS sync completed with some failed articles.',
      ...result,
    });
  } catch {
    console.error('[Soro] Manual synchronization failed.');

    res.status(500).json({
      success: false,
      message: 'Unable to synchronize the Soro RSS feed.',
    });
  }
});

export default router;
