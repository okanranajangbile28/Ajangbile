import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  uploadProduct,
  getAllProducts,
  getProduct,
  updateProduct,
  deleteProduct,
} from '../controllers/productsController';

import {
  multipleSinglePhotos,
  cloudUpload,
  processMultipleImages,
} from '../controllers/imageHandler';

import { protect, restrictTo } from '../controllers/authControllers';

const router = express.Router();

/* ==========================================================
   PRODUCT MANAGEMENT RATE LIMIT
========================================================== */

const productManagementLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message: 'Too many product management requests. Please try again later.',
  },
});

/* ==========================================================
   PUBLIC ROUTES
========================================================== */

router.get('/', getAllProducts);
router.get('/:id', getProduct);

/* ==========================================================
   PROTECTED ADMIN ROUTES
========================================================== */

router.use(protect);
router.use(restrictTo('admin', 'developer'));

/* ==========================================================
   CREATE PRODUCT
========================================================== */

router.post(
  '/',
  productManagementLimiter,
  multipleSinglePhotos({
    name: 'images',
    maxCount: 4,
  }),
  cloudUpload('products'),
  processMultipleImages,
  uploadProduct,
);

/* ==========================================================
   UPDATE PRODUCT
========================================================== */

router.put(
  '/:id',
  productManagementLimiter,
  multipleSinglePhotos({
    name: 'images',
    maxCount: 4,
  }),
  cloudUpload('products'),
  processMultipleImages,
  updateProduct,
);

/* ==========================================================
   DELETE PRODUCT
========================================================== */

router.delete('/:id', productManagementLimiter, deleteProduct);

export default router;
