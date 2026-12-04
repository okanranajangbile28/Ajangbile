import mongoose, { Schema, Document } from 'mongoose';
import slugify from 'slugify';
import sanitizeHtml from 'sanitize-html';

export interface IOgboniBlog extends Document {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string;

  category: string;
  tags: string[];

  author: string;

  featured: boolean;
  published: boolean;

  readingTime: number;
  views: number;

  createdAt: Date;
  updatedAt: Date;
}

const OgboniBlogSchema = new Schema<IOgboniBlog>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250,
    },

    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      immutable: true,
      maxlength: 500,
    },

    excerpt: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },

    content: {
      type: String,
      required: true,
      maxlength: 500000,
    },

    coverImage: {
      type: String,
      default: '',
      maxlength: 2048,
    },

    category: {
      type: String,
      default: 'Ogboni Tradition',
      trim: true,
      maxlength: 100,
    },

    tags: {
      type: [String],
      default: [],
    },

    author: {
      type: String,
      default: 'Iledi Ajangbile',
      trim: true,
      maxlength: 200,
    },

    featured: {
      type: Boolean,
      default: false,
    },

    published: {
      type: Boolean,
      default: false,
    },

    readingTime: {
      type: Number,
      default: 1,
      min: 1,
    },

    views: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  },
);

// =====================================================
// ARTICLE VALIDATION
// =====================================================

OgboniBlogSchema.pre('validate', function (next) {
  if (this.isNew && !this.slug && this.title) {
    this.slug = slugify(this.title, {
      lower: true,
      strict: true,
      trim: true,
    }).slice(0, 180);
  }

  if (
    typeof this.content === 'string' &&
    (this.isNew || this.isModified('content'))
  ) {
    const plainText = sanitizeHtml(this.content, {
      allowedTags: [],
      allowedAttributes: {},
    }).trim();

    const words = plainText ? plainText.split(/\s+/).length : 0;

    this.readingTime = Math.max(1, Math.ceil(words / 200));
  }

  next();
});

// =====================================================
// DATABASE INDEXES
// =====================================================

OgboniBlogSchema.index({
  published: 1,
  createdAt: -1,
});

OgboniBlogSchema.index({
  published: 1,
  featured: 1,
  createdAt: -1,
});

// =====================================================
// MODEL EXPORT
// =====================================================

const OgboniBlog =
  (mongoose.models.OgboniBlog as mongoose.Model<IOgboniBlog> | undefined) ||
  mongoose.model<IOgboniBlog>('OgboniBlog', OgboniBlogSchema);

export default OgboniBlog;
