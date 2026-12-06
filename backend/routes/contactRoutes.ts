import express from 'express';
import rateLimit from 'express-rate-limit';
import * as contactController from '../controllers/contactController';

const router = express.Router();

const contactMessageLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'fail',
    message: 'Too many contact messages. Please try again later.',
  },
});

router.post('/', contactMessageLimiter, contactController.sendContactMessage);

export default router;
