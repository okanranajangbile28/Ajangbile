import { Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import slugify from 'slugify';
import sanitizeHtml from 'sanitize-html';

import BlogV2 from '../models/BlogV2';
import { cleanSoroContent } from '../services/soroRssService';
import { logSafeError } from '../utils/safeLog';

// ================= VALIDATION HELPERS =================

const MAX_TITLE_LENGTH = 250;
const MAX_EXCERPT_LENGTH = 300;
const MAX_CONTENT_LENGTH = 500000;
const MAX_CATEGORY_LENGTH = 100;
const MAX_SEARCH_LENGTH = 100;

class BlogValidationError extends Error {}

const hasField = (body: object, field: string): boolean =>
  Object.prototype.hasOwnProperty.call(body, field);

const cleanText = (
  value: unknown,
  field: string,
  maxLength: number,
): string => {
  if (typeof value !== 'string') {
    throw new BlogValidationError(`${field} must be a string.`);
  }

  const cleaned = sanitizeHtml(value, {
    allowedTags: [],
    allowedAttributes: {},
  }).trim();

  if (!cleaned || cleaned.length > maxLength) {
    throw new BlogValidationError(
      `${field} must contain between 1 and ${maxLength} characters.`,
    );
  }

  return cleaned;
};

const cleanContent = (value: unknown): string => {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > MAX_CONTENT_LENGTH
  ) {
    throw new BlogValidationError('Invalid article content.');
  }

  const cleaned = cleanSoroContent(value);

  if (!cleaned.trim()) {
    throw new BlogValidationError('Article content cannot be empty.');
  }

  return cleaned;
};

const parseBoolean = (value: unknown, field: string): boolean => {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;

  throw new BlogValidationError(`${field} must be true or false.`);
};

const calculateReadingTime = (content: string): number => {
  const plainText = sanitizeHtml(content, {
    allowedTags: [],
    allowedAttributes: {},
  }).trim();

  return Math.max(1, Math.ceil(plainText.split(/\s+/).length / 200));
};

const getCoverImage = (req: Request): string | undefined => {
  const image = req.body?.images?.[0];

  if (image === undefined || image === '') {
    return undefined;
  }

  if (typeof image !== 'string' || image.length > 2048) {
    throw new BlogValidationError('Invalid cover image.');
  }

  try {
    const url = new URL(image);

    if (url.protocol !== 'https:' || url.username || url.password) {
      throw new Error('Invalid image URL');
    }

    return url.toString();
  } catch {
    throw new BlogValidationError('Invalid cover image URL.');
  }
};

const validateId = (id: string): void => {
  if (!isValidObjectId(id)) {
    throw new BlogValidationError('Invalid article ID.');
  }
};

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const generateSlug = (title: string): string => {
  const slug = slugify(title, {
    lower: true,
    strict: true,
    trim: true,
  }).slice(0, 180);

  if (!slug) {
    throw new BlogValidationError(
      'Unable to generate an article URL from this title.',
    );
  }

  return slug;
};

// Sanitize historical article content before returning it.
const safeBlog = <T extends { content: string }>(blog: T): T => ({
  ...blog,
  content: cleanSoroContent(blog.content || ''),
});

const notFound = (res: Response): void => {
  res.status(404).json({
    success: false,
    message: 'Blog not found.',
  });
};

const handleError = (
  res: Response,
  error: unknown,
  operation: string,
): void => {
  if (error instanceof BlogValidationError) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
    return;
  }

  const dbError = error as {
    code?: number;
    name?: string;
  };

  if (dbError?.code === 11000) {
    res.status(409).json({
      success: false,
      message: 'An article with this unique identifier already exists.',
    });
    return;
  }

  if (dbError?.name === 'ValidationError' || dbError?.name === 'CastError') {
    res.status(400).json({
      success: false,
      message: 'Invalid article data.',
    });
    return;
  }

  logSafeError('blogV2Controller.article_request_failed', error);
  res.status(500).json({
    success: false,
    message: 'Unable to complete the article request.',
  });
};

// ================= CREATE BLOG =================

export const createBlog = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const body = req.body || {};

    const title = cleanText(body.title, 'Title', MAX_TITLE_LENGTH);

    const excerpt = cleanText(body.excerpt, 'Excerpt', MAX_EXCERPT_LENGTH);

    const content = cleanContent(body.content);

    const category = hasField(body, 'category')
      ? cleanText(body.category, 'Category', MAX_CATEGORY_LENGTH)
      : 'Culture';

    const blog = await BlogV2.create({
      title,
      slug: generateSlug(title),
      excerpt,
      content,
      category,
      featured: hasField(body, 'featured')
        ? parseBoolean(body.featured, 'Featured')
        : false,
      published: hasField(body, 'published')
        ? parseBoolean(body.published, 'Published')
        : false,
      coverImage: getCoverImage(req) || '',
      readingTime: calculateReadingTime(content),
      source: 'manual',
    });

    res.set('Cache-Control', 'no-store');

    res.status(201).json({
      success: true,
      blog: safeBlog(blog.toObject()),
    });
  } catch (error) {
    handleError(res, error, 'Create article');
  }
};

// ================= GET ALL PUBLIC BLOGS =================

export const getBlogs = async (_req: Request, res: Response): Promise<void> => {
  try {
    const blogs = await BlogV2.find({
      published: true,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: blogs.length,
      blogs: blogs.map(safeBlog),
    });
  } catch (error) {
    handleError(res, error, 'Get published articles');
  }
};

// ================= GET BLOG BY SLUG =================

export const getBlog = async (req: Request, res: Response): Promise<void> => {
  try {
    const slug = req.params.slug;

    if (typeof slug !== 'string' || !slug.trim() || slug.length > 500) {
      throw new BlogValidationError('Invalid article slug.');
    }

    const blog = await BlogV2.findOneAndUpdate(
      {
        slug,
        published: true,
      },
      {
        $inc: { views: 1 },
      },
      {
        returnDocument: 'after',
        timestamps: false,
      },
    ).lean();

    if (!blog) {
      notFound(res);
      return;
    }

    res.status(200).json({
      success: true,
      blog: safeBlog(blog),
    });
  } catch (error) {
    handleError(res, error, 'Get article');
  }
};

// ================= GET BLOG BY ID (ADMIN) =================

export const getBlogById = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    validateId(req.params.id);

    const blog = await BlogV2.findById(req.params.id).lean();

    if (!blog) {
      notFound(res);
      return;
    }

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      blog: safeBlog(blog),
    });
  } catch (error) {
    handleError(res, error, 'Get administration article');
  }
};

// ================= UPDATE BLOG =================

export const updateBlog = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    validateId(req.params.id);

    const body = req.body || {};
    const updateData: Record<string, unknown> = {};

    if (hasField(body, 'title')) {
      updateData.title = cleanText(body.title, 'Title', MAX_TITLE_LENGTH);
    }

    if (hasField(body, 'excerpt')) {
      updateData.excerpt = cleanText(
        body.excerpt,
        'Excerpt',
        MAX_EXCERPT_LENGTH,
      );
    }

    if (hasField(body, 'content')) {
      const content = cleanContent(body.content);

      updateData.content = content;
      updateData.readingTime = calculateReadingTime(content);
    }

    if (hasField(body, 'category')) {
      updateData.category = cleanText(
        body.category,
        'Category',
        MAX_CATEGORY_LENGTH,
      );
    }

    if (hasField(body, 'featured')) {
      updateData.featured = parseBoolean(body.featured, 'Featured');
    }

    if (hasField(body, 'published')) {
      updateData.published = parseBoolean(body.published, 'Published');
    }

    const coverImage = getCoverImage(req);

    if (coverImage) {
      updateData.coverImage = coverImage;
    }

    if (!Object.keys(updateData).length) {
      throw new BlogValidationError('No valid article changes were provided.');
    }

    const blog = await BlogV2.findByIdAndUpdate(
      req.params.id,
      { $set: updateData },
      {
        returnDocument: 'after',
        runValidators: true,
      },
    ).lean();

    if (!blog) {
      notFound(res);
      return;
    }

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      blog: safeBlog(blog),
    });
  } catch (error) {
    handleError(res, error, 'Update article');
  }
};

// ================= DELETE BLOG =================

export const deleteBlog = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    validateId(req.params.id);

    const blog = await BlogV2.findByIdAndDelete(req.params.id);

    if (!blog) {
      notFound(res);
      return;
    }

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      message: 'Deleted successfully',
    });
  } catch (error) {
    handleError(res, error, 'Delete article');
  }
};

// ================= FEATURED BLOGS =================

export const featuredBlogs = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const blogs = await BlogV2.find({
      featured: true,
      published: true,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      blogs: blogs.map(safeBlog),
    });
  } catch (error) {
    handleError(res, error, 'Get featured articles');
  }
};

// ================= SEARCH BLOGS =================

export const searchBlogs = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const keyword = req.query.keyword ?? '';

    if (typeof keyword !== 'string' || keyword.length > MAX_SEARCH_LENGTH) {
      throw new BlogValidationError('Invalid search keyword.');
    }

    const blogs = await BlogV2.find({
      title: {
        $regex: escapeRegex(keyword.trim()),
        $options: 'i',
      },
      published: true,
    })
      .sort({ createdAt: -1 })
      .maxTimeMS(5000)
      .lean();

    res.status(200).json({
      success: true,
      blogs: blogs.map(safeBlog),
    });
  } catch (error) {
    handleError(res, error, 'Search articles');
  }
};

// ================= ADMIN: ALL BLOGS INCLUDING DRAFTS =================

export const getAllBlogsAdmin = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const blogs = await BlogV2.find().sort({ createdAt: -1 }).lean();

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      status: 'success',
      results: blogs.length,
      blogs: blogs.map(safeBlog),
    });
  } catch (error) {
    handleError(res, error, 'Get administration articles');
  }
};
