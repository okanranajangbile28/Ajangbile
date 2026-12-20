const test = require('node:test');
const assert = require('node:assert/strict');

const {
  sanitizeErrorForLogs,
  sanitizeOperationForLogs,
} = require('../dist/utils/safeLog');

test('safe log diagnostics retain only sanitized error name, code, and HTTP status', () => {
  const diagnostic = sanitizeErrorForLogs({
    name: 'StripeError',
    code: 'ETIMEDOUT',
    statusCode: 502,
    message: 'Customer jane@example.com used secret token abc123',
    url: 'https://provider.invalid/private?signature=hidden',
    paymentIntent: 'pi_private_reference',
  });

  assert.deepEqual(diagnostic, {
    name: 'StripeError',
    code: 'ETIMEDOUT',
    status: 502,
  });
  assert.ok(!JSON.stringify(diagnostic).includes('jane@example.com'));
  assert.ok(!JSON.stringify(diagnostic).includes('abc123'));
  assert.ok(!JSON.stringify(diagnostic).includes('private'));
});

test('safe log diagnostics read provider status codes without serializing provider errors', () => {
  const diagnostic = sanitizeErrorForLogs({
    message: 'Private provider message with personal data',
    response: { status: 429, data: { email: 'private@example.invalid' } },
    error: { code: 'rate_limit', http_code: 429 },
  });

  assert.deepEqual(diagnostic, { code: 'rate_limit', status: 429 });
  assert.equal(sanitizeErrorForLogs('secret error text') && Object.keys(sanitizeErrorForLogs('secret error text')).length, 0);
});

test('log operation labels cannot contain user data or arbitrary messages', () => {
  assert.equal(
    sanitizeOperationForLogs('membershipApplicationController.approval_failed'),
    'membershipApplicationController.approval_failed',
  );
  assert.equal(
    sanitizeOperationForLogs('failed for jane@example.invalid'),
    'application_operation',
  );
});
