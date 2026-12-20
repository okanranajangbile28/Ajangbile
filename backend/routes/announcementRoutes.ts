import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  createAnnouncement,
  getAnnouncements,
  getAdminAnnouncements,
  getMemberEvents,
  updateAnnouncement,
  deleteAnnouncement,
} from '../controllers/announcementController';

import {
  uploadAnnouncementImage,
  cloudUpload,
  processMultipleImages,
} from '../controllers/imageHandler';

import { protect, restrictTo } from '../controllers/authControllers';
import { protectOgboniMember } from '../middleware/ogboniAuth';
import {
  secureAdminMediaResponse,
  secureApprovedMemberMediaResponse,
} from '../utils/privateCloudinaryMedia';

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

router.get(
  '/member-events',
  protectOgboniMember,
  secureApprovedMemberMediaResponse,
  getMemberEvents,
);

router.get(
  '/',
  protectOgboniMember,
  secureApprovedMemberMediaResponse,
  getAnnouncements,
);

// All announcement writes are restricted to signed-in administrators.
router.use(protect);
router.use(restrictTo('admin', 'developer'));
router.use(secureAdminMediaResponse);

router.get('/admin', getAdminAnnouncements);

// =========================
// CREATE
// =========================

router.post(
  '/',
  announcementMutationLimiter,
  uploadAnnouncementImage(),
  cloudUpload('announcements', { deliveryType: 'authenticated' }),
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
  cloudUpload('announcements', { deliveryType: 'authenticated' }),
  processMultipleImages,
  updateAnnouncement,
);

// =========================
// DELETE
// =========================

router.delete('/:id', announcementMutationLimiter, deleteAnnouncement);

export default router;
