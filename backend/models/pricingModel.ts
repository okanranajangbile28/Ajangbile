import mongoose, { Document, Schema } from 'mongoose';

// ======================================================
// PRICING INTERFACE
// ======================================================

export interface IPricing extends Document {
  applicationFee: number;

  basicInitiation: number;
  standardInitiation: number;
  premiumInitiation: number;

  opeleConsultation: number;
  ikinConsultation: number;
  oneHourConsultation: number;

  currency: 'USD';

  createdAt: Date;
  updatedAt: Date;
}

// ======================================================
// SHARED PRICE VALIDATION
// ======================================================

export const MAX_PRICE = 1000000;

export const isValidPrice = (value: unknown): value is number => {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_PRICE &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.000001
  );
};

const priceField = (defaultValue: number) => ({
  type: Number,

  required: true,

  default: defaultValue,

  min: 0,

  max: MAX_PRICE,

  validate: {
    validator: isValidPrice,

    message:
      'Price must be a valid amount with no more than two decimal places.',
  },
});

// ======================================================
// PRICING SCHEMA
// ======================================================

const pricingSchema = new Schema<IPricing>(
  {
    applicationFee: priceField(12),

    basicInitiation: priceField(224),

    standardInitiation: priceField(450),

    premiumInitiation: priceField(750),

    opeleConsultation: priceField(10),

    ikinConsultation: priceField(15),

    oneHourConsultation: priceField(100),

    currency: {
      type: String,

      enum: ['USD'],

      default: 'USD',

      required: true,

      immutable: true,
    },
  },
  {
    timestamps: true,

    strict: 'throw',
  },
);

// ======================================================
// EXPORT MODEL
// ======================================================

const Pricing = mongoose.model<IPricing>('Pricing', pricingSchema);

export default Pricing;
