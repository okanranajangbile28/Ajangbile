import Parser from 'rss-parser';
import BlogV2 from '../models/BlogV2';
import slugify from 'slugify';
import sanitizeHtml from 'sanitize-html';
import crypto from 'crypto';

// ======================================================
// CONFIGURATION
// ======================================================

const MAX_CONTENT_LENGTH = 500_000;
const MAX_TITLE_LENGTH = 250;

let syncInProgress = false;

const parser = new Parser({
  timeout: 30_000,
  maxRedirects: 0,

  customFields: {
    item: [
      'content:encoded',
      'media:content',
      'media:thumbnail',
      'description',
    ],
  },
});

// ======================================================
// VALIDATE RSS FEED URL
// ======================================================

const getSoroRssUrl = (): string => {
  const configuredUrl = process.env.SORO_RSS_URL?.trim();

  if (!configuredUrl) {
    throw new Error('SORO_RSS_URL is not configured.');
  }

  const url = new URL(configuredUrl);

  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'app.trysoro.com' ||
    url.username ||
    url.password ||
    url.port ||
    !/^\/api\/rss\/[a-zA-Z0-9-]+\/?$/.test(url.pathname)
  ) {
    throw new Error('Invalid Soro RSS URL.');
  }

  return url.toString();
};

// ======================================================
// DECODE ESCAPED HTML
// ======================================================

const decodeHtmlEntities = (html: string): string => {
  return html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
};

// ======================================================
// CLEAN AND SANITIZE ARTICLE CONTENT
// ======================================================

export const cleanSoroContent = (rawContent: string): string => {
  if (typeof rawContent !== 'string') {
    return '';
  }

  let content = rawContent.slice(0, MAX_CONTENT_LENGTH);

  content = decodeHtmlEntities(content);

  // Repair Markdown links inside HTML href attributes.
  content = content.replace(
    /href=["']?\[([^\]]+)\]\((https?:\/\/[^)]+)\)["']?/gi,
    'href="$2"',
  );

  content = content.replace(
    /href=["']?\[([^\]]+)\]\((\/[^)]+)\)["']?/gi,
    'href="$2"',
  );

  // Convert Markdown links into HTML links.
  content = content.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
    '<a href="$2">$1</a>',
  );

  content = content.replace(
    /\[([^\]]+)\]\((\/[^)]+)\)/g,
    '<a href="$2">$1</a>',
  );

  // Remove dangerous HTML and attributes.
  return sanitizeHtml(content, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      'img',
      'figure',
      'figcaption',
      'details',
      'summary',
      'del',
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
      a: sanitizeHtml.simpleTransform(
        'a',
        {
          rel: 'noopener noreferrer',
        },
        true,
      ),
    },

    disallowedTagsMode: 'discard',
  }).trim();
};

// ======================================================
// CLEAN PLAIN TEXT
// ======================================================

const cleanText = (value: unknown, maxLength: number): string => {
  if (typeof value !== 'string') {
    return '';
  }

  return sanitizeHtml(decodeHtmlEntities(value.slice(0, MAX_CONTENT_LENGTH)), {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
};

// ======================================================
// VALIDATE IMAGE URL
// ======================================================

const cleanImageUrl = (value: unknown): string => {
  if (typeof value !== 'string' || value.length > 2048) {
    return '';
  }

  try {
    const url = new URL(value.trim());

    if (url.protocol !== 'https:' || url.username || url.password) {
      return '';
    }

    return url.toString();
  } catch {
    return '';
  }
};

// ======================================================
// EXTRACT ARTICLE COVER IMAGE
// ======================================================

const extractImageUrl = (value: unknown): string => {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const image = extractImageUrl(entry);

      if (image) {
        return image;
      }
    }

    return '';
  }

  if (typeof value === 'string') {
    return cleanImageUrl(value);
  }

  if (value && typeof value === 'object') {
    const image = value as {
      url?: unknown;
      $?: {
        url?: unknown;
      };
    };

    return cleanImageUrl(image.url) || cleanImageUrl(image.$?.url);
  }

  return '';
};

// ======================================================
// GENERATE UNIQUE SLUG
// ======================================================

const generateSlug = async (title: string, guid: string): Promise<string> => {
  const baseSlug =
    slugify(title, {
      lower: true,
      strict: true,
      trim: true,
    }).slice(0, 180) || 'soro-article';

  const existing = await BlogV2.exists({
    slug: baseSlug,
  });

  if (!existing) {
    return baseSlug;
  }

  const suffix = crypto
    .createHash('sha256')
    .update(guid)
    .digest('hex')
    .slice(0, 16);

  return `${baseSlug}-${suffix}`;
};

// ======================================================
// DUPLICATE ERROR DETECTION
// ======================================================

const isDuplicateError = (error: unknown): boolean => {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
};

// ======================================================
// SYNCHRONIZE SORO RSS
// ======================================================

export const syncSoroRss = async () => {
  if (syncInProgress) {
    console.log('[Soro] Synchronization already in progress.');

    return {
      imported: 0,
      skipped: 0,
      failed: 0,
      busy: true,
    };
  }

  syncInProgress = true;

  let imported = 0;
  let skipped = 0;
  let failed = 0;

  try {
    console.log('[Soro] Checking RSS feed.');

    const feed = await parser.parseURL(getSoroRssUrl());

    for (const item of feed.items ?? []) {
      try {
        const guid = typeof item.guid === 'string' ? item.guid.trim() : '';

        if (!guid || guid.length > 2048) {
          skipped++;
          continue;
        }

        const title =
          cleanText(item.title, MAX_TITLE_LENGTH) || 'Untitled Soro Article';

        // Prevent duplicate imports.
        const existing = await BlogV2.exists({
          $or: [
            { soroGuid: guid },
            {
              source: 'soro',
              title,
            },
          ],
        });

        if (existing) {
          skipped++;
          continue;
        }

        const rawContent =
          item['content:encoded'] || item.content || item.description || '';

        if (
          typeof rawContent !== 'string' ||
          rawContent.length > MAX_CONTENT_LENGTH
        ) {
          skipped++;
          continue;
        }

        const content = cleanSoroContent(rawContent);

        if (!content) {
          skipped++;
          continue;
        }

        const plainContent = cleanText(content, MAX_CONTENT_LENGTH);

        const excerpt =
          cleanText(item.contentSnippet, 300) ||
          cleanText(item.description, 300) ||
          plainContent.slice(0, 300) ||
          title.slice(0, 300);

        const image =
          extractImageUrl(item.enclosure) ||
          extractImageUrl(item['media:content']) ||
          extractImageUrl(item['media:thumbnail']);

        const slug = await generateSlug(title, guid);

        const readingTime = Math.max(
          1,
          Math.ceil(plainContent.split(/\s+/).filter(Boolean).length / 200),
        );

        await BlogV2.create({
          title,
          slug,
          excerpt,
          content,

          category: 'Culture',
          coverImage: image,
          author: 'Ajangbile Heritage',

          featured: false,

          // All imported articles remain drafts.
          published: false,

          source: 'soro',
          soroGuid: guid,

          readingTime,
        });

        imported++;
      } catch (error) {
        if (isDuplicateError(error)) {
          skipped++;
        } else {
          failed++;

          console.error('[Soro] An article could not be imported.');
        }
      }
    }

    console.log(
      `[Soro] Sync completed. Imported: ${imported}, Skipped: ${skipped}, Failed: ${failed}`,
    );

    return {
      imported,
      skipped,
      failed,
      busy: false,
    };
  } catch {
    console.error('[Soro] Unable to synchronize RSS feed.');

    throw new Error('Unable to synchronize Soro RSS feed.');
  } finally {
    syncInProgress = false;
  }
};
