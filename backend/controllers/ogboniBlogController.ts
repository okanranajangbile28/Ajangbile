import { Request, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import slugify from 'slugify';
import sanitizeHtml from 'sanitize-html';
import OgboniBlog from '../models/OgboniBlog';
import { logSafeError } from '../utils/safeLog';

// =====================================================
// VALIDATION AND SECURITY HELPERS
// =====================================================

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
    throw new BlogValidationError(`${field} must be text.`);
  }

  if (value.length > maxLength) {
    throw new BlogValidationError(
      `${field} exceeds the maximum allowed length.`,
    );
  }

  const cleaned = sanitizeHtml(value, {
    allowedTags: [],
    allowedAttributes: {},
  }).trim();

  if (!cleaned) {
    throw new BlogValidationError(`${field} is required.`);
  }

  return cleaned;
};

const sanitizeContent = (content: string): string =>
  sanitizeHtml(content, {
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

    allowedSchemes: ['http', 'https', 'mailto', 'tel'],

    allowedSchemesByTag: {
      img: ['https'],
    },

    allowProtocolRelative: false,

    transformTags: {
      a: sanitizeHtml.simpleTransform(
        'a',
        {
          rel: 'noopener noreferrer',
        },
        true,
      ),
    },
  });

const cleanContent = (value: unknown): string => {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > MAX_CONTENT_LENGTH
  ) {
    throw new BlogValidationError('Invalid article content.');
  }

  const cleaned = sanitizeContent(value).trim();

  if (!cleaned) {
    throw new BlogValidationError('Article content is required.');
  }

  return cleaned;
};

const parseBoolean = (value: unknown, field: string): boolean => {
  if (value === true || value === 'true') {
    return true;
  }

  if (value === false || value === 'false') {
    return false;
  }

  throw new BlogValidationError(`${field} must be true or false.`);
};

const calculateReadingTime = (content: string): number => {
  const plainText = sanitizeHtml(content, {
    allowedTags: [],
    allowedAttributes: {},
  }).trim();

  const words = plainText ? plainText.split(/\s+/).length : 0;

  return Math.max(1, Math.ceil(words / 200));
};

const validateId = (id: string): void => {
  if (!isValidObjectId(id)) {
    throw new BlogValidationError('Invalid article identifier.');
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
    throw new BlogValidationError('Unable to generate an article URL.');
  }

  return slug;
};

const getCoverImage = (req: Request): string | undefined => {
  const images = req.body.images;

  if (!Array.isArray(images) || images.length === 0) {
    return undefined;
  }

  const image = images[0];

  if (typeof image !== 'string' || image.length > 2048) {
    throw new BlogValidationError('Invalid cover image.');
  }

  try {
    const url = new URL(image);

    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hostname !== 'res.cloudinary.com' ||
      url.port
    ) {
      throw new Error('Invalid image URL');
    }

    return url.toString();
  } catch {
    throw new BlogValidationError('Invalid cover image URL.');
  }
};

const safeBlog = <T extends { content: string }>(blog: T): T => ({
  ...blog,
  content: sanitizeContent(blog.content || ''),
});

const notFound = (res: Response): void => {
  res.set('Cache-Control', 'no-store');

  res.status(404).json({
    success: false,
    message: 'Ogboni blog not found.',
  });
};

const handleError = (res: Response, error: unknown): void => {
  res.set('Cache-Control', 'no-store');

  if (error instanceof BlogValidationError) {
    res.status(400).json({
      success: false,
      message: error.message,
    });

    return;
  }

  const details = error as {
    code?: number;
    name?: string;
  };

  if (details?.code === 11000) {
    res.status(409).json({
      success: false,
      message: 'An article with this URL already exists.',
    });

    return;
  }

  if (details?.name === 'ValidationError' || details?.name === 'CastError') {
    res.status(400).json({
      success: false,
      message: 'Invalid article data.',
    });

    return;
  }

  logSafeError('ogboniBlogController.article_request_failed', error);

  res.status(500).json({
    success: false,
    message: 'Unable to process the request.',
  });
};

// =====================================================
// CREATE OGBONI BLOG
// =====================================================

export const createOgboniBlog = async (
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
      : 'Ogboni Tradition';

    const featured = hasField(body, 'featured')
      ? parseBoolean(body.featured, 'Featured')
      : false;

    const published = hasField(body, 'published')
      ? parseBoolean(body.published, 'Published')
      : false;

    const coverImage = getCoverImage(req) || '';

    const blog = await OgboniBlog.create({
      title,
      slug: generateSlug(title),
      excerpt,
      content,
      category,
      featured,
      published,
      coverImage,
      readingTime: calculateReadingTime(content),
    });

    res.set('Cache-Control', 'no-store');

    res.status(201).json({
      success: true,
      blog: safeBlog(blog.toObject()),
    });
  } catch (error) {
    handleError(res, error);
  }
};

// =====================================================
// GET ALL PUBLISHED OGBONI BLOGS
// =====================================================

export const getOgboniBlogs = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const blogs = await OgboniBlog.find({
      published: true,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: blogs.length,
      blogs: blogs.map((blog) => safeBlog(blog)),
    });
  } catch (error) {
    handleError(res, error);
  }
};

// =====================================================
// GET OGBONI BLOG BY SLUG
// =====================================================

export const getOgboniBlog = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const slug = req.params.slug;

    if (typeof slug !== 'string' || !slug.trim() || slug.length > 500) {
      throw new BlogValidationError('Invalid article URL.');
    }

    const blog = await OgboniBlog.findOneAndUpdate(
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
    handleError(res, error);
  }
};

// =====================================================
// GET OGBONI BLOG BY ID — ADMIN
// =====================================================

export const getOgboniBlogById = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    validateId(req.params.id);

    const blog = await OgboniBlog.findById(req.params.id).lean();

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
    handleError(res, error);
  }
};

// =====================================================
// UPDATE OGBONI BLOG
// =====================================================

export const updateOgboniBlog = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    validateId(req.params.id);

    const body = req.body || {};

    const updateData: Record<string, string | number | boolean> = {};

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

    if (Object.keys(updateData).length === 0) {
      throw new BlogValidationError('No valid article changes were provided.');
    }

    // Preserve the existing slug and article URL.

    const blog = await OgboniBlog.findByIdAndUpdate(
      req.params.id,
      {
        $set: updateData,
      },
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
    handleError(res, error);
  }
};

// =====================================================
// DELETE OGBONI BLOG
// =====================================================

export const deleteOgboniBlog = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    validateId(req.params.id);

    const blog = await OgboniBlog.findByIdAndDelete(req.params.id);

    if (!blog) {
      notFound(res);
      return;
    }

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      message: 'Ogboni blog deleted successfully',
    });
  } catch (error) {
    handleError(res, error);
  }
};

// =====================================================
// FEATURED OGBONI BLOGS
// =====================================================

export const featuredOgboniBlogs = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const blogs = await OgboniBlog.find({
      featured: true,
      published: true,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      blogs: blogs.map((blog) => safeBlog(blog)),
    });
  } catch (error) {
    handleError(res, error);
  }
};

// =====================================================
// SEARCH OGBONI BLOGS
// =====================================================

export const searchOgboniBlogs = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const keyword = req.query.keyword ?? '';

    if (typeof keyword !== 'string' || keyword.length > MAX_SEARCH_LENGTH) {
      throw new BlogValidationError('Invalid search keyword.');
    }

    const blogs = await OgboniBlog.find({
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
      blogs: blogs.map((blog) => safeBlog(blog)),
    });
  } catch (error) {
    handleError(res, error);
  }
};
// =====================================================
// ADMIN: GET ALL OGBONI BLOGS (PUBLISHED AND DRAFTS)
// =====================================================

export const getAdminOgboniBlogs = async (
  req: Request,
  res: Response,
): Promise<void> => {
  res.set('Cache-Control', 'no-store');

  try {
    const blogs = await OgboniBlog.find().sort({ createdAt: -1 }).lean();

    res.status(200).json({
      success: true,
      count: blogs.length,
      blogs: blogs.map((blog) => safeBlog(blog)),
    });
  } catch (error) {
    logSafeError('ogboniBlogController.admin_articles_retrieval_failed', error);

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve Ogboni articles.',
    });
  }
};
