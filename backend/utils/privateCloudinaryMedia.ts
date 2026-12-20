import jwt, { JwtPayload } from 'jsonwebtoken';
import { Request, RequestHandler, Response } from 'express';
import { v2 as cloudinary } from 'cloudinary';
import AppError from './appError';

const PRIVATE_MEDIA_TTL_SECONDS = 60 * 60;
const UPLOAD_TOKEN_TTL_SECONDS = 20 * 60;

const privateAssetPrefixes = [
  'bank-transfer-receipts/',
  'consultation-receipts/',
  'member-signups/',
  'membership/application-fee-receipts/',
  'membership/payment-receipts/',
  'membership/passports/',
  'membership/signatures/',
  'ogboni-members/',
  'users/',
  'announcements/',
  'iledi-ogboni-posts/',
  'private-legacy/',
];

const privateAssetIdMarkers = [
  'private-bank-transfer-receipts-',
  'private-consultation-receipts-',
  'private-member-signups-',
  'private-membership-application-fee-receipts-',
  'private-membership-payment-receipts-',
  'private-membership-passports-',
  'private-membership-signatures-',
  'private-ogboni-members-',
  'private-users-',
  'private-announcements-',
  'private-iledi-ogboni-posts-',
];

const uploadTokenPrefixes = {
  'initiation-transfer-receipt': {
    folder: 'membership/payment-receipts/',
    marker: 'private-membership-payment-receipts-',
  },
  'order-transfer-receipt': {
    folder: 'bank-transfer-receipts/',
    marker: 'private-bank-transfer-receipts-',
  },
} as const;

export type PrivateUploadPurpose = keyof typeof uploadTokenPrefixes;

const privateMediaFields = [
  { field: 'image', publicIdField: 'imagePublicId' },
  { field: 'photo', publicIdField: 'photoPublicId' },
  { field: 'signature', publicIdField: 'signaturePublicId' },
  {
    field: 'applicationFeeBankTransferReceipt',
    publicIdField: 'applicationFeeBankTransferReceiptPublicId',
  },
  {
    field: 'bankTransferReceipt',
    publicIdField: 'bankTransferReceiptPublicId',
  },
] as const;

const legacyImageFormats = new Set([
  'avif',
  'bmp',
  'gif',
  'heic',
  'heif',
  'jpg',
  'png',
  'tif',
  'tiff',
  'webp',
]);

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new AppError('Protected media authorization is unavailable.', 503);
  }

  return secret;
};

const configureCloudinary = (): void => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloudName || !apiKey || !apiSecret) {
    throw new AppError('Protected media delivery is unavailable.', 503);
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
};

export const isPrivateCloudinaryPublicId = (
  value: unknown,
): value is string =>
  typeof value === 'string' &&
  value.length <= 512 &&
  !value.includes('..') &&
  !value.startsWith('/') &&
  /^[A-Za-z0-9_./-]+$/.test(value) &&
  (privateAssetPrefixes.some((prefix) => value.startsWith(prefix)) ||
    value
      .split('/')
      .some((segment) =>
        privateAssetIdMarkers.some((marker) => segment.startsWith(marker)),
      ));

export const createPrivateMediaDeliveryUrl = (
  publicId: string,
  expiresAt = Math.floor(Date.now() / 1000) + PRIVATE_MEDIA_TTL_SECONDS,
): string => {
  if (!isPrivateCloudinaryPublicId(publicId)) {
    throw new AppError('Protected media reference is invalid.', 400);
  }

  configureCloudinary();

  const legacyFormat = publicId.startsWith('private-legacy/')
    ? publicId.split('/')[1]
    : undefined;

  if (
    publicId.startsWith('private-legacy/') &&
    (!legacyFormat ||
      !legacyImageFormats.has(legacyFormat) ||
      !/^private-legacy\/[a-z0-9]+\/[a-f0-9]{64}$/.test(publicId))
  ) {
    throw new AppError('Protected media format is invalid.', 400);
  }

  return cloudinary.utils.private_download_url(publicId, legacyFormat || 'webp', {
    resource_type: 'image',
    type: 'authenticated',
    expires_at: expiresAt,
  });
};

export const resolvePrivateMediaReference = (value: unknown): string => {
  if (isPrivateCloudinaryPublicId(value)) {
    return createPrivateMediaDeliveryUrl(value);
  }

  // Keep administrator access to legacy public assets until an approved
  // migration changes their delivery type. These URLs are never returned by
  // public submission responses.
  return typeof value === 'string' && /^https:\/\/res\.cloudinary\.com\//i.test(value)
    ? value
    : '';
};

export const createPrivateUploadToken = (
  publicId: string,
  purpose: PrivateUploadPurpose,
): string => {
  const prefixes = uploadTokenPrefixes[purpose];

  if (
    !prefixes ||
    !isPrivateCloudinaryPublicId(publicId) ||
    !(publicId.startsWith(prefixes.folder) || publicId.split('/').some((part) => part.startsWith(prefixes.marker)))
  ) {
    throw new AppError('Receipt upload authorization is invalid.', 400);
  }

  return jwt.sign(
    {
      tokenType: 'private-media-upload',
      purpose,
      publicId,
    },
    getJwtSecret(),
    {
      algorithm: 'HS256',
      expiresIn: UPLOAD_TOKEN_TTL_SECONDS,
    },
  );
};

export const verifyPrivateUploadToken = (
  token: unknown,
  purpose: PrivateUploadPurpose,
  nowSeconds = Math.floor(Date.now() / 1000),
): string => {
  if (typeof token !== 'string' || token.length > 4096) {
    throw new AppError('Receipt authorization is invalid or expired. Upload the receipt again.', 400);
  }

  let decoded: JwtPayload;

  try {
    const payload = jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
      clockTimestamp: nowSeconds,
    });

    if (typeof payload === 'string') {
      throw new Error('Invalid token payload.');
    }

    decoded = payload;
  } catch {
    throw new AppError('Receipt authorization is invalid or expired. Upload the receipt again.', 400);
  }

  const publicId = decoded.publicId;
  const prefixes = uploadTokenPrefixes[purpose];

  if (
    decoded.tokenType !== 'private-media-upload' ||
    decoded.purpose !== purpose ||
    !prefixes ||
    !isPrivateCloudinaryPublicId(publicId) ||
    !(publicId.startsWith(prefixes.folder) || publicId.split('/').some((part) => part.startsWith(prefixes.marker)))
  ) {
    throw new AppError('Receipt authorization is invalid or expired. Upload the receipt again.', 400);
  }

  return publicId;
};

const serializeWithPrivateMedia = async (value: unknown): Promise<unknown> => {
  if (Array.isArray(value)) {
    return Promise.all(value.map(serializeWithPrivateMedia));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  const serialized =
    typeof (value as { toJSON?: () => unknown }).toJSON === 'function'
      ? (value as { toJSON: () => unknown }).toJSON()
      : value;

  if (!serialized || typeof serialized !== 'object' || Array.isArray(serialized)) {
    return serializeWithPrivateMedia(serialized);
  }

  const result: Record<string, unknown> = { ...(serialized as object) };

  for (const { field, publicIdField } of privateMediaFields) {
    const publicId = result[publicIdField];
    const reference = isPrivateCloudinaryPublicId(publicId)
      ? publicId
      : result[field];

    if (isPrivateCloudinaryPublicId(reference)) {
      try {
        result[field] = createPrivateMediaDeliveryUrl(reference);
      } catch {
        // Preserve the surrounding admin response if media signing is
        // temporarily unavailable, while never exposing the internal ID.
        result[field] = '';
      }
    }

    delete result[publicIdField];
  }

  // Internal Cloudinary identifiers are not part of the browser API contract.
  for (const key of Object.keys(result)) {
    if (key.endsWith('PublicId')) {
      delete result[key];
      continue;
    }

    result[key] = await serializeWithPrivateMedia(result[key]);
  }

  return result;
};

export const securePrivateMediaPayload = serializeWithPrivateMedia;

const installPrivateMediaResponse = (res: Response, next: (error?: unknown) => void) => {
  res.set('Cache-Control', 'private, no-store, max-age=0');

  const sendJson = res.json.bind(res);

  res.json = ((body: unknown) => {
    void securePrivateMediaPayload(body)
      .then((safeBody) => {
        if (!res.headersSent) {
          sendJson(safeBody);
        }
      })
      .catch(next);

    return res;
  }) as Response['json'];
};

export const secureAdminMediaResponse: RequestHandler = (req, res, next) => {
  if (!req.user || !['admin', 'developer'].includes(req.user.role)) {
    return next(new AppError('Administrator permission required.', 403));
  }

  installPrivateMediaResponse(res, next);
  next();
};

export const secureAuthenticatedUserMediaResponse: RequestHandler = (
  req,
  res,
  next,
) => {
  if (!req.user) {
    return next(new AppError('Authentication required.', 401));
  }

  installPrivateMediaResponse(res, next);
  next();
};

export const secureApprovedMemberMediaResponse: RequestHandler = (
  req: Request,
  res: Response,
  next,
) => {
  if (!req.ogboniMember || req.ogboniMember.approved !== true) {
    return next(new AppError('Approved member access required.', 403));
  }

  installPrivateMediaResponse(res, next);
  next();
};
