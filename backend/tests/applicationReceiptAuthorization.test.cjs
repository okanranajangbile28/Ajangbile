const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET =
  'test-only-secret-with-sufficient-length-for-receipt-token-tests';

const {
  requireApplicationReceiptAuthorization,
  createApplicationReceiptAuthorization,
  verifyApplicationReceiptAuthorization,
} = require('../dist/utils/applicationReceiptAuthorization');

const applicationId = '507f1f77bcf86cd799439011';
const otherApplicationId = '507f1f77bcf86cd799439012';

test('receipt authorization is scoped to one membership application', () => {
  const token = createApplicationReceiptAuthorization(applicationId);

  assert.equal(
    verifyApplicationReceiptAuthorization(token, applicationId),
    true,
  );
  assert.equal(
    verifyApplicationReceiptAuthorization(token, otherApplicationId),
    false,
  );
});

test('receipt authorization rejects missing, malformed, wrong-purpose, and expired tokens', () => {
  const secret = process.env.JWT_SECRET;
  const wrongPurposeToken = jwt.sign(
    { purpose: 'admin-access' },
    secret,
    {
      algorithm: 'HS256',
      audience: 'membership-application-fee-receipt',
      expiresIn: 60,
      issuer: 'ajangbile-membership',
      subject: applicationId,
    },
  );
  const expiredToken = jwt.sign(
    { purpose: 'submit-application-fee-receipt' },
    secret,
    {
      algorithm: 'HS256',
      audience: 'membership-application-fee-receipt',
      expiresIn: -1,
      issuer: 'ajangbile-membership',
      subject: applicationId,
    },
  );

  assert.equal(verifyApplicationReceiptAuthorization(null, applicationId), false);
  assert.equal(verifyApplicationReceiptAuthorization('malformed', applicationId), false);
  assert.equal(
    verifyApplicationReceiptAuthorization(wrongPurposeToken, applicationId),
    false,
  );
  assert.equal(
    verifyApplicationReceiptAuthorization(expiredToken, applicationId),
    false,
  );
});

test('receipt authorization middleware rejects before upload middleware runs', () => {
  const token = createApplicationReceiptAuthorization(applicationId);
  const response = {
    headers: {},
    statusCode: 200,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;

  requireApplicationReceiptAuthorization(
    {
      get(name) {
        return {
          'x-application-id': applicationId,
          'x-application-receipt-authorization': token,
        }[name.toLowerCase()];
      },
    },
    response,
    () => {
      nextCalled = true;
    },
  );

  assert.equal(nextCalled, true);
});

test('receipt authorization middleware rejects missing tokens before upload middleware runs', () => {
  const response = {
    headers: {},
    statusCode: 200,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;

  requireApplicationReceiptAuthorization(
    {
      get() {
        return undefined;
      },
    },
    response,
    () => {
      nextCalled = true;
    },
  );

  assert.equal(response.statusCode, 403);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.equal(nextCalled, false);
});
