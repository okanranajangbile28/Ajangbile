import { Request, Response } from 'express';

import Pricing, { IPricing, isValidPrice } from '../models/pricingModel';

// ======================================================
// ALLOWED PRICING FIELDS
// ======================================================

const PRICING_FIELDS = [
  'applicationFee',
  'basicInitiation',
  'standardInitiation',
  'premiumInitiation',
  'opeleConsultation',
  'ikinConsultation',
  'oneHourConsultation',
] as const;

type PricingField = (typeof PRICING_FIELDS)[number];

type PricingValues = Record<PricingField, number>;

// ======================================================
// SAFE PRICING RESPONSE
// ======================================================

const serializePricing = (pricing: IPricing) => ({
  applicationFee: pricing.applicationFee,

  basicInitiation: pricing.basicInitiation,

  standardInitiation: pricing.standardInitiation,

  premiumInitiation: pricing.premiumInitiation,

  opeleConsultation: pricing.opeleConsultation,

  ikinConsultation: pricing.ikinConsultation,

  oneHourConsultation: pricing.oneHourConsultation,

  currency: pricing.currency,

  updatedAt: pricing.updatedAt,
});

// ======================================================
// VALIDATE EXISTING DATABASE PRICING
// ======================================================

const validateStoredPricing = (pricing: IPricing): boolean => {
  return (
    pricing.currency === 'USD' &&
    PRICING_FIELDS.every((field) => isValidPrice(pricing[field]))
  );
};

// ======================================================
// GET ALL PRICING
// ======================================================

export const getPricing = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  res.setHeader('Cache-Control', 'no-store');

  try {
    const records = await Pricing.find().limit(2).maxTimeMS(5000);

    if (records.length !== 1) {
      console.error('[Pricing] Missing or duplicate pricing records.');

      res.status(503).json({
        success: false,

        message: 'Pricing is temporarily unavailable.',
      });

      return;
    }

    const pricing = records[0];

    if (!validateStoredPricing(pricing)) {
      console.error('[Pricing] Invalid stored pricing.');

      res.status(503).json({
        success: false,

        message: 'Pricing is temporarily unavailable.',
      });

      return;
    }

    res.status(200).json({
      success: true,

      pricing: serializePricing(pricing),
    });
  } catch {
    console.error('[Pricing] Unable to retrieve pricing.');

    res.status(500).json({
      success: false,

      message: 'Unable to retrieve pricing.',
    });
  }
};

// ======================================================
// UPDATE ALL PRICING
// ======================================================

export const updatePricing = async (
  req: Request,
  res: Response,
): Promise<void> => {
  res.setHeader('Cache-Control', 'no-store');

  try {
    const body = req.body;

    // ==================================================
    // VALIDATE REQUEST BODY
    // ==================================================

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({
        success: false,

        message: 'Invalid pricing request.',
      });

      return;
    }

    // ==================================================
    // REJECT UNEXPECTED FIELDS
    // ==================================================

    const allowedFields = new Set<string>(PRICING_FIELDS);

    const receivedFields = Object.keys(body);

    if (
      receivedFields.length !== PRICING_FIELDS.length ||
      receivedFields.some((field) => !allowedFields.has(field))
    ) {
      res.status(400).json({
        success: false,

        message: 'Only the seven supported pricing fields are allowed.',
      });

      return;
    }

    // ==================================================
    // VALIDATE ALL SEVEN PRICES
    // ==================================================

    const validatedPricing = {} as PricingValues;

    for (const field of PRICING_FIELDS) {
      if (
        !Object.prototype.hasOwnProperty.call(body, field) ||
        !isValidPrice(body[field])
      ) {
        res.status(400).json({
          success: false,

          message:
            `Invalid price for ${field}. ` +
            'Prices must be between 0 and 1000000 ' +
            'with no more than two decimal places.',
        });

        return;
      }

      validatedPricing[field] = body[field];
    }

    // ==================================================
    // VERIFY EXISTING PRICING RECORD
    // ==================================================

    const records = await Pricing.find().limit(2).maxTimeMS(5000);

    if (records.length !== 1) {
      console.error('[Pricing] Missing or duplicate pricing records.');

      res.status(503).json({
        success: false,

        message: 'Pricing configuration is unavailable.',
      });

      return;
    }

    const currentPricing = records[0];

    if (!validateStoredPricing(currentPricing)) {
      res.status(503).json({
        success: false,

        message: 'Existing pricing requires administrator review.',
      });

      return;
    }

    // ==================================================
    // ATOMIC DATABASE UPDATE
    // ==================================================

    const pricing = await Pricing.findOneAndUpdate(
      {
        _id: currentPricing._id,

        updatedAt: currentPricing.updatedAt,
      },
      {
        $set: validatedPricing,
      },
      {
        returnDocument: 'after',

        runValidators: true,

        upsert: false,

        maxTimeMS: 5000,
      },
    );

    // ==================================================
    // CONCURRENT UPDATE PROTECTION
    // ==================================================

    if (!pricing) {
      res.status(409).json({
        success: false,

        message: 'Pricing has changed. Refresh before trying again.',
      });

      return;
    }

    // ==================================================
    // SUCCESS RESPONSE
    // ==================================================

    res.status(200).json({
      success: true,

      message: 'Pricing updated successfully.',

      pricing: serializePricing(pricing),
    });
  } catch {
    console.error('[Pricing] Unable to update pricing.');

    res.status(500).json({
      success: false,

      message: 'Unable to update pricing.',
    });
  }
};
