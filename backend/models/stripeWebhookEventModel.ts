import mongoose, { Document, Schema } from 'mongoose';

export type StripeWebhookEventStatus =
  | 'pending'
  | 'processing'
  | 'processed'
  | 'failed';

export interface IStripeWebhookEvent extends Document {
  stripeEventId: string;
  eventType: string;
  checkoutSessionId?: string;
  status: StripeWebhookEventStatus;
  attempts: number;
  nextAttemptAt: Date;
  processingStartedAt?: Date;
  processedAt?: Date;
  lastError?: string;
  createdAt: Date;
  updatedAt: Date;
}

const stripeWebhookEventSchema = new Schema<IStripeWebhookEvent>(
  {
    stripeEventId: {
      type: String,
      required: true,
      unique: true,
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
    },
    checkoutSessionId: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'processed', 'failed'],
      default: 'pending',
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    processingStartedAt: {
      type: Date,
      default: undefined,
    },
    processedAt: {
      type: Date,
      default: undefined,
    },
    lastError: {
      type: String,
      maxlength: 120,
      default: '',
    },
  },
  {
    timestamps: true,
    collection: 'stripe_webhook_events',
    versionKey: false,
  },
);

stripeWebhookEventSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
stripeWebhookEventSchema.index({ status: 1, processingStartedAt: 1 });

const StripeWebhookEvent =
  (mongoose.models.StripeWebhookEvent as
    | mongoose.Model<IStripeWebhookEvent>
    | undefined) ||
  mongoose.model<IStripeWebhookEvent>(
    'StripeWebhookEvent',
    stripeWebhookEventSchema,
  );

export default StripeWebhookEvent;
