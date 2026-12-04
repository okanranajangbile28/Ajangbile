import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  createOgboniBlog,
  getOgboniBlogs,
  getOgboniBlog,
  getOgboniBlogById,
  updateOgboniBlog,
  deleteOgboniBlog,
  featuredOgboniBlogs,
  searchOgboniBlogs,
  getAdminOgboniBlogs,
} from '../controllers/ogboniBlogController';

import { uploadPhoto, cloudUpload } from '../controllers/imageHandler';

import { protect, restrictTo } from '../controllers/authControllers';

const router = express.Router();

// =====================================================
// ADMIN WRITE RATE LIMIT
// =====================================================

const adminWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message: 'Too many requests. Please try again later.',
  },
});

// =====================================================
// PUBLIC ROUTES
// =====================================================

router.get('/', getOgboniBlogs);

router.get('/featured', featuredOgboniBlogs);

router.get('/search', searchOgboniBlogs);

// =====================================================
// PROTECTED ADMIN ROUTES
// =====================================================

// Retrieve all published and unpublished articles
router.get(
  '/admin',
  protect,
  restrictTo('admin', 'developer'),
  getAdminOgboniBlogs,
);

// Retrieve individual article by MongoDB ID
router.get(
  '/admin/:id',
  protect,
  restrictTo('admin', 'developer'),
  getOgboniBlogById,
);

// Create article
router.post(
  '/',
  protect,
  restrictTo('admin', 'developer'),
  adminWriteLimiter,
  uploadPhoto(),
  cloudUpload('ogboni-blog'),
  createOgboniBlog,
);

// Update article
router.patch(
  '/:id',
  protect,
  restrictTo('admin', 'developer'),
  adminWriteLimiter,
  uploadPhoto(),
  cloudUpload('ogboni-blog'),
  updateOgboniBlog,
);

// Delete article
router.delete(
  '/:id',
  protect,
  restrictTo('admin', 'developer'),
  adminWriteLimiter,
  deleteOgboniBlog,
);

// =====================================================
// PUBLIC ARTICLE DETAILS
// MUST REMAIN AFTER THE ADMIN ROUTES
// =====================================================

router.get('/:slug', getOgboniBlog);

export default router;
