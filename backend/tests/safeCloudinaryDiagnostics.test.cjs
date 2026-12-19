const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildSafeCloudinaryDiagnostic,
  sanitizeCloudinaryDiagnosticMessage,
} = require('../dist/utils/safeCloudinaryDiagnostics');

test('Cloudinary provider diagnostics retain status and safely classify a feature restriction', () => {
  const error = Object.assign(new Error('Upload request failed'), {
    http_code: 403,
    error_code: 'FEATURE_NOT_AVAILABLE',
    error: {
      message:
        'Authenticated delivery is not available on the Free plan for temporary-security-test/12345678-1234-1234-1234-123456789abc/public. See https://api.cloudinary.com/v1_1/example/image/upload?signature=private-signature-value',
    },
  });

  const diagnostic = buildSafeCloudinaryDiagnostic(
    'Cloudinary Upload API upload of dummy image',
    error,
    {
      sensitiveValues: ['private-signature-value', 'private-api-secret-value'],
    },
  );

  assert.equal(diagnostic.httpStatus, 403);
  assert.equal(diagnostic.providerErrorCode, 'FEATURE_NOT_AVAILABLE');
  assert.equal(diagnostic.category, 'unsupported feature');
  assert.equal(diagnostic.confidence, 'provider-confirmed');
  assert.match(diagnostic.message, /not available on the Free plan/i);
  assert.ok(!JSON.stringify(diagnostic).includes('temporary-security-test/'));
  assert.ok(!JSON.stringify(diagnostic).includes('private-signature-value'));
  assert.ok(!JSON.stringify(diagnostic).includes('private-api-secret-value'));
  assert.ok(!JSON.stringify(diagnostic).includes('https://'));
});

test('Cloudinary diagnostics identify network failures without printing hosts or URLs', () => {
  const nested = Object.assign(new Error('getaddrinfo ENOTFOUND hidden-cloudinary-host'), {
    code: 'ENOTFOUND',
  });
  const error = new AggregateError([nested], 'Cloudinary request failed');
  const diagnostic = buildSafeCloudinaryDiagnostic('Cloudinary Admin API ping', error);

  assert.equal(diagnostic.category, 'network');
  assert.equal(diagnostic.networkCode, 'ENOTFOUND');
  assert.equal(diagnostic.providerErrorCode, undefined);
  assert.ok(!JSON.stringify(diagnostic).includes('hidden-cloudinary-host'));
});

test('Cloudinary diagnostics find nested HTTP status and provider code fields', () => {
  const error = Object.assign(new Error('Cloudinary Admin API request failed'), {
    response: {
      status: 404,
      data: {
        error: {
          code: 'RESOURCE_NOT_FOUND',
          message: 'Resource not found for temporary-security-test/12345678-1234-1234-1234-123456789abc/public',
        },
      },
    },
  });
  const diagnostic = buildSafeCloudinaryDiagnostic(
    'Cloudinary Admin API resource lookup',
    error,
  );

  assert.equal(diagnostic.httpStatus, 404);
  assert.equal(diagnostic.providerErrorCode, 'RESOURCE_NOT_FOUND');
  assert.ok(!JSON.stringify(diagnostic).includes('temporary-security-test/'));
});

test('Cloudinary configuration diagnostics list setting names without exposing values', () => {
  const diagnostic = buildSafeCloudinaryDiagnostic(
    'Configure the Cloudinary SDK',
    new Error('Cloudinary credentials are not configured.'),
    {
      localCategory: 'configuration',
      configurationSettings: ['CLOUDINARY_API_SECRET'],
      sensitiveValues: ['do-not-print-this-secret'],
    },
  );

  assert.equal(diagnostic.category, 'configuration');
  assert.deepEqual(diagnostic.configurationSettings, ['CLOUDINARY_API_SECRET']);
  assert.ok(!JSON.stringify(diagnostic).includes('do-not-print-this-secret'));
});

test('Cloudinary SDK implementation diagnostics redact local paths, URLs, and identifiers', () => {
  const safe = sanitizeCloudinaryDiagnosticMessage(
    'Invalid URL C:\\Users\\private-user\\config.env https://api.cloudinary.com/x?signature=secret 0123456789abcdef0123456789abcdef',
    ['secret', 'private-user'],
  );
  const diagnostic = buildSafeCloudinaryDiagnostic(
    'Cloudinary SDK URL construction',
    new TypeError('Invalid URL'),
  );

  assert.equal(diagnostic.category, 'SDK implementation');
  assert.ok(!safe.includes('private-user'));
  assert.ok(!safe.includes('https://'));
  assert.ok(!safe.includes('0123456789abcdef'));
  assert.ok(!safe.includes('secret'));

  const nativeBindingError = Object.assign(new Error('Could not load native image binding'), {
    code: 'ERR_DLOPEN_FAILED',
  });
  const nativeDiagnostic = buildSafeCloudinaryDiagnostic(
    'Create local PNG with Sharp',
    nativeBindingError,
  );
  assert.equal(nativeDiagnostic.category, 'SDK implementation');
  assert.equal(nativeDiagnostic.sdkErrorCode, 'ERR_DLOPEN_FAILED');
});
