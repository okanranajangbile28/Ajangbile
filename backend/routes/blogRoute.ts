import express from 'express';
import rateLimit from 'express-rate-limit';

import { cloudUpload, multipleSinglePhotos } from '../controllers/imageHandler';

import {
  createBlog,
  deleteBlog,
  getAllBlogs,
  getBlog,
  updateBlog,
} from '../controllers/blogControllers';

import { protect, restrictTo } from '../controllers/authControllers';

const router = express.Router();

const blogMutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message: 'Too many blog modification requests. Please try again later.',
  },
});

// Public read-only routes
router.get('/', getAllBlogs);
router.get('/:id', getBlog);

// Protected administrator and developer routes
router.use(protect);
router.use(restrictTo('admin', 'developer'));

router.post(
  '/',
  blogMutationLimiter,
  multipleSinglePhotos({ name: 'images', maxCount: 1 }),
  cloudUpload('OA/Blog'),
  createBlog,
);

router.patch(
  '/:id',
  blogMutationLimiter,
  multipleSinglePhotos({ name: 'images', maxCount: 1 }),
  cloudUpload('OA/Blog'),
  updateBlog,
);

router.delete('/:id', blogMutationLimiter, deleteBlog);

export default router;
