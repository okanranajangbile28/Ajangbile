import mongoose, { Document, Model, Schema } from 'mongoose';

export interface IWebsiteAnalytics extends Document {
  day: string;
  path: string;
  event: string;
  consent: 'accepted' | 'rejected';
  count: number;
  createdAt: Date;
  updatedAt: Date;
}

const websiteAnalyticsSchema = new Schema<IWebsiteAnalytics>(
  {
    day: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    path: {
      type: String,
      required: true,
      maxlength: 180,
    },
    event: {
      type: String,
      required: true,
      enum: [
        'page_view',
        'blog_view',
        'product_view',
        'whatsapp_click',
        'phone_click',
        'enquiry_click',
        'outbound_click',
        'custom_click',
      ],
    },
    consent: {
      type: String,
      required: true,
      enum: ['accepted', 'rejected'],
    },
    count: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

websiteAnalyticsSchema.index(
  { day: 1, path: 1, event: 1, consent: 1 },
  { unique: true },
);

websiteAnalyticsSchema.index({ day: 1 });

const WebsiteAnalytics: Model<IWebsiteAnalytics> =
  mongoose.models.WebsiteAnalytics ||
  mongoose.model<IWebsiteAnalytics>('WebsiteAnalytics', websiteAnalyticsSchema);

export default WebsiteAnalytics;
