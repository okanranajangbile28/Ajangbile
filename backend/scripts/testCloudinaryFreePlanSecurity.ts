import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import dotenv from 'dotenv';
import { v2 as cloudinary } from 'cloudinary';
import sharp from 'sharp';
import {
  buildSafeCloudinaryDiagnostic,
  getCloudinaryErrorHttpStatus,
  SafeCloudinaryDiagnostic,
} from '../utils/safeCloudinaryDiagnostics';

const APPROVAL_PHRASE = 'I_APPROVE_DUMMY_ASSET_TEST';
const RESULT_KEYS = [
  'account identity and Free plan',
  'authenticated dummy upload',
  'unsigned authenticated URL denied',
  'signed expiring download works',
  'signed download expires',
  'public dummy upload and URL',
  'public asset migrated using authenticated delivery and invalidation',
  'old public original and transformed URLs denied',
  'signed retrieval after migration',
  'dummy rollback',
  'dummy Cloudinary asset cleanup',
] as const;

type ResultStatus = 'PASS' | 'FAIL' | 'UNVERIFIED';
type TestResults = Record<string, { status: ResultStatus; note?: string }>;

class UnverifiedCheckError extends Error {
  constructor(
    message: string,
    readonly diagnosticDetails: {
      httpStatus?: number;
      providerErrorCode?: string | number;
      providerMessage?: string;
    } = {},
  ) {
    super(message);
  }
}
class ConfigurationCheckError extends UnverifiedCheckError {
  constructor(
    message: string,
    readonly settings: string[] = [],
    readonly mismatch = false,
  ) {
    super(message);
  }
}

class TestFailureError extends Error {
  constructor(
    message: string,
    readonly diagnosticDetails: {
      httpStatus?: number;
      providerErrorCode?: string | number;
      providerMessage?: string;
    } = {},
  ) {
    super(message);
  }
}

const statusForError = (error: unknown): ResultStatus => {
  if (error instanceof ConfigurationCheckError && error.mismatch) return 'FAIL';
  if (error instanceof TestFailureError) return 'FAIL';
  if (error instanceof UnverifiedCheckError) return 'UNVERIFIED';
  const httpCode = getCloudinaryErrorHttpStatus(error);
  if (typeof httpCode === 'number') {
    return httpCode === 429 || httpCode >= 500 ? 'UNVERIFIED' : 'FAIL';
  }
  return 'UNVERIFIED';
};

const getConfiguredCloudName = (): string => {
  const configured = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const expected = process.env.EXPECTED_CLOUDINARY_CLOUD_NAME?.trim();

  if (!configured || !expected) {
    throw new ConfigurationCheckError(
      'Cloudinary configured and expected cloud names are required.',
      [
        ...(!configured ? ['CLOUDINARY_CLOUD_NAME'] : []),
        ...(!expected ? ['EXPECTED_CLOUDINARY_CLOUD_NAME'] : []),
      ],
    );
  }
  if (configured !== expected) {
    throw new ConfigurationCheckError(
      'Configured Cloudinary account does not match the verified expected account.',
      ['CLOUDINARY_CLOUD_NAME', 'EXPECTED_CLOUDINARY_CLOUD_NAME'],
      true,
    );
  }
  return configured;
};

const configureCloudinary = (): void => {
  const cloudName = getConfiguredCloudName();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!apiKey || !apiSecret) {
    throw new ConfigurationCheckError('Cloudinary credentials are not configured.', [
      ...(!apiKey ? ['CLOUDINARY_API_KEY'] : []),
      ...(!apiSecret ? ['CLOUDINARY_API_SECRET'] : []),
    ]);
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
};

const createLegacyPrivateTargetPublicId = (
  cloudName: string,
  publicId: string,
  format: string,
): string => {
  const digest = crypto
    .createHash('sha256')
    .update(`${cloudName}\0image\0${publicId}`)
    .digest('hex');
  return `private-legacy/${format}/${digest}`;
};

const resourceOrUndefined = async (
  publicId: string,
  type: 'upload' | 'authenticated',
): Promise<any | undefined> => {
  try {
    return await cloudinary.api.resource(publicId, {
      resource_type: 'image',
      type,
    });
  } catch (error) {
    if (getCloudinaryErrorHttpStatus(error) === 404) return undefined;
    throw error;
  }
};

interface UrlProbe {
  status: number;
  providerMessage?: string;
}

const getStatus = async (
  url: string,
  method: 'GET' | 'HEAD' = 'GET',
): Promise<UrlProbe> => {
  let response: Response | undefined;
  try {
    response = await fetch(url, {
      method,
      headers: method === 'GET' ? { Range: 'bytes=0-0' } : undefined,
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
    });
    return {
      status: response.status,
      providerMessage: response.headers.get('x-cld-error') || undefined,
    };
  } finally {
    if (response?.body) await response.body.cancel().catch(() => undefined);
  }
};

const assertDenied = async (url: string): Promise<void> => {
  const probe = await getStatus(url);
  const { status } = probe;
  if (status === 429 || status >= 500) {
    throw new UnverifiedCheckError('Cloudinary did not return a conclusive media response.', {
      httpStatus: status,
      providerMessage: probe.providerMessage,
    });
  }
  if (![400, 401, 403, 404, 410].includes(status)) {
    throw new TestFailureError('The Cloudinary URL was not denied as expected.', {
      httpStatus: status,
      providerMessage: probe.providerMessage,
    });
  }
};

const assertAccessibleImage = async (url: string): Promise<void> => {
  const response = await fetch(url, {
    headers: { Range: 'bytes=0-0' },
    cache: 'no-store',
    redirect: 'follow',
    signal: AbortSignal.timeout(20_000),
  });

  const status = response.status;
  const contentType = response.headers.get('content-type') || '';
  const body = await response.arrayBuffer().catch(() => new ArrayBuffer(0));
  if (status === 429 || status >= 500) {
    throw new UnverifiedCheckError('Cloudinary did not return a conclusive media response.', {
      httpStatus: status,
      providerMessage: response.headers.get('x-cld-error') || undefined,
    });
  }
  if (![200, 206].includes(status) || !contentType.toLowerCase().startsWith('image/')) {
    throw new TestFailureError('The authorized Cloudinary image could not be retrieved.', {
      httpStatus: status,
      providerMessage: response.headers.get('x-cld-error') || undefined,
    });
  }
  if (body.byteLength === 0) {
    throw new TestFailureError('Cloudinary returned an empty image response.', {
      httpStatus: status,
      providerMessage: response.headers.get('x-cld-error') || undefined,
    });
  }
};

const makeDownloadUrl = (
  publicId: string,
  expiresAt: number,
): string =>
  cloudinary.utils.private_download_url(publicId, 'png', {
    resource_type: 'image',
    type: 'authenticated',
    expires_at: expiresAt,
  });

const publicDeliveryUrl = (
  publicId: string,
  version?: number,
  transformed = false,
): string =>
  cloudinary.url(publicId, {
    secure: true,
    resource_type: 'image',
    type: 'upload',
    format: 'png',
    version,
    transformation: transformed ? [{ width: 80, height: 80, crop: 'fill' }] : undefined,
  });

const unsignedAuthenticatedUrl = (publicId: string, version?: number): string =>
  cloudinary.url(publicId, {
    secure: true,
    resource_type: 'image',
    type: 'authenticated',
    format: 'png',
    version,
  });

const waitUntil = async (timestampSeconds: number): Promise<void> => {
  const delayMs = Math.max(0, timestampSeconds * 1000 - Date.now());
  await new Promise((resolve) => setTimeout(resolve, delayMs));
};

const checkOldPublicUrls = async (
  urls: string[],
  onProbe: (index: number) => void,
): Promise<void> => {
  const deadline = Date.now() + 180_000;
  let lastUnexpectedResponse: UrlProbe | undefined;
  while (Date.now() <= deadline) {
    let allDenied = true;
    for (let index = 0; index < urls.length; index += 1) {
      onProbe(index);
      const probe = await getStatus(urls[index], 'HEAD');
      const { status } = probe;
      if (status === 429 || status >= 500) {
        throw new UnverifiedCheckError('Cloudinary CDN did not return a conclusive response.', {
          httpStatus: status,
          providerMessage: probe.providerMessage,
        });
      }
      if (![400, 401, 403, 404, 410].includes(status)) {
        allDenied = false;
        lastUnexpectedResponse = probe;
      }
    }
    if (allDenied) return;
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new TestFailureError('Cloudinary CDN still serves at least one old public URL.', {
    httpStatus: lastUnexpectedResponse?.status,
    providerMessage: lastUnexpectedResponse?.providerMessage,
  });
};

const main = async (): Promise<void> => {
  const results: TestResults = {};
  const diagnostics: SafeCloudinaryDiagnostic[] = [];
  let activeTest: string | undefined;
  let activeOperation = 'Load protected local configuration';
  const mark = (key: string, status: ResultStatus, note?: string): void => {
    results[key] = { status, ...(note ? { note } : {}) };
  };
  const sensitiveValues = new Set<string>();
  const addEnvironmentValuesForRedaction = (): void => {
    for (const value of Object.values(process.env)) {
      if (value) sensitiveValues.add(value);
    }
  };
  const addDiagnostic = (operation: string, error: unknown): void => {
    const configError = error instanceof ConfigurationCheckError ? error : undefined;
    const testError = error instanceof TestFailureError ? error : undefined;
    const details = testError?.diagnosticDetails;
    diagnostics.push(
      buildSafeCloudinaryDiagnostic(operation, error, {
        sensitiveValues: [...sensitiveValues],
        configurationSettings: configError?.settings,
        localCategory: configError
          ? 'configuration'
          : testError &&
              (details?.httpStatus === undefined ||
                details?.httpStatus === 200 ||
                details?.httpStatus === 206) &&
              !details?.providerMessage &&
              !details?.providerErrorCode
            ? 'test assertion'
            : undefined,
      }),
    );
  };
  let temporaryDirectory: string | undefined;
  let runFolder: string | undefined;
  const knownAssetIds = new Map<string, string>();
  const possibleLocations = new Map<string, Set<'upload' | 'authenticated'>>();
  const rememberLocation = (publicId: string, type: 'upload' | 'authenticated'): void => {
    const knownTypes = possibleLocations.get(publicId) ?? new Set();
    knownTypes.add(type);
    possibleLocations.set(publicId, knownTypes);
  };

  try {
    activeOperation = 'Load protected local configuration';
    addEnvironmentValuesForRedaction();
    dotenv.config({ path: process.env.CONFIG_ENV_PATH || './config.env' });
    addEnvironmentValuesForRedaction();
    activeTest = RESULT_KEYS[0];
    activeOperation = 'Validate dummy-test command and explicit test approval';
    if (process.argv.length !== 3 || process.argv[2] !== '--run') {
      throw new TestFailureError('Usage: testCloudinaryFreePlanSecurity.js --run');
    }
    if (process.env.CLOUDINARY_TEST_APPROVAL !== APPROVAL_PHRASE) {
      throw new TestFailureError(`Set CLOUDINARY_TEST_APPROVAL=${APPROVAL_PHRASE} to run dummy-only tests.`);
    }

    activeOperation = 'Compare local Cloudinary cloud name with independently verified expected name';
    const cloudName = getConfiguredCloudName();
    activeOperation = 'Configure the Cloudinary SDK from protected environment settings';
    configureCloudinary();
    activeOperation = 'Cloudinary Admin API ping';
    const ping = await cloudinary.api.ping();
    activeOperation = 'Cloudinary Admin API usage lookup and Free-plan verification';
    const usage = await cloudinary.api.usage();
    const plan = String(usage.plan || usage.plan_name || '').toLowerCase();
    if (ping.status !== 'ok') {
      mark(activeTest, 'UNVERIFIED', 'The Cloudinary API did not return a conclusive account status. No uploads were attempted.');
      throw new TestFailureError('Cloudinary ping returned an unexpected status.');
    }
    if (!plan) {
      mark(activeTest, 'UNVERIFIED', 'The API did not expose a plan name. No uploads were attempted.');
      throw new UnverifiedCheckError('Cloudinary plan verification was inconclusive.');
    }
    if (!plan.includes('free')) {
      mark(activeTest, 'FAIL', 'The account did not verify as Cloudinary Free. No uploads were attempted.');
      throw new TestFailureError('Cloudinary account or plan verification failed.', {
        providerMessage: 'The Cloudinary usage API reports a plan other than Free.',
      });
    }
    mark(activeTest, 'PASS', 'Configured cloud matched the independently verified cloud name and API reported Free.');

    activeTest = RESULT_KEYS[1];
    const runId = crypto.randomUUID();
    const rootId = `temporary-security-test/${runId}`;
    runFolder = rootId;
    const authId = `${rootId}/authenticated`;
    const publicId = `${rootId}/public`;
    const protectedPublicId = createLegacyPrivateTargetPublicId(cloudName, publicId, 'png');
    for (const value of [rootId, authId, publicId, protectedPublicId]) {
      sensitiveValues.add(value);
    }

    let preflightIndex = 0;
    for (const [publicIdToCheck, type] of [
      [authId, 'authenticated'],
      [authId, 'upload'],
      [publicId, 'upload'],
      [publicId, 'authenticated'],
      [protectedPublicId, 'authenticated'],
      [protectedPublicId, 'upload'],
    ] as const) {
      preflightIndex += 1;
      activeOperation = `Cloudinary Admin API resource lookup for dummy-ID collision check ${preflightIndex} of 6 (${type} delivery type)`;
      if (await resourceOrUndefined(publicIdToCheck, type)) {
        throw new TestFailureError('A randomly generated test identifier already exists. No existing asset was modified.');
      }
    }

    rememberLocation(authId, 'authenticated');
    rememberLocation(publicId, 'upload');
    rememberLocation(protectedPublicId, 'authenticated');

    activeOperation = 'Create local 96 by 96 solid-color PNG with Sharp';
    temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'ajangbile-cloudinary-security-'));
    const dummyPath = path.join(temporaryDirectory, 'dummy.png');
    await sharp({
      create: {
        width: 96,
        height: 96,
        channels: 3,
        background: { r: 34, g: 98, b: 76 },
      },
    })
      .png()
      .toFile(dummyPath);

    activeOperation = 'Cloudinary Upload API upload of authenticated dummy image';
    const authUpload = await cloudinary.uploader.upload(dummyPath, {
      public_id: authId,
      resource_type: 'image',
      type: 'authenticated',
      overwrite: false,
      invalidate: true,
    });
    knownAssetIds.set(authId, authUpload.asset_id);
    mark(activeTest, 'PASS');

    activeTest = RESULT_KEYS[2];
    activeOperation = 'HTTP GET of unsigned authenticated-delivery URL';
    await assertDenied(unsignedAuthenticatedUrl(authId, authUpload.version));
    mark(activeTest, 'PASS');

    activeTest = RESULT_KEYS[3];
    activeOperation = 'Cloudinary SDK generation of signed expiring download URL';
    const firstExpiry = Math.floor(Date.now() / 1000) + 20;
    const expiringUrl = makeDownloadUrl(authId, firstExpiry);
    sensitiveValues.add(expiringUrl);
    activeOperation = 'HTTP GET of signed expiring authenticated download';
    await assertAccessibleImage(expiringUrl);
    mark(activeTest, 'PASS');

    activeTest = RESULT_KEYS[4];
    activeOperation = 'Wait until the signed download expiry time';
    await waitUntil(firstExpiry + 4);
    activeOperation = 'HTTP GET of the expired signed download';
    await assertDenied(expiringUrl);
    mark(activeTest, 'PASS');

    activeTest = RESULT_KEYS[5];
    activeOperation = 'Cloudinary Upload API upload of public dummy image';
    const publicUpload = await cloudinary.uploader.upload(dummyPath, {
      public_id: publicId,
      resource_type: 'image',
      type: 'upload',
      overwrite: false,
      invalidate: true,
    });
    knownAssetIds.set(publicId, publicUpload.asset_id);
    const oldPublicOriginalUrls = [
      publicDeliveryUrl(publicId, publicUpload.version),
      publicDeliveryUrl(publicId),
    ];
    const oldPublicTransformedUrls = [
      publicDeliveryUrl(publicId, publicUpload.version, true),
      publicDeliveryUrl(publicId, undefined, true),
    ];
    for (const url of [...oldPublicOriginalUrls, ...oldPublicTransformedUrls]) {
      sensitiveValues.add(url);
    }
    activeOperation = 'HTTP GET of public dummy original URL';
    await assertAccessibleImage(oldPublicOriginalUrls[0]);
    activeOperation = 'HTTP GET of public dummy transformed URL';
    await assertAccessibleImage(oldPublicTransformedUrls[0]);
    mark(activeTest, 'PASS');

    activeTest = RESULT_KEYS[6];
    // A successful rename preserves the immutable asset ID. Record it before
    // the request so cleanup can recover if the response is interrupted.
    knownAssetIds.set(protectedPublicId, publicUpload.asset_id);
    activeOperation = 'Cloudinary Upload API rename from public to authenticated with invalidation';
    const migrationResponse = await cloudinary.uploader.rename(publicId, protectedPublicId, {
      resource_type: 'image',
      type: 'upload',
      to_type: 'authenticated',
      overwrite: false,
      invalidate: true,
    });
    activeOperation = 'Cloudinary Admin API verification of authenticated target asset';
    const protectedAsset = await resourceOrUndefined(protectedPublicId, 'authenticated');
    activeOperation = 'Cloudinary Admin API verification that public source ID is absent';
    const remainingPublicSource = await resourceOrUndefined(publicId, 'upload');
    if (
      migrationResponse.asset_id !== publicUpload.asset_id ||
      !protectedAsset ||
      protectedAsset.asset_id !== publicUpload.asset_id ||
      protectedAsset.type !== 'authenticated' ||
      remainingPublicSource
    ) {
      throw new TestFailureError('The dummy asset did not match the expected authenticated migration state.');
    }
    mark(activeTest, 'PASS', 'Used the migration rename parameters with CDN invalidation requested.');

    activeTest = RESULT_KEYS[7];
    await checkOldPublicUrls(
      [...oldPublicOriginalUrls, ...oldPublicTransformedUrls],
      (index) => {
        activeOperation = `HTTP HEAD of old public original/transformed URL ${index + 1} of 4 after invalidation`;
      },
    );
    mark(activeTest, 'PASS');

    activeTest = RESULT_KEYS[8];
    activeOperation = 'Cloudinary SDK generation of signed download URL after migration';
    const postMigrationSignedUrl = makeDownloadUrl(
      protectedPublicId,
      Math.floor(Date.now() / 1000) + 60,
    );
    sensitiveValues.add(postMigrationSignedUrl);
    activeOperation = 'HTTP GET of signed download after migration';
    await assertAccessibleImage(postMigrationSignedUrl);
    mark(activeTest, 'PASS');

    activeTest = RESULT_KEYS[9];
    activeOperation = 'Cloudinary Upload API rollback rename from authenticated to public with invalidation';
    const rollbackResponse = await cloudinary.uploader.rename(protectedPublicId, publicId, {
      resource_type: 'image',
      type: 'authenticated',
      to_type: 'upload',
      overwrite: false,
      invalidate: true,
    });
    activeOperation = 'Cloudinary Admin API verification of public rollback target';
    const rolledBackAsset = await resourceOrUndefined(publicId, 'upload');
    activeOperation = 'Cloudinary Admin API verification that authenticated target ID is absent after rollback';
    const remainingProtectedTarget = await resourceOrUndefined(protectedPublicId, 'authenticated');
    if (
      rollbackResponse.asset_id !== publicUpload.asset_id ||
      !rolledBackAsset ||
      rolledBackAsset.asset_id !== publicUpload.asset_id ||
      rolledBackAsset.type !== 'upload' ||
      remainingProtectedTarget
    ) {
      throw new TestFailureError('The dummy asset rollback could not be verified.');
    }
    mark(activeTest, 'PASS');
  } catch (error) {
    if (activeTest && !results[activeTest]) {
      mark(activeTest, statusForError(error));
    }
    addDiagnostic(activeOperation, error);
  } finally {
    activeTest = RESULT_KEYS[10];
    let cleanupPassed = true;
    let foundAsset = false;
    for (const [publicId, types] of possibleLocations) {
      for (const type of types) {
        activeOperation = `Cloudinary Admin API cleanup lookup (${type} delivery type)`;
        try {
          const current = await resourceOrUndefined(publicId, type);
          if (!current) continue;
          foundAsset = true;
          const expectedAssetId = knownAssetIds.get(publicId);
          if (!expectedAssetId || current.asset_id !== expectedAssetId) {
            cleanupPassed = false;
            addDiagnostic(
              activeOperation,
              new TestFailureError('Cleanup found an asset that did not match this run. It was left untouched.'),
            );
            continue;
          }
          activeOperation = `Cloudinary Upload API cleanup destroy (${type} delivery type)`;
          const destroyed = await cloudinary.uploader.destroy(publicId, {
            resource_type: 'image',
            type,
            invalidate: true,
          });
          if (destroyed.result !== 'ok' && destroyed.result !== 'not found') {
            cleanupPassed = false;
            addDiagnostic(
              activeOperation,
              new TestFailureError('Cloudinary did not confirm dummy asset deletion.', {
                providerErrorCode: String(destroyed.result || 'no-result'),
              }),
            );
            continue;
          }
          activeOperation = `Cloudinary Admin API cleanup verification (${type} delivery type)`;
          if (await resourceOrUndefined(publicId, type)) {
            cleanupPassed = false;
            addDiagnostic(
              activeOperation,
              new TestFailureError('Cloudinary still reports the dummy asset after deletion.'),
            );
          }
        } catch (error) {
          cleanupPassed = false;
          addDiagnostic(activeOperation, error);
        }
      }
    }
    mark(
      activeTest,
      cleanupPassed ? 'PASS' : 'FAIL',
      cleanupPassed
        ? foundAsset
          ? 'Removed only test assets whose immutable asset IDs matched this run.'
          : 'No test assets remained in Cloudinary.'
        : `Cleanup could not be fully verified. Review only ${runFolder || 'this run’s temporary test folder'} in Cloudinary.`,
    );

    if (temporaryDirectory) {
      try {
        fs.rmSync(temporaryDirectory, { recursive: true, force: true });
      } catch {
        mark('local dummy image cleanup', 'FAIL', 'The temporary local test image could not be removed automatically.');
        addDiagnostic(
          'Remove local dummy PNG from OS temporary directory',
          new TestFailureError('The local temporary image could not be removed.'),
        );
      }
    }
    for (const key of RESULT_KEYS) {
      if (!results[key]) mark(key, 'UNVERIFIED', 'A prior prerequisite prevented this check.');
    }
    const report = { results, diagnostics };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (Object.values(results).some((result) => result.status !== 'PASS')) {
      process.exitCode = 1;
    }
  }
};

void main().catch(() => {
  process.stderr.write('Dummy Cloudinary security test could not start safely.\n');
  process.exitCode = 1;
});
