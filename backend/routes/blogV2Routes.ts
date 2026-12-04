import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  createBlog,
  getBlogs,
  getBlog,
  getBlogById,
  getAllBlogsAdmin,
  updateBlog,
  deleteBlog,
  featuredBlogs,
  searchBlogs,
} from '../controllers/blogV2Controller';

import { protect, restrictTo } from '../controllers/authControllers';

import { uploadPhoto, cloudUpload } from '../controllers/imageHandler';

const router = express.Router();

const blogWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message: 'Too many blog modification requests. Please try again later.',
  },
});

// ================= PUBLIC ROUTES =================

router.get('/', getBlogs);

router.get('/featured', featuredBlogs);

router.get('/search', searchBlogs);

// ================= ADMIN ROUTES =================

router.get(
  '/admin',
  protect,
  restrictTo('admin', 'developer'),
  getAllBlogsAdmin,
);

router.get(
  '/admin/:id',
  protect,
  restrictTo('admin', 'developer'),
  getBlogById,
);

router.post(
  '/',
  protect,
  restrictTo('admin', 'developer'),
  blogWriteLimiter,
  uploadPhoto(),
  cloudUpload('blog'),
  createBlog,
);

router.patch(
  '/:id',
  protect,
  restrictTo('admin', 'developer'),
  blogWriteLimiter,
  uploadPhoto(),
  cloudUpload('blog'),
  updateBlog,
);

router.delete(
  '/:id',
  protect,
  restrictTo('admin', 'developer'),
  blogWriteLimiter,
  deleteBlog,
);

// ================= PUBLIC BLOG DETAILS =================

router.get('/:slug', getBlog);

export default router;
