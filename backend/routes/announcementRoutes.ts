import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  createAnnouncement,
  getAnnouncements,
  updateAnnouncement,
  deleteAnnouncement,
} from '../controllers/announcementController';

import {
  uploadAnnouncementImage,
  cloudUpload,
  processMultipleImages,
} from '../controllers/imageHandler';

import { protect, restrictTo } from '../controllers/authControllers';

const router = express.Router();

const announcementMutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message: 'Too many announcement changes. Please try again later.',
  },
});

// =========================
// GET ALL
// =========================

router.get('/', getAnnouncements);

// All announcement writes are restricted to signed-in administrators.
router.use(protect);
router.use(restrictTo('admin', 'developer'));

// =========================
// CREATE
// =========================

router.post(
  '/',
  announcementMutationLimiter,
  uploadAnnouncementImage(),
  cloudUpload('announcements'),
  processMultipleImages,
  createAnnouncement,
);

// =========================
// UPDATE
// =========================

router.patch(
  '/:id',
  announcementMutationLimiter,
  uploadAnnouncementImage(),
  cloudUpload('announcements'),
  processMultipleImages,
  updateAnnouncement,
);

// =========================
// DELETE
// =========================

router.delete('/:id', announcementMutationLimiter, deleteAnnouncement);

export default router;
