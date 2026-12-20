import dotenv from 'dotenv';
import mongoose, { Model } from 'mongoose';
import MembershipApplication from '../models/membershipApplicationModel';
import MemberSignupRequest from '../models/memberSignupRequest';
import OgboniMember from '../models/OgboniMember';
import Order from '../models/orderModel';
import Consultation from '../models/consultationModel';
import User from '../models/userModel';
import Announcement from '../models/announcementModel';
import IlediOgboniPost from '../models/IlediOgboniPost';

const publicUploadUrlPattern =
  '^https://res\\.cloudinary\\.com/[^/]+/image/upload/';
const protectedUrlPattern =
  '^https://res\\.cloudinary\\.com/[^/]+/image/(private|authenticated)/';
const protectedReferencePattern =
  '^(bank-transfer-receipts/|consultation-receipts/|member-signups/|membership/(application-fee-receipts|payment-receipts|passports|signatures)/|ogboni-members/|users/|announcements/|iledi-ogboni-posts/|private-(bank-transfer-receipts|consultation-receipts|member-signups|membership-application-fee-receipts|membership-payment-receipts|membership-passports|membership-signatures|ogboni-members|users|announcements|iledi-ogboni-posts)-|private-legacy/)';

export interface LegacyMediaAuditCounts {
  references: number;
  publicCloudinaryUrls: number;
  protectedCloudinaryUrls: number;
  protectedPublicIds: number;
  otherReferences: number;
}

export const classifyLegacyMediaReference = (
  value: unknown,
): keyof Omit<LegacyMediaAuditCounts, 'references'> | 'empty' => {
  if (typeof value !== 'string' || value.length === 0) {
    return 'empty';
  }

  if (/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(value)) {
    return 'publicCloudinaryUrls';
  }

  if (
    /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/(private|authenticated)\//i.test(
      value,
    )
  ) {
    return 'protectedCloudinaryUrls';
  }

  if (
    /^(bank-transfer-receipts\/|consultation-receipts\/|member-signups\/|membership\/(application-fee-receipts|payment-receipts|passports|signatures)\/|ogboni-members\/|users\/|announcements\/|iledi-ogboni-posts\/|private-(bank-transfer-receipts|consultation-receipts|member-signups|membership-application-fee-receipts|membership-payment-receipts|membership-passports|membership-signatures|ogboni-members|users|announcements|iledi-ogboni-posts)-|private-legacy\/)/.test(
      value,
    )
  ) {
    return 'protectedPublicIds';
  }

  return 'otherReferences';
};

export const buildLegacyMediaAuditPipeline = (
  field: string,
  scopePattern?: string,
) => {
  if (!/^[A-Za-z][A-Za-z0-9.]*$/.test(field)) {
    throw new Error('Invalid audit field.');
  }

  const reference = `$${field}`;

  const pipeline: Record<string, unknown>[] = [
    {
      $project: {
        reference,
      },
    },
    {
      $match: {
        reference: {
          $type: 'string',
          $ne: '',
        },
      },
    },
    {
      $group: {
        _id: null,
        references: { $sum: 1 },
        publicCloudinaryUrls: {
          $sum: {
            $cond: [
              {
                $regexMatch: {
                  input: '$reference',
                  regex: publicUploadUrlPattern,
                  options: 'i',
                },
              },
              1,
              0,
            ],
          },
        },
        protectedCloudinaryUrls: {
          $sum: {
            $cond: [
              {
                $regexMatch: {
                  input: '$reference',
                  regex: protectedUrlPattern,
                  options: 'i',
                },
              },
              1,
              0,
            ],
          },
        },
        protectedPublicIds: {
          $sum: {
            $cond: [
              {
                $regexMatch: {
                  input: '$reference',
                  regex: protectedReferencePattern,
                  options: 'i',
                },
              },
              1,
              0,
            ],
          },
        },
      },
    },
    {
      $project: {
        _id: 0,
        references: 1,
        publicCloudinaryUrls: 1,
        protectedCloudinaryUrls: 1,
        protectedPublicIds: 1,
        otherReferences: {
          $subtract: [
            '$references',
            {
              $add: [
                '$publicCloudinaryUrls',
                '$protectedCloudinaryUrls',
                '$protectedPublicIds',
              ],
            },
          ],
        },
      },
    },
  ];

  if (scopePattern) {
    pipeline.splice(1, 0, {
      $match: {
        reference: {
          $regex: scopePattern,
          $options: 'i',
        },
      },
    });
  }

  return pipeline;
};

const collections: Array<{
  name: string;
  model: Model<any>;
  fields: Array<{ name: string; scopePattern?: string }>;
}> = [
  {
    name: 'MembershipApplication',
    model: MembershipApplication,
    fields: [
      { name: 'photo' },
      { name: 'signature' },
      { name: 'applicationFeeBankTransferReceipt' },
      { name: 'applicationFeeBankTransferReceiptPublicId' },
      { name: 'bankTransferReceipt' },
      { name: 'bankTransferReceiptPublicId' },
    ],
  },
  {
    name: 'MemberSignupRequest',
    model: MemberSignupRequest,
    fields: [{ name: 'photo' }],
  },
  { name: 'OgboniMember', model: OgboniMember, fields: [{ name: 'photo' }] },
  { name: 'Order', model: Order, fields: [{ name: 'bankTransferReceipt' }] },
  {
    name: 'Consultation',
    model: Consultation,
    fields: [
      { name: 'bankTransferReceipt' },
      { name: 'bankTransferReceiptPublicId' },
    ],
  },
  { name: 'Announcement', model: Announcement, fields: [{ name: 'image' }] },
  {
    name: 'IlediOgboniPost',
    model: IlediOgboniPost,
    fields: [{ name: 'image' }],
  },
  {
    name: 'User',
    model: User,
    fields: [{ name: 'photo' }],
  },
];

const getDatabaseUri = (): string => {
  const database = process.env.DATABASE?.trim();

  if (!database) {
    throw new Error('DATABASE is required for the read-only audit.');
  }

  if (database.includes('<PASSWORD>')) {
    const password = process.env.DATABASE_PASSWORD;

    if (!password) {
      throw new Error('DATABASE_PASSWORD is required for this URI format.');
    }

    return database.replace('<PASSWORD>', encodeURIComponent(password));
  }

  return database;
};

export const runLegacyMediaAudit = async (): Promise<void> => {
  await mongoose.connect(getDatabaseUri(), {
    serverSelectionTimeoutMS: 10_000,
  });

  try {
    const report: Array<{
      collection: string;
      field: string;
      counts: LegacyMediaAuditCounts;
    }> = [];

    for (const collection of collections) {
      for (const fieldSpec of collection.fields) {
        const field = fieldSpec.name;
        const [counts] = await collection.model.collection
          .aggregate<LegacyMediaAuditCounts>(
            buildLegacyMediaAuditPipeline(field, fieldSpec.scopePattern),
          )
          .toArray();

        report.push({
          collection: collection.name,
          field,
          counts: counts ?? {
            references: 0,
            publicCloudinaryUrls: 0,
            protectedCloudinaryUrls: 0,
            protectedPublicIds: 0,
            otherReferences: 0,
          },
        });
      }
    }

    // Intentionally aggregate only. No record identifiers, names, emails,
    // document URLs, writes, or Cloudinary API calls are included.
    process.stdout.write(`${JSON.stringify({ mode: 'dry-run', report }, null, 2)}\n`);
  } finally {
    await mongoose.disconnect();
  }
};

const main = async (): Promise<void> => {
  const args = process.argv.slice(2);

  if (args.length !== 1 || args[0] !== '--dry-run') {
    throw new Error('This audit is read-only and requires the --dry-run flag.');
  }

  dotenv.config({ path: process.env.CONFIG_ENV_PATH || './config.env' });
  await runLegacyMediaAudit();
};

if (require.main === module) {
  void main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Audit failed.';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
