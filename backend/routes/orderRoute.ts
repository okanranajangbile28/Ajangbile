import express from 'express';
import rateLimit from 'express-rate-limit';

import {
  getAllOrders,
  getOrder,
  deleteOrder,
  updateOrder,
  orderPerTime,
  percentageChangeOrder,
  aggregateOrders,
  bestSellers,
  createBankTransferOrder,
  submitBankTransferReceipt,
  verifyBankTransferOrder,
} from '../controllers/orderController';

import { protect, restrictTo } from '../controllers/authControllers';

import {
  payStackWebHook,
  updatePayStackOrder,
  verifyOrder,
  getCheckoutSession as paystackCheckoutSession,
} from '../controllers/paystackCheckout';

import { captureOrder, createOrder } from '../controllers/paypalCheckout';

import { uploadPhoto, cloudUpload } from '../controllers/imageHandler';

import {
  getCheckoutSession,
  listShipping,
  shippingRate,
  webhookCheckout,
} from '../controllers/stripeCheckout';

const router = express.Router();

// ======================================================
// PAYMENT RATE LIMITING
// ======================================================

const checkoutLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    status: 'fail',
    message: 'Too many payment requests. Please try again later.',
  },
});

const receiptUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    status: 'fail',
    message: 'Too many receipt uploads. Please try again later.',
  },
});

// ======================================================
// PUBLIC PAYMENT WEBHOOKS
//
// Payment providers must be able to reach these routes
// without normal user authentication.
// ======================================================

router.post('/stripe/webhook', webhookCheckout);

router.post('/paystack/webhook', payStackWebHook);

// ======================================================
// PAYPAL CHECKOUT
// ======================================================

router.post('/paypal', checkoutLimiter, createOrder);

router.post('/paypal/:orderID/pay', checkoutLimiter, captureOrder);

// ======================================================
// STRIPE CHECKOUT
// ======================================================

router.post('/stripe-checkout', checkoutLimiter, getCheckoutSession);

// ======================================================
// PAYSTACK CHECKOUT
//
// Controller remains temporarily disabled until
// secure payment processing is completed.
// ======================================================

router.post(
  '/paystack/checkout-session',
  checkoutLimiter,
  paystackCheckoutSession,
);

router.get('/paystack/verify/:reference', checkoutLimiter, verifyOrder);

// ======================================================
// BANK TRANSFER RECEIPT UPLOAD
// ======================================================

router.post(
  '/bank-transfer/receipt',
  receiptUploadLimiter,
  uploadPhoto(),
  cloudUpload('bank-transfer-receipts'),

  (req, res) => {
    const receiptUrl = req.body.images?.[0];

    if (!receiptUrl) {
      res.status(400).json({
        status: 'fail',
        message: 'Payment receipt upload failed.',
      });

      return;
    }

    res.status(200).json({
      status: 'success',
      success: true,
      message: 'Payment receipt uploaded successfully.',
      receiptUrl,
      url: receiptUrl,

      data: {
        receiptUrl,
        url: receiptUrl,
      },
    });
  },
);

// ======================================================
// PUBLIC BANK TRANSFER ORDER CREATION
// ======================================================

router.post('/bank-transfer', checkoutLimiter, createBankTransferOrder);

// ======================================================
// STRIPE SHIPPING
// ======================================================

router.get('/stripe/shipping', listShipping);

// ======================================================
// AUTHENTICATION REQUIRED BELOW THIS POINT
// ======================================================

router.use(protect);

// ======================================================
// USER ORDER HISTORY
//
// Temporarily disabled until order ownership is
// implemented in the Order model.
// ======================================================

router.get('/myOrders', (_req, res) => {
  res.status(503).json({
    status: 'fail',
    message: 'Customer order history is temporarily unavailable.',
  });
});

// ======================================================
// ADMIN AND DEVELOPER ACCESS ONLY
// ======================================================

router.use(restrictTo('admin', 'developer'));

// ======================================================
// BANK TRANSFER VERIFICATION
// ======================================================

router.patch('/bank-transfer/:orderId/verify', verifyBankTransferOrder);

// ======================================================
// BANK TRANSFER RECEIPT UPDATE
//
// Restricted until secure customer ownership
// verification is implemented.
// ======================================================

router.patch('/bank-transfer/:orderReference', submitBankTransferReceipt);

// ======================================================
// PAYSTACK ADMIN ORDER UPDATE
// ======================================================

router.patch('/paystack/:id', updatePayStackOrder);

// ======================================================
// STRIPE SHIPPING MANAGEMENT
// ======================================================

router.post('/stripe/shipping', shippingRate);

// ======================================================
// ADMIN ORDER LIST
// ======================================================

router.get('/', getAllOrders);

// ======================================================
// ADMIN SALES STATISTICS
// ======================================================

router.get('/totalOrder', orderPerTime);

router.get('/aggregateOrder', aggregateOrders);

router.get('/bestSellers', bestSellers);

router.get('/pctChange', percentageChangeOrder);

// ======================================================
// ADMIN SINGLE ORDER MANAGEMENT
// ======================================================

router.route('/:id').get(getOrder).delete(deleteOrder).patch(updateOrder);

// ======================================================
// EXPORT
// ======================================================

export default router;
