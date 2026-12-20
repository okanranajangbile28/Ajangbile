const test = require('node:test');
const assert = require('node:assert/strict');

const { sendSafeControllerError } = require('../dist/utils/safeControllerError');

const makeResponse = () => {
  const response = {
    headers: {},
    statusCode: 200,
    body: undefined,
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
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

  return response;
};

test('safe controller errors do not return or log raw exception text', () => {
  const response = makeResponse();
  const logged = [];
  const originalConsoleError = console.error;
  console.error = (...args) => logged.push(args);

  try {
    sendSafeControllerError(
      response,
      new Error('private applicant email and database address'),
      'membershipApplicationController.create_application_failed',
    );
  } finally {
    console.error = originalConsoleError;
  }

  const output = JSON.stringify({ body: response.body, logged });
  assert.equal(response.statusCode, 500);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.equal(response.body.success, false);
  assert.equal(
    response.body.message,
    'The request could not be completed. Please try again later.',
  );
  assert.ok(!output.includes('private applicant email'));
  assert.ok(!output.includes('database address'));
});

test('safe controller errors preserve safe HTTP status classes without raw messages', () => {
  const response = makeResponse();
  sendSafeControllerError(
    response,
    Object.assign(new Error('duplicate user@example.invalid'), { code: 11000 }),
    'userController.create_failed',
  );

  assert.equal(response.statusCode, 409);
  assert.equal(
    response.body.message,
    'The request conflicts with the current record. Refresh and try again.',
  );
  assert.ok(!JSON.stringify(response.body).includes('user@example.invalid'));
});
