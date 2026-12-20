import { isValidObjectId } from 'mongoose';
import sanitizeHtml from 'sanitize-html';

import Blog from '../models/blogModel';
import catchAsync from '../utils/catchAsync';
import AppError from '../utils/appError';

const hasField = (body: any, field: string): boolean =>
  Object.prototype.hasOwnProperty.call(body, field);

const cleanText = (
  value: unknown,
  field: string,
  maxLength: number,
): string => {
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new AppError(`Invalid ${field}.`, 400);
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

const sanitizeContent = (value: string): string =>
  sanitizeHtml(value, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      'img',
      'figure',
      'figcaption',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'rel'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan'],
    },
    allowedSchemes: ['https', 'http', 'mailto', 'tel'],
    allowedSchemesByTag: {
      img: ['https'],
    },
    allowProtocolRelative: false,
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', {
        rel: 'noopener noreferrer',
      }),
    },
  });

const cleanContent = (value: unknown): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > 500000) {
    throw new AppError('Invalid article content.', 400);
  }

  const cleaned = sanitizeContent(value).trim();

  if (!cleaned) {
    throw new AppError('Article content is required.', 400);
  }

  return cleaned;
};

const parseBoolean = (value: unknown): boolean => {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;

  throw new AppError('Invalid featured value.', 400);
};

const getThumbnail = (images: unknown): string | undefined => {
  if (!Array.isArray(images) || images.length === 0) {
    return undefined;
  }

  const image = images[0];

  if (typeof image !== 'string' || image.length > 2048) {
    throw new AppError('Invalid thumbnail.', 400);
  }

  try {
    const url = new URL(image);

    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hostname !== 'res.cloudinary.com'
    ) {
      throw new Error('Invalid image URL');
    }

    return url.toString();
  } catch {
    throw new AppError('Invalid thumbnail URL.', 400);
  }
};

const validateId = (id: string): void => {
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid article identifier.', 400);
  }
};

const safeBlog = <T extends { content: string }>(blog: T): T => ({
  ...blog,
  content: sanitizeContent(blog.content),
});

// Create article
export const createBlog = catchAsync(async (req, res) => {
  const thumbnail = getThumbnail(req.body.images);

  if (!thumbnail) {
    throw new AppError('An article thumbnail is required.', 400);
  }

  const newBlog = await Blog.create({
    title: cleanText(req.body.title, 'title', 250),
    author: cleanText(req.body.author, 'author', 200),
    summary: cleanText(req.body.summary, 'summary', 2000),
    content: cleanContent(req.body.content),
    keywords: cleanText(req.body.keywords, 'keywords', 1000),
    thumbnail,
    featured: hasField(req.body, 'featured')
      ? parseBoolean(req.body.featured)
      : false,
    active: true,
  });

  res.setHeader('Cache-Control', 'no-store');

  res.status(201).json({
    data: safeBlog(newBlog.toObject()),
  });
});

// Retrieve all active articles
export const getAllBlogs = catchAsync(async (req, res) => {
  const blogs = await Blog.find().select('-updatedAt').lean();

  res.status(200).json({
    status: 'success',
    results: blogs.length,
    data: blogs.map((blog) => safeBlog(blog)),
  });
});

// Retrieve a single article
export const getBlog = catchAsync(async (req, res) => {
  validateId(req.params.id);

  const blog = await Blog.findById(req.params.id).lean();

  if (!blog) {
    throw new AppError('Article not found.', 404);
  }

  res.status(200).json({
    status: 'success',
    data: safeBlog(blog),
  });
});

// Update article using permitted fields only
export const updateBlog = catchAsync(async (req, res) => {
  validateId(req.params.id);

  const updates: Record<string, string | boolean> = {};

  if (hasField(req.body, 'title')) {
    updates.title = cleanText(req.body.title, 'title', 250);
  }

  if (hasField(req.body, 'author')) {
    updates.author = cleanText(req.body.author, 'author', 200);
  }

  if (hasField(req.body, 'summary')) {
    updates.summary = cleanText(req.body.summary, 'summary', 2000);
  }

  if (hasField(req.body, 'content')) {
    updates.content = cleanContent(req.body.content);
  }

  if (hasField(req.body, 'keywords')) {
    updates.keywords = cleanText(req.body.keywords, 'keywords', 1000);
  }

  if (hasField(req.body, 'featured')) {
    updates.featured = parseBoolean(req.body.featured);
  }

  const thumbnail = getThumbnail(req.body.images);

  if (thumbnail) {
    updates.thumbnail = thumbnail;
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError('No valid update fields provided.', 400);
  }

  const updatedBlog = await Blog.findByIdAndUpdate(
    req.params.id,
    { $set: updates },
    {
      returnDocument: 'after',
      runValidators: true,
    },
  ).lean();

  if (!updatedBlog) {
    throw new AppError('Article not found.', 404);
  }

  res.setHeader('Cache-Control', 'no-store');

  res.status(200).json({
    status: 'success',
    data: safeBlog(updatedBlog),
  });
});

// Delete article
export const deleteBlog = catchAsync(async (req, res) => {
  validateId(req.params.id);

  const blog = await Blog.findByIdAndDelete(req.params.id);

  if (!blog) {
    throw new AppError('Article not found.', 404);
  }

  res.setHeader('Cache-Control', 'no-store');
  res.status(204).send();
});
