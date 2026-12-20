import { isValidObjectId } from 'mongoose';
import sanitizeHtml from 'sanitize-html';

import Product from '../models/productsModel';

import catchAsync from '../utils/catchAsync';
import AppError from '../utils/appError';

import { getOne } from './handlerFactory';

/* ==========================================================
   VALIDATION HELPERS
========================================================== */

const hasField = (body: object, field: string): boolean =>
  Object.prototype.hasOwnProperty.call(body, field);

const cleanText = (
  value: unknown,
  field: string,
  maxLength: number,
): string => {
  if (typeof value !== 'string') {
    throw new AppError(`${field} is required.`, 400);
  }

  if (value.length > maxLength) {
    throw new AppError(`${field} is too long.`, 400);
  }

  const cleaned = sanitizeHtml(value, {
    allowedTags: [],
    allowedAttributes: {},
  }).trim();

  if (!cleaned || cleaned.length > maxLength) {
    throw new AppError(`Invalid ${field}.`, 400);
  }

  return cleaned;
};

const cleanNumber = (
  value: unknown,
  field: string,
  min: number,
  max: number,
  integer = false,
): number => {
  if (typeof value !== 'number' && typeof value !== 'string') {
    throw new AppError(`Invalid ${field}.`, 400);
  }

  if (typeof value === 'string' && !/^\d+(\.\d+)?$/.test(value.trim())) {
    throw new AppError(`Invalid ${field}.`, 400);
  }

  const number = Number(value);

  if (
    !Number.isFinite(number) ||
    number < min ||
    number > max ||
    (integer && !Number.isSafeInteger(number))
  ) {
    throw new AppError(`Invalid ${field}.`, 400);
  }

  return number;
};

const cleanPrice = (value: unknown): number => {
  const price = cleanNumber(value, 'price', 0.01, 1000000);

  const cents = Math.round(price * 100);

  if (Math.abs(price * 100 - cents) > 0.000001) {
    throw new AppError('Price must have no more than two decimal places.', 400);
  }

  return cents / 100;
};

const cleanBoolean = (value: unknown): boolean => {
  if (value === true || value === 'true') {
    return true;
  }

  if (value === false || value === 'false') {
    return false;
  }

  throw new AppError('Invalid boolean value.', 400);
};

const cleanImages = (value: unknown): string[] => {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value) || value.length > 4) {
    throw new AppError('Invalid product images.', 400);
  }

  return value.map((image) => {
    if (typeof image !== 'string' || image.length > 2048) {
      throw new AppError('Invalid product image.', 400);
    }

    let url: URL;

    try {
      url = new URL(image);
    } catch {
      throw new AppError('Invalid product image URL.', 400);
    }

    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      url.username ||
      url.password ||
      url.port
    ) {
      throw new AppError('Invalid product image URL.', 400);
    }

    return image;
  });
};

const validateId = (id: string): void => {
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid product identifier.', 400);
  }
};

/* ==========================================================
   CREATE PRODUCT
========================================================== */

export const uploadProduct = catchAsync(async (req, res, next) => {
  const images = cleanImages(req.body.images);

  if (images.length === 0) {
    return next(new AppError('Please upload at least one product image.', 400));
  }

  const productData = {
    productName: cleanText(req.body.productName, 'product name', 250),

    description: cleanText(req.body.description, 'description', 20000),

    price: cleanPrice(req.body.price),

    category: cleanText(req.body.category, 'category', 100),

    totalQuantity: cleanNumber(
      req.body.totalQuantity ?? 0,
      'quantity',
      0,
      1000000,
      true,
    ),

    discount: cleanNumber(req.body.discount ?? 0, 'discount', 0, 100),

    unit: cleanText(req.body.unit ?? 'piece', 'unit', 100),

    featured: hasField(req.body, 'featured')
      ? cleanBoolean(req.body.featured)
      : false,

    images,

    active: true,
  };

  const product = await Product.create(productData);

  res.set('Cache-Control', 'no-store');

  res.status(201).json({
    status: 'success',
    data: product,
  });
});

/* ==========================================================
   GET ALL PRODUCTS
========================================================== */

export const getAllProducts = catchAsync(async (req, res) => {
  const products = await Product.find().sort('-createdAt');

  res.status(200).json({
    status: 'success',
    results: products.length,
    data: products,
  });
});

/* ==========================================================
   GET SINGLE PRODUCT
========================================================== */

export const getProduct = getOne(Product);

/* ==========================================================
   UPDATE PRODUCT
========================================================== */

export const updateProduct = catchAsync(async (req, res, next) => {
  validateId(req.params.id);

  const updates: Record<string, unknown> = {};

  if (hasField(req.body, 'productName')) {
    updates.productName = cleanText(req.body.productName, 'product name', 250);
  }

  if (hasField(req.body, 'description')) {
    updates.description = cleanText(req.body.description, 'description', 20000);
  }

  if (hasField(req.body, 'price')) {
    updates.price = cleanPrice(req.body.price);
  }

  if (hasField(req.body, 'category')) {
    updates.category = cleanText(req.body.category, 'category', 100);
  }

  if (hasField(req.body, 'totalQuantity')) {
    updates.totalQuantity = cleanNumber(
      req.body.totalQuantity,
      'quantity',
      0,
      1000000,
      true,
    );
  }

  if (hasField(req.body, 'discount')) {
    updates.discount = cleanNumber(req.body.discount, 'discount', 0, 100);
  }

  if (hasField(req.body, 'unit')) {
    updates.unit = cleanText(req.body.unit, 'unit', 100);
  }

  if (hasField(req.body, 'featured')) {
    updates.featured = cleanBoolean(req.body.featured);
  }

  const images = cleanImages(req.body.images);

  // Preserve existing images when no new images
  // have been uploaded.
  if (images.length > 0) {
    updates.images = images;
  }

  if (Object.keys(updates).length === 0) {
    return next(new AppError('No valid product changes supplied.', 400));
  }

  const updatedProduct = await Product.findByIdAndUpdate(
    req.params.id,
    { $set: updates },
    {
      returnDocument: 'after',
      runValidators: true,
    },
  );

  if (!updatedProduct) {
    return next(new AppError('Product not found.', 404));
  }

  res.set('Cache-Control', 'no-store');

  res.status(200).json({
    status: 'success',
    data: updatedProduct,
  });
});

/* ==========================================================
   SOFT DELETE PRODUCT
========================================================== */

export const deleteProduct = catchAsync(async (req, res, next) => {
  validateId(req.params.id);

  const product = await Product.findByIdAndUpdate(
    req.params.id,
    {
      $set: {
        active: false,
      },
    },
    {
      returnDocument: 'after',
      runValidators: true,
    },
  );

  if (!product) {
    return next(new AppError('Product not found.', 404));
  }

  res.set('Cache-Control', 'no-store');

  res.status(200).json({
    status: 'success',
    message: 'Product deleted successfully.',
  });
});
