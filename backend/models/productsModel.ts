import { Model, model, models, Query, Schema } from 'mongoose';
import { IProduct } from '../types';

/* ==========================================================
   IMAGE VALIDATION
========================================================== */

const isValidProductImage = (value: string): boolean => {
  if (typeof value !== 'string' || value.length > 2048) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === 'https:' &&
      url.hostname === 'res.cloudinary.com' &&
      !url.username &&
      !url.password &&
      !url.port
    );
  } catch {
    return false;
  }
};

/* ==========================================================
   PRODUCT SCHEMA
========================================================== */

const productSchema = new Schema<IProduct>(
  {
    productName: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      maxlength: 250,
    },

    description: {
      type: String,
      required: [true, 'Product description is required'],
      trim: true,
      maxlength: 20000,
    },

    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: 0.01,
      max: 1000000,

      validate: {
        validator: (value: number): boolean =>
          Number.isFinite(value) &&
          Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,

        message: 'Invalid product price.',
      },
    },

    priceID: {
      type: String,
      default: '',
      trim: true,
      maxlength: 255,
    },

    totalQuantity: {
      type: Number,
      required: [true, 'Total quantity is required'],
      default: 0,
      min: 0,
      max: 1000000,

      validate: {
        validator: (value: number): boolean => Number.isSafeInteger(value),

        message: 'Quantity must be a whole number.',
      },
    },

    unit: {
      type: String,
      default: 'piece',
      trim: true,
      maxlength: 100,
    },

    discount: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,

      validate: {
        validator: (value: number): boolean => Number.isFinite(value),

        message: 'Invalid product discount.',
      },
    },

    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
      maxlength: 100,
    },

    images: {
      type: [String],
      required: [true, 'At least one image is required'],

      validate: {
        validator: (images: string[]): boolean =>
          Array.isArray(images) &&
          images.length >= 1 &&
          images.length <= 4 &&
          images.every(isValidProductImage),

        message:
          'Products must contain between one and four valid Cloudinary images.',
      },
    },

    featured: {
      type: Boolean,
      default: false,
    },

    active: {
      type: Boolean,
      default: true,
      select: false,
    },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
    timestamps: true,
  },
);

/* ==========================================================
   HIDE INACTIVE PRODUCTS
========================================================== */

productSchema.pre<Query<any, IProduct>>(/^find/, function (next) {
  this.find({
    active: { $ne: false },
  });

  next();
});

/* ==========================================================
   DATABASE INDEXES
========================================================== */

productSchema.index({
  active: 1,
  createdAt: -1,
});

productSchema.index({
  active: 1,
  category: 1,
});

productSchema.index({
  active: 1,
  featured: 1,
});

/* ==========================================================
   EXPORT MODEL
========================================================== */

const Product: Model<IProduct> =
  models.Product || model<IProduct>('Product', productSchema);

export default Product;
