const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET =
  'test-only-secret-with-sufficient-length-for-application-receipt-tests';

const {
  createApplicationReceiptAuthorization,
} = require('../dist/utils/applicationReceiptAuthorization');
const {
  submitApplicationFeeBankTransfer,
} = require('../dist/controllers/membershipApplicationController');

const makeResponse = () => ({
  statusCode: 200,
  body: undefined,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test('application fee receipt endpoint rejects a guessed application ID without ownership token', async () => {
  const response = makeResponse();

  await submitApplicationFeeBankTransfer(
    {
      get(name) {
        return this.headers?.[name.toLowerCase()];
      },
      headers: {
        'x-application-id': '507f1f77bcf86cd799439011',
      },
      body: {
        applicationId: '507f1f77bcf86cd799439011',
      },
    },
    response,
  );

  assert.equal(response.statusCode, 403);
  assert.equal(response.body.success, false);
  assert.match(response.body.message, /authoriz/i);
});

test('application fee receipt endpoint rejects a token scoped to another application', async () => {
  const response = makeResponse();
  const token = createApplicationReceiptAuthorization(
    '507f1f77bcf86cd799439012',
  );

  await submitApplicationFeeBankTransfer(
    {
      get(name) {
        return this.headers?.[name.toLowerCase()];
      },
      headers: {
        'x-application-id': '507f1f77bcf86cd799439011',
        'x-application-receipt-authorization': token,
      },
      body: {
        applicationId: '507f1f77bcf86cd799439011',
      },
    },
    response,
  );

  assert.equal(response.statusCode, 403);
  assert.equal(response.body.success, false);
});
