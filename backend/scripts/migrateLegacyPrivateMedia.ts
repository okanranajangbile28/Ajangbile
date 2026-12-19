import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import mongoose, { Model } from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';

import MembershipApplication from '../models/membershipApplicationModel';
import MemberSignupRequest from '../models/memberSignupRequest';
import OgboniMember from '../models/OgboniMember';
import Order from '../models/orderModel';
import Consultation from '../models/consultationModel';
import User from '../models/userModel';
import Product from '../models/productsModel';
import Blog from '../models/blogModel';
import BlogV2 from '../models/BlogV2';
import Announcement from '../models/announcementModel';
import OgboniBlog from '../models/OgboniBlog';
import Testimonial from '../models/Testimonials';
import IlediOgboniPost from '../models/IlediOgboniPost';

const APPROVAL_PHRASE = 'I_APPROVE_PRIVATE_MEDIA_MIGRATION';
const allowedFormats = new Set([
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

const confidentialAssetFolderPrefixes = [
  'bank-transfer-receipts',
  'consultation-receipts',
  'member-signups',
  'membership/application-fee-receipts',
  'membership/payment-receipts',
  'membership/passports',
  'membership/signatures',
  'ogboni-members',
  'private-legacy',
];

const confidentialAssetPublicIdPrefixes = [
  'private-bank-transfer-receipts-',
  'private-consultation-receipts-',
  'private-member-signups-',
  'private-membership-application-fee-receipts-',
  'private-membership-payment-receipts-',
  'private-membership-passports-',
  'private-membership-signatures-',
  'private-ogboni-members-',
];

export const normalizeCloudinaryImageFormat = (
  value: unknown,
): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const normalized = value.toLowerCase() === 'jpeg' ? 'jpg' : value.toLowerCase();
  return allowedFormats.has(normalized) ? normalized : undefined;
};

export const isConfidentialCloudinaryAsset = (value: unknown): boolean => {
  if (!value || typeof value !== 'object') return false;
  const asset = value as {
    asset_folder?: unknown;
    folder?: unknown;
    public_id?: unknown;
  };
  const paths = [asset.asset_folder, asset.folder, asset.public_id]
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.replace(/^\/+|\/+$/g, '').toLowerCase());
  const publicId =
    typeof asset.public_id === 'string' ? asset.public_id.toLowerCase() : '';

  return (
    confidentialAssetPublicIdPrefixes.some((prefix) =>
      publicId.startsWith(prefix),
    ) ||
    confidentialAssetFolderPrefixes.some((prefix) =>
      paths.some((item) => item === prefix || item.startsWith(`${prefix}/`)),
    )
  );
};

export interface ParsedLegacyCloudinaryAsset {
  cloudName: string;
  publicId: string;
  format: string;
}

export const parseLegacyCloudinaryImageUrl = (
  value: unknown,
  expectedCloudName: string,
): ParsedLegacyCloudinaryAsset | undefined => {
  if (typeof value !== 'string' || value.length > 4096) return undefined;

  try {
    const url = new URL(value);
    const parts = url.pathname.split('/').filter(Boolean);

    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      url.username ||
      url.password ||
      url.port ||
      parts[0] !== expectedCloudName ||
      parts[1] !== 'image' ||
      parts[2] !== 'upload'
    ) {
      return undefined;
    }

    const assetParts = parts.slice(3);
    const versionIndex = assetParts.findIndex((part) => /^v\d+$/.test(part));

    // Cloudinary's SDK upload response includes a version segment. Requiring
    // it prevents transformation paths from being mistaken for public IDs.
    if (versionIndex < 0) return undefined;

    const fileParts = assetParts.slice(versionIndex + 1);
    const finalPart = fileParts[fileParts.length - 1];
    const extension = finalPart?.match(/\.([a-z0-9]{1,10})$/i)?.[1]?.toLowerCase();

    if (!extension) return undefined;

    const format = extension === 'jpeg' ? 'jpg' : extension;
    const lastPart = finalPart.slice(0, -(extension.length + 1));
    const publicId = [...fileParts.slice(0, -1), lastPart].join('/');

    if (
      !allowedFormats.has(format) ||
      !publicId ||
      publicId.length > 512 ||
      publicId.includes('..') ||
      !/^[A-Za-z0-9_./-]+$/.test(publicId)
    ) {
      return undefined;
    }

    return { cloudName: expectedCloudName, publicId, format };
  } catch {
    return undefined;
  }
};

export const createLegacyPrivateTargetPublicId = (
  cloudName: string,
  publicId: string,
  format: string,
): string => {
  if (
    !allowedFormats.has(format) ||
    !/^[A-Za-z0-9_-]+$/.test(cloudName) ||
    !publicId ||
    publicId.length > 512 ||
    publicId.includes('..') ||
    !/^[A-Za-z0-9_./-]+$/.test(publicId)
  ) {
    throw new Error('Unsupported Cloudinary image format.');
  }

  const digest = crypto
    .createHash('sha256')
    .update(`${cloudName}\0image\0${publicId}`)
    .digest('hex');

  return `private-legacy/${format}/${digest}`;
};

interface MediaField {
  name: string;
  memberSignupOnly?: boolean;
  publicIdField?: string;
}

interface ConfidentialCollection {
  name: string;
  model: Model<any>;
  fields: MediaField[];
}

const confidentialCollections: ConfidentialCollection[] = [
  {
    name: 'MembershipApplication',
    model: MembershipApplication,
    fields: [
      { name: 'photo' },
      { name: 'signature' },
      {
        name: 'applicationFeeBankTransferReceipt',
        publicIdField: 'applicationFeeBankTransferReceiptPublicId',
      },
      {
        name: 'bankTransferReceipt',
        publicIdField: 'bankTransferReceiptPublicId',
      },
    ],
  },
  { name: 'MemberSignupRequest', model: MemberSignupRequest, fields: [{ name: 'photo' }] },
  { name: 'OgboniMember', model: OgboniMember, fields: [{ name: 'photo' }] },
  { name: 'Order', model: Order, fields: [{ name: 'bankTransferReceipt' }] },
  {
    name: 'Consultation',
    model: Consultation,
    fields: [
      {
        name: 'bankTransferReceipt',
        publicIdField: 'bankTransferReceiptPublicId',
      },
    ],
  },
  {
    name: 'User',
    model: User,
    // Account photos outside the member-signup flow are intentionally public.
    fields: [{ name: 'photo', memberSignupOnly: true }],
  },
];

interface MigrationReference {
  collection: ConfidentialCollection;
  documentId: mongoose.Types.ObjectId;
  field: string;
  originalValue: string;
  publicIdField?: string;
  originalPublicIdExists?: boolean;
  originalPublicIdValue?: unknown;
}

interface MigrationAsset extends ParsedLegacyCloudinaryAsset {
  targetPublicId: string;
  references: MigrationReference[];
  legacyPublicUrls: string[];
  conflictingPublicReferences: number;
  formatConflict: boolean;
  publicIdConflict: boolean;
}

export const buildConfidentialFolderMigrationCandidate = (
  cloudName: string,
  value: unknown,
  alsoUsedByPublicContent: boolean,
): MigrationAsset | undefined => {
  if (!isConfidentialCloudinaryAsset(value) || !value || typeof value !== 'object') {
    return undefined;
  }

  const asset = value as {
    public_id?: unknown;
    format?: unknown;
    secure_url?: unknown;
  };
  const publicId = asset.public_id;
  const format = normalizeCloudinaryImageFormat(asset.format);

  if (
    typeof publicId !== 'string' ||
    !publicId ||
    publicId.length > 512 ||
    publicId.includes('..') ||
    !/^[A-Za-z0-9_./-]+$/.test(publicId) ||
    !format
  ) {
    return undefined;
  }

  const legacyPublicUrl =
    typeof asset.secure_url === 'string'
      ? asset.secure_url
      : `https://res.cloudinary.com/${cloudName}/image/upload/${publicId}.${format}`;

  return {
    cloudName,
    publicId,
    format,
    targetPublicId: createLegacyPrivateTargetPublicId(
      cloudName,
      publicId,
      format,
    ),
    references: [],
    legacyPublicUrls: [legacyPublicUrl],
    conflictingPublicReferences: alsoUsedByPublicContent ? 1 : 0,
    formatConflict: false,
    publicIdConflict: false,
  };
};

export const buildMigrationReferenceFilter = (
  reference: Pick<
    MigrationReference,
    | 'documentId'
    | 'field'
    | 'originalValue'
    | 'publicIdField'
    | 'originalPublicIdExists'
    | 'originalPublicIdValue'
  >,
): Record<string, unknown> => {
  const filter: Record<string, unknown> = {
    _id: reference.documentId,
    [reference.field]: reference.originalValue,
  };

  if (reference.publicIdField) {
    filter[reference.publicIdField] = reference.originalPublicIdExists
      ? reference.originalPublicIdValue
      : { $exists: false };
  }

  return filter;
};

export const buildMigrationReferenceUpdate = (
  reference: Pick<MigrationReference, 'field' | 'publicIdField'>,
  targetPublicId: string,
): { $set: Record<string, string> } => ({
  $set: {
    [reference.field]: targetPublicId,
    ...(reference.publicIdField
      ? { [reference.publicIdField]: targetPublicId }
      : {}),
  },
});

export const hasCompatibleCompanionPublicId = (
  companionPublicId: unknown,
  sourcePublicId: string,
): boolean =>
  companionPublicId === undefined ||
  companionPublicId === null ||
  companionPublicId === '' ||
  (typeof companionPublicId === 'string' && companionPublicId === sourcePublicId);

const isMemberSignupReference = (value: string): boolean =>
  /(?:^|\/)member-signups\//i.test(value) ||
  /(?:^|\/)private-member-signups-/i.test(value);

const cloudinaryUrlsInText = (value: string): string[] =>
  value.match(/https:\/\/res\.cloudinary\.com\/[^\s"'<>]+/gi) ?? [];

const publicReferenceCollections: Array<{
  model: Model<any>;
  fields: string[];
  includeUserPhotos?: boolean;
}> = [
  { model: Product, fields: ['images'] },
  { model: Blog, fields: ['thumbnail', 'content'] },
  { model: BlogV2, fields: ['coverImage', 'content'] },
  { model: Announcement, fields: ['image', 'message'] },
  { model: OgboniBlog, fields: ['coverImage', 'content'] },
  { model: Testimonial, fields: ['authorImage'] },
  { model: IlediOgboniPost, fields: ['image', 'content'] },
  { model: Order, fields: ['orderItems.image'] },
  { model: User, fields: ['photo'], includeUserPhotos: true },
];

const collectTextLeaves = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(collectTextLeaves);
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).flatMap(collectTextLeaves);
  }
  return [];
};

const getValueAtPath = (value: unknown, pathParts: string[]): unknown => {
  if (pathParts.length === 0) return value;
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      const child = getValueAtPath(item, pathParts);
      return Array.isArray(child) ? child : [child];
    });
  }
  if (!value || typeof value !== 'object') return undefined;
  return getValueAtPath(
    (value as Record<string, unknown>)[pathParts[0]],
    pathParts.slice(1),
  );
};

const collectConfidentialReferences = async (
  cloudName: string,
): Promise<{
  assets: Map<string, MigrationAsset>;
  unsupportedReferences: number;
  alreadyProtectedReferences: number;
  publicReferencesScanned: number;
  confidentialFolderPublicImageAssets: number;
  unreferencedConfidentialAssets: number;
  unreferencedAssetsAlsoUsedByPublicContent: number;
  unsupportedConfidentialFolderAssets: number;
  alreadyProtectedConfidentialAssets: number;
}> => {
  const assets = new Map<string, MigrationAsset>();
  const publicReferenceIds = new Set<string>();
  let unsupportedReferences = 0;
  let alreadyProtectedReferences = 0;

  for (const collection of confidentialCollections) {
    for (const fieldSpec of collection.fields) {
      const cursor = collection.model.collection.find(
        { [fieldSpec.name]: { $type: 'string', $ne: '' } },
        {
          projection: {
            _id: 1,
            [fieldSpec.name]: 1,
            ...(fieldSpec.publicIdField ? { [fieldSpec.publicIdField]: 1 } : {}),
          },
        },
      );

      for await (const document of cursor) {
        const originalValue = document[fieldSpec.name];
        if (typeof originalValue !== 'string') continue;

        if (
          fieldSpec.memberSignupOnly &&
          !isMemberSignupReference(originalValue)
        ) {
          continue;
        }

        const parsed = parseLegacyCloudinaryImageUrl(originalValue, cloudName);
        if (!parsed) {
          if (
            /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/(?:private|authenticated)\//i.test(
              originalValue,
            )
          ) {
            alreadyProtectedReferences++;
          } else if (/^https:\/\/res\.cloudinary\.com\//i.test(originalValue)) {
            unsupportedReferences++;
          }
          continue;
        }

        const current = assets.get(parsed.publicId) ?? {
          ...parsed,
          targetPublicId: createLegacyPrivateTargetPublicId(
            cloudName,
            parsed.publicId,
            parsed.format,
          ),
          references: [],
          legacyPublicUrls: [],
          conflictingPublicReferences: 0,
          formatConflict: false,
          publicIdConflict: false,
        };

        // Refuse ambiguous content when the same source is referenced with
        // different formats. Include every reference so apply mode never
        // renames an asset while leaving a differently formatted URL behind.
        if (current.format !== parsed.format) {
          unsupportedReferences++;
          current.formatConflict = true;
        }

        const originalPublicIdValue = fieldSpec.publicIdField
          ? document[fieldSpec.publicIdField]
          : undefined;
        if (!hasCompatibleCompanionPublicId(originalPublicIdValue, parsed.publicId)) {
          unsupportedReferences++;
          current.publicIdConflict = true;
        }

        current.references.push({
          collection,
          documentId: document._id as mongoose.Types.ObjectId,
          field: fieldSpec.name,
          originalValue,
          ...(fieldSpec.publicIdField
            ? {
                publicIdField: fieldSpec.publicIdField,
                originalPublicIdExists: Object.prototype.hasOwnProperty.call(
                  document,
                  fieldSpec.publicIdField,
                ),
                originalPublicIdValue,
              }
            : {}),
        });
        if (!current.legacyPublicUrls.includes(originalValue)) {
          current.legacyPublicUrls.push(originalValue);
        }
        assets.set(parsed.publicId, current);
      }
    }
  }

  let publicReferencesScanned = 0;

  for (const definition of publicReferenceCollections) {
    const projection = Object.fromEntries(
      definition.fields.map((field) => [field, 1]),
    );
    const cursor = definition.model.collection.find({}, { projection });

    for await (const document of cursor) {
      for (const field of definition.fields) {
        const value = getValueAtPath(document, field.split('.'));

        for (const text of collectTextLeaves(value)) {
          const urls = /^https:\/\//i.test(text)
            ? [text, ...cloudinaryUrlsInText(text).filter((url) => url !== text)]
            : cloudinaryUrlsInText(text);

          for (const url of urls) {
            const parsed = parseLegacyCloudinaryImageUrl(url, cloudName);
            if (!parsed) continue;
            if (
              definition.includeUserPhotos &&
              isMemberSignupReference(url)
            ) {
              continue;
            }

            publicReferencesScanned++;
            publicReferenceIds.add(parsed.publicId);
            const confidentialAsset = assets.get(parsed.publicId);
            if (confidentialAsset) {
              confidentialAsset.conflictingPublicReferences++;
            }
          }
        }
      }
    }
  }

  let confidentialFolderPublicImageAssets = 0;
  let unsupportedConfidentialFolderAssets = 0;
  let alreadyProtectedConfidentialAssets = 0;

  for (const resourceType of ['image', 'raw', 'video'] as const) {
    const deliveryTypes =
      resourceType === 'image'
        ? (['upload', 'authenticated', 'private'] as const)
        : (['upload'] as const);

    for (const deliveryType of deliveryTypes) {
      let nextCursor: string | undefined;
      let pages = 0;

      do {
        const page = await cloudinary.api.resources({
          resource_type: resourceType,
          type: deliveryType,
          max_results: 500,
          ...(nextCursor ? { next_cursor: nextCursor } : {}),
        });
        pages++;
        if (pages > 200) {
          throw new Error('Cloudinary confidential media inventory exceeded its pagination limit.');
        }

        for (const cloudinaryAsset of page.resources ?? []) {
          if (!isConfidentialCloudinaryAsset(cloudinaryAsset)) continue;

          if (deliveryType !== 'upload') {
            alreadyProtectedConfidentialAssets++;
            continue;
          }

          if (resourceType !== 'image') {
            unsupportedConfidentialFolderAssets++;
            continue;
          }

          confidentialFolderPublicImageAssets++;
          const candidate = buildConfidentialFolderMigrationCandidate(
            cloudName,
            cloudinaryAsset,
            publicReferenceIds.has(cloudinaryAsset.public_id),
          );

          if (!candidate) {
            unsupportedConfidentialFolderAssets++;
            continue;
          }

          const current = assets.get(candidate.publicId);
          if (current) {
            if (current.format !== candidate.format) {
              current.formatConflict = true;
              unsupportedReferences++;
            }
            for (const legacyPublicUrl of candidate.legacyPublicUrls) {
              if (!current.legacyPublicUrls.includes(legacyPublicUrl)) {
                current.legacyPublicUrls.push(legacyPublicUrl);
              }
            }
            continue;
          }

          assets.set(candidate.publicId, candidate);
        }

        nextCursor = page.next_cursor || undefined;
      } while (nextCursor);
    }
  }

  const unreferencedAssets = [...assets.values()].filter(
    (asset) => asset.references.length === 0,
  );

  return {
    assets,
    unsupportedReferences,
    alreadyProtectedReferences,
    publicReferencesScanned,
    confidentialFolderPublicImageAssets,
    unreferencedConfidentialAssets: unreferencedAssets.filter(
      (asset) => asset.conflictingPublicReferences === 0,
    ).length,
    unreferencedAssetsAlsoUsedByPublicContent: unreferencedAssets.filter(
      (asset) => asset.conflictingPublicReferences > 0,
    ).length,
    unsupportedConfidentialFolderAssets,
    alreadyProtectedConfidentialAssets,
  };
};

interface MigrationJournalEntry {
  sourcePublicId: string;
  targetPublicId: string;
  format: string;
  assetId?: string;
  referenceCount?: number;
  unreferencedCandidate?: boolean;
  originalPublicUrls?: string[];
  status: 'planned' | 'cloudinary-protected' | 'complete' | 'rolled-back';
}

interface MigrationJournal {
  version: 1;
  cloudName: string;
  entries: MigrationJournalEntry[];
}

const getDatabaseUri = (): string => {
  const database = process.env.DATABASE?.trim();

  if (!database) throw new Error('DATABASE is required.');
  if (!database.includes('<PASSWORD>')) return database;

  const password = process.env.DATABASE_PASSWORD;
  if (!password) throw new Error('DATABASE_PASSWORD is required for this URI format.');
  return database.replace('<PASSWORD>', encodeURIComponent(password));
};

const getCloudName = (): string => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();

  if (!cloudName) throw new Error('CLOUDINARY_CLOUD_NAME is required.');
  return cloudName;
};

const configureCloudinary = (): void => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloudName || !apiKey || !apiSecret) throw new Error('Cloudinary credentials are required.');

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
};

const getRequiredJournalPath = (): string => {
  const journalPath = process.env.PRIVATE_MEDIA_MIGRATION_JOURNAL?.trim();
  if (!journalPath || !path.isAbsolute(journalPath)) {
    throw new Error(
      'PRIVATE_MEDIA_MIGRATION_JOURNAL must be an absolute path.',
    );
  }

  return journalPath;
};

const saveJournal = (journalPath: string, journal: MigrationJournal): void => {
  const temporaryPath = `${journalPath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  let fileDescriptor: number | undefined;

  try {
    fileDescriptor = fs.openSync(temporaryPath, 'wx', 0o600);
    fs.writeFileSync(fileDescriptor, `${JSON.stringify(journal, null, 2)}\n`, 'utf8');
    fs.fsyncSync(fileDescriptor);
    const completedFileDescriptor = fileDescriptor;
    fileDescriptor = undefined;
    fs.closeSync(completedFileDescriptor);
    fs.renameSync(temporaryPath, journalPath);

    // Windows does not allow opening a directory handle for fsync through
    // Node.js. On POSIX, persist the rename in the parent directory as well.
    if (process.platform !== 'win32') {
      const directoryDescriptor = fs.openSync(path.dirname(journalPath), 'r');
      try {
        fs.fsyncSync(directoryDescriptor);
      } finally {
        fs.closeSync(directoryDescriptor);
      }
    }
  } catch (error) {
    if (fileDescriptor !== undefined) {
      try {
        fs.closeSync(fileDescriptor);
      } catch {
        // Preserve the original journal-write failure.
      }
    }
    if (fs.existsSync(temporaryPath)) {
      try {
        fs.unlinkSync(temporaryPath);
      } catch {
        // A leftover random temporary file does not replace the journal.
      }
    }
    throw error;
  }
};

const readJournal = (journalPath: string, cloudName: string): MigrationJournal => {
  if (!fs.existsSync(journalPath)) {
    return { version: 1, cloudName, entries: [] };
  }

  const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as MigrationJournal;
  if (journal.version !== 1 || journal.cloudName !== cloudName || !Array.isArray(journal.entries)) {
    throw new Error('Migration journal does not match this Cloudinary environment.');
  }

  return journal;
};

const isCloudinaryNotFound = (error: unknown): boolean => {
  const candidate = error as { http_code?: number; statusCode?: number } | undefined;
  return candidate?.http_code === 404 || candidate?.statusCode === 404;
};

const getCloudinaryAsset = async (
  publicId: string,
  type: 'upload' | 'authenticated',
): Promise<any | undefined> => {
  try {
    return await cloudinary.api.resource(publicId, {
      resource_type: 'image',
      type,
    });
  } catch (error) {
    if (isCloudinaryNotFound(error)) return undefined;
    throw error;
  }
};

const publicUrlForAsset = (
  cloudName: string,
  sourcePublicId: string,
  format: string,
): string =>
  `https://res.cloudinary.com/${cloudName}/image/upload/${sourcePublicId}.${format}`;

const applyMigration = async (
  cloudName: string,
  assets: Map<string, MigrationAsset>,
  journalPath: string,
): Promise<{ migratedAssets: number; updatedReferences: number; skippedConflicts: number }> => {
  const journal = readJournal(journalPath, cloudName);
  let migratedAssets = 0;
  let updatedReferences = 0;
  let skippedConflicts = 0;

  for (const asset of assets.values()) {
    if (
      asset.conflictingPublicReferences > 0 ||
      asset.formatConflict ||
      asset.publicIdConflict
    ) {
      const pendingEntry = journal.entries.find(
        (item) => item.sourcePublicId === asset.publicId,
      );
      if (
        pendingEntry &&
        (pendingEntry.status === 'planned' ||
          pendingEntry.status === 'cloudinary-protected')
      ) {
        throw new Error('A journaled asset now conflicts with public content. Stop for review.');
      }
      skippedConflicts++;
      continue;
    }

    let entry = journal.entries.find(
      (item) => item.sourcePublicId === asset.publicId,
    );

    if (!entry) {
      entry = {
        sourcePublicId: asset.publicId,
        targetPublicId: asset.targetPublicId,
        format: asset.format,
        referenceCount: asset.references.length,
        unreferencedCandidate: asset.references.length === 0,
        originalPublicUrls: [...new Set(asset.legacyPublicUrls)],
        status: 'planned',
      };
      journal.entries.push(entry);
      saveJournal(journalPath, journal);
    }

    if (
      entry.targetPublicId !== asset.targetPublicId ||
      entry.format !== asset.format
    ) {
      throw new Error('Migration journal contains an inconsistent asset mapping.');
    }

    entry.referenceCount = asset.references.length;
    entry.unreferencedCandidate = asset.references.length === 0;
    entry.originalPublicUrls = [
      ...new Set([...(entry.originalPublicUrls ?? []), ...asset.legacyPublicUrls]),
    ];

    let targetAsset = await getCloudinaryAsset(entry.targetPublicId, 'authenticated');
    let sourceAsset = await getCloudinaryAsset(entry.sourcePublicId, 'upload');

    if (!targetAsset && sourceAsset) {
      await cloudinary.uploader.rename(
        entry.sourcePublicId,
        entry.targetPublicId,
        {
          resource_type: 'image',
          type: 'upload',
          to_type: 'authenticated',
          overwrite: false,
          invalidate: true,
        },
      );

      targetAsset = await getCloudinaryAsset(entry.targetPublicId, 'authenticated');
      sourceAsset = await getCloudinaryAsset(entry.sourcePublicId, 'upload');
    }

    if (!targetAsset || targetAsset.type !== 'authenticated') {
      throw new Error('Cloudinary migration could not verify the protected asset.');
    }

    if (sourceAsset && sourceAsset.asset_id !== targetAsset.asset_id) {
      throw new Error('Cloudinary target does not match the expected source asset.');
    }

    if (entry.assetId && targetAsset.asset_id !== entry.assetId) {
      throw new Error('Cloudinary asset identity changed during migration.');
    }

    entry.assetId = targetAsset.asset_id;
    entry.status = 'cloudinary-protected';
    saveJournal(journalPath, journal);

    for (const reference of asset.references) {
      const result = await reference.collection.model.collection.updateOne(
        buildMigrationReferenceFilter(reference),
        buildMigrationReferenceUpdate(reference, entry.targetPublicId),
      );

      if (result.matchedCount > 0) {
        updatedReferences++;
        continue;
      }

      const latest = await reference.collection.model.collection.findOne(
        { _id: reference.documentId },
        {
          projection: {
            [reference.field]: 1,
            ...(reference.publicIdField ? { [reference.publicIdField]: 1 } : {}),
          },
        },
      );

      if (
        latest?.[reference.field] === entry.targetPublicId &&
        (!reference.publicIdField ||
          latest?.[reference.publicIdField] === entry.targetPublicId)
      ) {
        continue;
      }
      throw new Error('A document changed during migration. Resume after review.');
    }

    entry.status = 'complete';
    migratedAssets++;
    saveJournal(journalPath, journal);
  }

  for (const entry of journal.entries) {
    if (
      (entry.status !== 'planned' && entry.status !== 'cloudinary-protected') ||
      assets.has(entry.sourcePublicId)
    ) {
      continue;
    }

    const sourceAsset = await getCloudinaryAsset(entry.sourcePublicId, 'upload');
    const targetAsset = await getCloudinaryAsset(
      entry.targetPublicId,
      'authenticated',
    );

    if (sourceAsset && targetAsset) {
      throw new Error('Both source and target assets exist for a pending journal entry. Stop for review.');
    }

    if (sourceAsset && !targetAsset) {
      throw new Error('A pending journal source is public but absent from the current inventory. Stop for review.');
    }

    if (!sourceAsset && !targetAsset) {
      throw new Error('Neither source nor target asset exists for a pending journal entry. Stop for review.');
    }

    if (entry.assetId && targetAsset!.asset_id !== entry.assetId) {
      throw new Error('Cloudinary asset identity changed during migration.');
    }

    entry.assetId = targetAsset!.asset_id;
    entry.status = 'complete';
    migratedAssets++;
    saveJournal(journalPath, journal);
  }

  skippedConflicts = [...assets.values()].filter(
    (asset) =>
      asset.conflictingPublicReferences > 0 ||
      asset.formatConflict ||
      asset.publicIdConflict,
  ).length;

  return { migratedAssets, updatedReferences, skippedConflicts };
};

const rollbackMigration = async (
  cloudName: string,
  journalPath: string,
): Promise<{ restoredAssets: number; restoredReferences: number }> => {
  const journal = readJournal(journalPath, cloudName);
  let restoredAssets = 0;
  let restoredReferences = 0;

  for (const entry of [...journal.entries].reverse()) {
    if (entry.status === 'rolled-back') continue;

    const sourceAsset = await getCloudinaryAsset(entry.sourcePublicId, 'upload');
    const targetAsset = await getCloudinaryAsset(entry.targetPublicId, 'authenticated');

    if (sourceAsset && targetAsset) {
      throw new Error('Both source and target assets exist. Stop for manual review.');
    }

    if (!sourceAsset && targetAsset) {
      if (entry.assetId && targetAsset.asset_id !== entry.assetId) {
        throw new Error('Rollback target does not match the migration journal.');
      }

      await cloudinary.uploader.rename(
        entry.targetPublicId,
        entry.sourcePublicId,
        {
          resource_type: 'image',
          type: 'authenticated',
          to_type: 'upload',
          overwrite: false,
          invalidate: true,
        },
      );
    } else if (!sourceAsset && !targetAsset) {
      throw new Error('Neither source nor target Cloudinary asset exists.');
    }

    const restoredUrl = publicUrlForAsset(
      cloudName,
      entry.sourcePublicId,
      entry.format,
    );

    for (const collection of confidentialCollections) {
      for (const field of collection.fields) {
        const result = await collection.model.collection.updateMany(
          { [field.name]: entry.targetPublicId },
          { $set: { [field.name]: restoredUrl } },
        );
        restoredReferences += result.modifiedCount;
      }
    }

    entry.status = 'rolled-back';
    restoredAssets++;
    saveJournal(journalPath, journal);
  }

  return { restoredAssets, restoredReferences };
};

const main = async (): Promise<void> => {
  const args = process.argv.slice(2);
  if (!['--dry-run', '--apply', '--rollback'].includes(args[0]) || args.length !== 1) {
    throw new Error('Usage: migrateLegacyPrivateMedia.js --dry-run|--apply|--rollback');
  }

  dotenv.config({ path: process.env.CONFIG_ENV_PATH || './config.env' });
  const mode = args[0];
  const cloudName = getCloudName();

  if (
    mode !== '--dry-run' &&
    process.env.PRIVATE_MEDIA_MIGRATION_APPROVAL !== APPROVAL_PHRASE
  ) {
    throw new Error(
      `Set PRIVATE_MEDIA_MIGRATION_APPROVAL=${APPROVAL_PHRASE} only after explicit production-migration approval.`,
    );
  }

  const journalPath = mode === '--dry-run' ? undefined : getRequiredJournalPath();

  configureCloudinary();

  await mongoose.connect(getDatabaseUri(), { serverSelectionTimeoutMS: 10_000 });

  try {
    if (mode === '--rollback') {
      const result = await rollbackMigration(cloudName, journalPath!);
      process.stdout.write(
        `${JSON.stringify({ mode: 'rollback', ...result }, null, 2)}\n`,
      );
      return;
    }

    const {
      assets,
      unsupportedReferences,
      alreadyProtectedReferences,
      publicReferencesScanned,
      confidentialFolderPublicImageAssets,
      unreferencedConfidentialAssets,
      unreferencedAssetsAlsoUsedByPublicContent,
      unsupportedConfidentialFolderAssets,
      alreadyProtectedConfidentialAssets,
    } = await collectConfidentialReferences(cloudName);
    const conflicts = [...assets.values()].filter(
      (asset) => asset.conflictingPublicReferences > 0,
    ).length;
    const formatConflicts = [...assets.values()].filter(
      (asset) => asset.formatConflict,
    ).length;
    const publicIdConflicts = [...assets.values()].filter(
      (asset) => asset.publicIdConflict,
    ).length;
    const eligibleAssetsForMigration = [...assets.values()].filter(
      (asset) =>
        asset.conflictingPublicReferences === 0 &&
        !asset.formatConflict &&
        !asset.publicIdConflict,
    ).length;

    if (mode === '--dry-run') {
      process.stdout.write(
        `${JSON.stringify(
          {
            mode: 'dry-run',
            uniqueLegacyAssets: assets.size,
            eligibleAssetsForMigration,
            confidentialFolderPublicImageAssets,
            confidentialReferences: [...assets.values()].reduce(
              (sum, asset) => sum + asset.references.length,
              0,
            ),
            unreferencedConfidentialAssets,
            unreferencedAssetsAlsoUsedByPublicContent,
            unsupportedConfidentialFolderAssets,
            alreadyProtectedConfidentialAssets,
            unsupportedReferences,
            alreadyProtectedReferences,
            publicReferencesScanned,
            assetsAlsoUsedByPublicContent: conflicts,
            assetsWithMultipleFormats: formatConflicts,
            assetsWithConflictingPublicIdReferences: publicIdConflicts,
            productionMigrationExecuted: false,
          },
          null,
          2,
        )}\n`,
      );
      return;
    }

    const result = await applyMigration(cloudName, assets, journalPath!);
    process.stdout.write(
      `${JSON.stringify({ mode: 'apply', ...result }, null, 2)}\n`,
    );
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  void main().catch((error: unknown) => {
    // API/client errors can include asset identifiers. Keep CLI output free
    // of document URLs, Cloudinary IDs, database URIs, and provider details.
    const isCliUsageError =
      error instanceof Error &&
      /^(Usage:|DATABASE |CLOUDINARY_|PRIVATE_MEDIA_)/.test(error.message);
    process.stderr.write(
      `${isCliUsageError && error instanceof Error ? error.message : 'Migration failed. Review the protected journal and service logs.'}\n`,
    );
    process.exitCode = 1;
  });
}
