import { logSafeError, logSafeEvent } from '../utils/safeLog';
import { Request, Response } from 'express';
import Consultation from '../models/consultationModel';

// ======================================================
// GET ALL CONSULTATIONS
// ======================================================

export const getAllConsultations = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const consultations = await Consultation.find({
      $or: [
        // Keep every bank-transfer state visible for manual review/history.
        { paymentMethod: 'bank_transfer' },
        // Stripe checkout rows are payment records only after confirmation.
        { paymentMethod: 'stripe', paymentStatus: 'paid' },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: consultations.length,
      consultations,
    });
  } catch (error: unknown) {
    logSafeError("adminConsultationController.error_fetching_consultation_records", error);

    res.status(500).json({
      success: false,
      message: 'Unable to fetch consultation records. Please try again later.',
    });
  }
};

// ======================================================
// GET SINGLE CONSULTATION
// ======================================================

export const getConsultation = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    const consultation = await Consultation.findById(id).lean();

    if (!consultation) {
      res.status(404).json({
        success: false,
        message: 'Consultation record not found.',
      });

      return;
    }

    res.status(200).json({
      success: true,
      consultation,
    });
  } catch (error: unknown) {
    logSafeError("adminConsultationController.error_fetching_consultation", error);

    res.status(500).json({
      success: false,
      message: 'Unable to fetch consultation. Please try again later.',
    });
  }
};

// ======================================================
// MARK BANK TRANSFER AS PAID
// ======================================================

export const markConsultationAsPaid = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    const consultation = await Consultation.findById(id);

    if (!consultation) {
      res.status(404).json({
        success: false,
        message: 'Consultation record not found.',
      });

      return;
    }

    // ==================================================
    // ONLY BANK TRANSFERS REQUIRE MANUAL CONFIRMATION
    // ==================================================

    if (consultation.paymentMethod !== 'bank_transfer') {
      res.status(400).json({
        success: false,
        message:
          'Only bank transfer consultations require manual payment confirmation.',
      });

      return;
    }

    // ==================================================
    // ALREADY PAID
    // ==================================================

    if (
      consultation.paymentStatus === 'paid' ||
      consultation.bankTransferStatus === 'verified'
    ) {
      res.status(400).json({
        success: false,
        message: 'This consultation has already been marked as paid.',
      });

      return;
    }

    // ==================================================
    // ALREADY REJECTED
    // ==================================================

    if (consultation.bankTransferStatus === 'rejected') {
      res.status(400).json({
        success: false,
        message:
          'This bank transfer has already been rejected and cannot be verified.',
      });

      return;
    }

    // ==================================================
    // CONFIRM PAYMENT
    // ==================================================

    consultation.paymentStatus = 'paid';
    consultation.bankTransferStatus = 'verified';

    // Record the verification/transfer confirmation date
    // only if one does not already exist.
    consultation.bankTransferDate = consultation.bankTransferDate || new Date();

    await consultation.save();

    // ==================================================
    // ADMIN LOG
    // ==================================================

    logSafeEvent('adminConsultationController.consultation_bank_transfer_confirmed');

    res.status(200).json({
      success: true,
      message: 'Consultation payment marked as paid.',
      consultation,
    });
  } catch (error: unknown) {
    logSafeError("adminConsultationController.error_confirming_consultation_payment", error);

    res.status(500).json({
      success: false,
      message: 'Unable to confirm consultation payment. Please try again later.',
    });
  }
};

// ======================================================
// REJECT BANK TRANSFER
// ======================================================

export const rejectConsultationPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    const consultation = await Consultation.findById(id);

    if (!consultation) {
      res.status(404).json({
        success: false,
        message: 'Consultation record not found.',
      });

      return;
    }

    // ==================================================
    // ONLY BANK TRANSFERS CAN BE REJECTED MANUALLY
    // ==================================================

    if (consultation.paymentMethod !== 'bank_transfer') {
      res.status(400).json({
        success: false,
        message: 'Only bank transfer consultations can be manually rejected.',
      });

      return;
    }

    // ==================================================
    // ALREADY PAID
    // ==================================================

    if (
      consultation.paymentStatus === 'paid' ||
      consultation.bankTransferStatus === 'verified'
    ) {
      res.status(400).json({
        success: false,
        message: 'This consultation has already been marked as paid.',
      });

      return;
    }

    // ==================================================
    // ALREADY REJECTED
    // ==================================================

    if (consultation.bankTransferStatus === 'rejected') {
      res.status(400).json({
        success: false,
        message: 'This bank transfer has already been rejected.',
      });

      return;
    }

    // ==================================================
    // REJECT PAYMENT
    // ==================================================

    consultation.paymentStatus = 'failed';
    consultation.bankTransferStatus = 'rejected';

    await consultation.save();

    // ==================================================
    // ADMIN LOG
    // ==================================================

    logSafeEvent('adminConsultationController.consultation_bank_transfer_rejected');

    res.status(200).json({
      success: true,
      message: 'Consultation payment rejected.',
      consultation,
    });
  } catch (error: unknown) {
    logSafeError("adminConsultationController.error_rejecting_consultation_payment", error);

    res.status(500).json({
      success: false,
      message: 'Unable to reject consultation payment. Please try again later.',
    });
  }
};
