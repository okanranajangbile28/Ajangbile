import multer, { FileFilterCallback } from 'multer';
import crypto from 'crypto';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { Request, RequestHandler } from 'express';

import AppError from '../utils/appError';
import catchAsync from '../utils/catchAsync';

// ======================================================
// SECURITY CONFIGURATION
// ======================================================

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_FILES = 4;
const MAX_INPUT_PIXELS = 20_000_000;
const MAX_IMAGE_DIMENSION = 2000;
const MAX_ACTIVE_UPLOADS = 2;

let activeUploads = 0;

const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

const allowedFormats = new Set(['jpeg', 'png', 'webp']);

const verifiedFiles = new WeakSet<Express.Multer.File>();

const trustedImageUrls = new WeakMap<Request, string[]>();

// ======================================================
// CLOUDINARY CONFIGURATION
// ======================================================

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

// ======================================================
// MULTER CONFIGURATION
// ======================================================

const storage = multer.memoryStorage();

const fileFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: FileFilterCallback,
) => {
  if (!allowedMimeTypes.has(file.mimetype)) {
    return cb(new AppError('Only JPEG, PNG and WebP images are allowed.', 400));
  }

  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,

  limits: {
    fileSize: MAX_FILE_SIZE,
    files: MAX_FILES,
    fields: 60,
    fieldSize: 256 * 1024,
    fieldNameSize: 100,
    parts: 64,
    headerPairs: 100,
  },
});

// ======================================================
// COLLECT UPLOADED FILES
// ======================================================

const getUploadedFiles = (req: Request): Express.Multer.File[] => {
  if (req.file) {
    return [req.file];
  }

  if (Array.isArray(req.files)) {
    return req.files;
  }

  if (req.files && typeof req.files === 'object') {
    return Object.values(req.files).flat();
  }

  return [];
};

// ======================================================
// VALIDATE AND RE-ENCODE IMAGE
// ======================================================

const validateImage = async (file: Express.Multer.File): Promise<void> => {
  if (verifiedFiles.has(file)) {
    return;
  }

  if (
    !Buffer.isBuffer(file.buffer) ||
    file.buffer.length === 0 ||
    file.buffer.length > MAX_FILE_SIZE
  ) {
    throw new AppError('Invalid image file size.', 400);
  }

  // Check the file signature before invoking the decoder.
  const buffer = file.buffer;

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  const isPng =
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

  const isWebp =
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    throw new AppError('Invalid image content.', 400);
  }

  try {
    const image = sharp(file.buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'warning',
      animated: false,
    });

    const metadata = await image.metadata();

    if (
      !metadata.format ||
      !allowedFormats.has(metadata.format) ||
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > MAX_INPUT_PIXELS ||
      (metadata.pages ?? 1) > 1
    ) {
      throw new Error('Unsupported image.');
    }

    const expectedMime =
      metadata.format === 'jpeg' ? 'image/jpeg' : `image/${metadata.format}`;

    if (file.mimetype !== expectedMime) {
      throw new Error('Image format mismatch.');
    }

    const pipeline = image.rotate().resize({
      width: MAX_IMAGE_DIMENSION,
      height: MAX_IMAGE_DIMENSION,
      fit: 'inside',
      withoutEnlargement: true,
    });

    let output: Buffer;

    if (metadata.format === 'png') {
      output = await pipeline.png({ compressionLevel: 6 }).toBuffer();
    } else if (metadata.format === 'webp') {
      output = await pipeline.webp({ quality: 90 }).toBuffer();
    } else {
      output = await pipeline.jpeg({ quality: 90 }).toBuffer();
    }

    if (output.length === 0 || output.length > MAX_FILE_SIZE) {
      throw new Error('Processed image exceeds size limit.');
    }

    file.buffer = output;
    file.size = output.length;
    file.mimetype = expectedMime;

    const extension = metadata.format === 'jpeg' ? 'jpg' : metadata.format;

    file.originalname = `image-${crypto.randomBytes(12).toString('hex')}.${extension}`;

    verifiedFiles.add(file);
  } catch {
    throw new AppError('Invalid, damaged or unsupported image.', 400);
  }
};

// ======================================================
// SECURE UPLOAD MIDDLEWARE
// ======================================================

const secureUpload = (middleware: RequestHandler): RequestHandler => {
  return (req, res, next) => {
    if (!req.is('multipart/form-data')) {
      return next();
    }

    if (activeUploads >= MAX_ACTIVE_UPLOADS) {
      return next(
        new AppError('Upload service is busy. Please try again shortly.', 503),
      );
    }

    activeUploads++;

    let released = false;

    const release = () => {
      if (released) {
        return;
      }

      released = true;
      activeUploads--;
    };

    res.once('finish', release);
    res.once('close', release);

    middleware(req, res, (error: unknown) => {
      if (error) {
        release();

        if (error instanceof multer.MulterError) {
          const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;

          return next(
            new AppError(
              error.code === 'LIMIT_FILE_SIZE'
                ? 'Each image must not exceed 5 MB.'
                : 'Upload limits exceeded or unexpected file field.',
              status,
            ),
          );
        }

        if (error instanceof AppError) {
          return next(error);
        }

        return next(new AppError('Invalid upload request.', 400));
      }

      const validateFiles = async () => {
        const files = getUploadedFiles(req);

        for (const file of files) {
          await validateImage(file);
        }
      };

      validateFiles()
        .then(() => next())
        .catch((validationError) => {
          release();
          next(validationError);
        });
    });
  };
};

// ======================================================
// EXISTING UPLOAD EXPORTS
// ======================================================

export const noUpload = () => secureUpload(upload.none());

export const uploadPhoto = () => secureUpload(upload.single('image'));

export const uploadReceipt = () => secureUpload(upload.single('receipt'));

export const uploadAnnouncementImage = () =>
  secureUpload(upload.single('announcementImage'));

export const multiplePhotos = (
  fields: {
    name: string;
    maxCount: number;
  }[],
) => secureUpload(upload.fields(fields));

export const multipleSinglePhotos = (field: {
  name: string;
  maxCount: number;
}) => secureUpload(upload.array(field.name, field.maxCount));

// ======================================================
// CLOUDINARY UPLOAD HELPER
// ======================================================

interface UploadedImage {
  publicId: string;
  secureUrl: string;
}

export type CloudinaryDeliveryType = 'upload' | 'authenticated';

export interface CloudUploadOptions {
  deliveryType?: CloudinaryDeliveryType;
}

const confidentialFolders = new Set([
  'bank-transfer-receipts',
  'consultation-receipts',
  'member-signups',
  'membership/application-fee-receipts',
  'membership/payment-receipts',
  'membership/passports',
  'membership/signatures',
  'ogboni-members',
  'users',
  'announcements',
  'iledi-ogboni-posts',
]);

const uploadImage = (
  file: Express.Multer.File,
  folder: string,
  deliveryType: CloudinaryDeliveryType,
): Promise<UploadedImage> =>
  new Promise((resolve, reject) => {
    const publicId =
      deliveryType === 'authenticated'
        ? `private-${folder.replace(/[^A-Za-z0-9]+/g, '-')}-${crypto
            .randomBytes(16)
            .toString('hex')}`
        : `upload-${crypto.randomBytes(16).toString('hex')}`;

    const stream = cloudinary.uploader.upload_stream(
      {
        folder,

        resource_type: 'image',

        type: deliveryType,

        ...(deliveryType === 'authenticated' ? { format: 'webp' } : {}),

        public_id: publicId,

        overwrite: false,

        unique_filename: true,

        timeout: 30_000,
      },

      (error, result) => {
        if (error || !result || !result.public_id || !result.secure_url) {
          return reject(new AppError('Image upload failed.', 502));
        }

        resolve({
          publicId: result.public_id,
          secureUrl: result.secure_url,
        });
      },
    );

    stream.on('error', () => {
      reject(new AppError('Image upload failed.', 502));
    });

    stream.end(file.buffer);
  });

// ======================================================
// CLOUDINARY UPLOAD MIDDLEWARE
// ======================================================

export const cloudUpload = (
  folder: string,
  options: CloudUploadOptions = {},
) =>
  catchAsync(async (req, _res, next) => {
    const deliveryType = options.deliveryType ?? 'upload';

    if (confidentialFolders.has(folder) && deliveryType !== 'authenticated') {
      return next(new AppError('Confidential uploads must be protected.', 500));
    }

    req.body = req.body || {};
    req.body.images = [];

    trustedImageUrls.set(req, []);

    const files = getUploadedFiles(req);

    if (!files.length) {
      return next();
    }

    const uploadedImages: UploadedImage[] = [];

    try {
      // Sequential processing reduces memory pressure.
      for (const file of files) {
        await validateImage(file);

        const result = await uploadImage(file, folder, deliveryType);

        uploadedImages.push(result);
      }

      const references = uploadedImages.map((image) =>
        deliveryType === 'authenticated' ? image.publicId : image.secureUrl,
      );

      trustedImageUrls.set(req, references);

      req.body.images = [...references];

      next();
    } catch {
      // Remove images successfully uploaded before failure.
      for (const image of uploadedImages) {
        try {
          await cloudinary.uploader.destroy(image.publicId, {
            resource_type: 'image',
            type: deliveryType,
            invalidate: true,
          });
        } catch {
          console.error('Failed to clean up an incomplete image upload.');
        }
      }

      req.body.images = [];
      trustedImageUrls.set(req, []);

      return next(new AppError('Unable to complete image upload.', 502));
    }
  });

// ======================================================
// PROCESS VERIFIED IMAGE URLS
// ======================================================

export const processMultipleImages = catchAsync(async (req, _res, next) => {
  req.body = req.body || {};

  req.body.images = [...(trustedImageUrls.get(req) ?? [])];

  next();
});
