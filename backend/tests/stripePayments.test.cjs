const test = require('node:test');
const assert = require('node:assert/strict');

process.env.STRIPE_SECRET_KEY = 'sk_test_local_payment_repair_only';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_local_payment_repair_only';
process.env.STRIPE_MEMBERSHIP_WEBHOOK_SECRET =
  'whsec_local_membership_repair_only';
process.env.STRIPE_CONSULTATION_WEBHOOK_SECRET =
  'whsec_local_consultation_repair_only';
process.env.SESSION_SECRET = 'local_payment_repair_session_secret_only';
process.env.RESEND_API_KEY = 're_local_payment_repair_test_only';
process.env.CLIENT_URL = 'https://frontend.example.invalid';

const Stripe = require('stripe').default || require('stripe');
const StripeWebhookEvent = require('../dist/models/stripeWebhookEventModel').default;
const MembershipApplication = require('../dist/models/membershipApplicationModel').default;
const Consultation = require('../dist/models/consultationModel').default;
const Pricing = require('../dist/models/pricingModel').default;
const {
  receiveStripeWebhook,
} = require('../dist/services/stripeWebhookIngress');
const {
  validatePaidCheckoutSession,
} = require('../dist/services/stripeCheckoutValidation');
const {
  initializeInitiationPayment,
  processMembershipCheckout,
} = require('../dist/controllers/paymentController');
const InitiationReceiptMailer = require('../dist/utils/sendEmail');
const {
  getAllInitiationPayments,
  verifyInitiationBankTransfer,
} = require('../dist/controllers/adminInitiationPaymentController');
const {
  getApprovedApplications,
} = require('../dist/controllers/membershipApplicationController');
const {
  processCompletedConsultationCheckout,
  bankTransferConsultation,
} = require('../dist/controllers/consultationPaymentController');
const {
  getAllConsultations,
} = require('../dist/controllers/adminConsultationController');
const {
  processStripeCheckoutSession,
} = require('../dist/services/stripeWebhookWorker');
const app = require('../dist/app').default;

const stripe = new Stripe('sk_test_local_payment_repair_only');
const stripeSessionsPrototype = Object.getPrototypeOf(stripe.checkout.sessions);

const paidSession = (overrides = {}) => ({
  id: 'cs_test_local_repair',
  object: 'checkout.session',
  mode: 'payment',
  status: 'complete',
  payment_status: 'paid',
  currency: 'usd',
  amount_total: 12_00,
  amount_subtotal: 12_00,
  payment_intent: 'pi_test_local_repair',
  customer_details: {
    name: 'Test Customer',
    email: 'test@example.invalid',
    phone: '+2348012345678',
  },
  metadata: {},
  ...overrides,
});

const stripeEvent = (type, object, id = 'evt_test_local_repair') => ({
  id,
  object: 'event',
  api_version: '2026-03-25.dahlia',
  created: Math.floor(Date.now() / 1000),
  data: { object },
  livemode: false,
  pending_webhooks: 1,
  request: { id: null, idempotency_key: null },
  type,
});

const signedRequest = (event, signatureSecret = process.env.STRIPE_WEBHOOK_SECRET) => {
  const body = Buffer.from(JSON.stringify(event));
  const signature = stripe.webhooks.generateTestHeaderString({
    payload: body.toString('utf8'),
    secret: signatureSecret,
  });

  return {
    req: {
      body,
      get: (header) =>
        header.toLowerCase() === 'stripe-signature' ? signature : undefined,
    },
    res: {
      code: 200,
      payload: undefined,
      status(code) {
        this.code = code;
        return this;
      },
      json(payload) {
        this.payload = payload;
        return this;
      },
    },
  };
};

test('validates completed paid USD sessions and preserves legacy metadata-free sessions', () => {
  assert.equal(validatePaidCheckoutSession(paidSession()), 1_200);
  assert.equal(
    validatePaidCheckoutSession(
      paidSession({
        metadata: { expectedAmountCents: '1200' },
      }),
    ),
    1_200,
  );
});

test('rejects unpaid, incomplete, unsupported-currency and mismatched-amount sessions', () => {
  assert.throws(
    () => validatePaidCheckoutSession(paidSession({ payment_status: 'unpaid' })),
    /not a completed paid session/,
  );
  assert.throws(
    () => validatePaidCheckoutSession(paidSession({ status: 'open' })),
    /not a completed paid session/,
  );
  assert.throws(
    () => validatePaidCheckoutSession(paidSession({ currency: 'ngn' })),
    /currency is not supported/,
  );
  assert.throws(
    () =>
      validatePaidCheckoutSession(
        paidSession({ metadata: { expectedAmountCents: '1500' } }),
      ),
    /does not match its order/,
  );
  assert.throws(
    () => validatePaidCheckoutSession(paidSession({ amount_total: 0 })),
    /amount is invalid/,
  );
});

test('rejects invalid webhook signatures and acknowledges valid events after durable acceptance', async (t) => {
  const originalCreate = StripeWebhookEvent.create;
  const accepted = [];

  t.after(() => {
    StripeWebhookEvent.create = originalCreate;
  });

  StripeWebhookEvent.create = async (document) => {
    accepted.push(document);
    return document;
  };

  const event = stripeEvent(
    'checkout.session.completed',
    paidSession(),
  );
  const valid = signedRequest(event);
  await receiveStripeWebhook(valid.req, valid.res, 'STRIPE_WEBHOOK_SECRET');

  assert.equal(valid.res.code, 202);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].stripeEventId, event.id);
  assert.equal(accepted[0].checkoutSessionId, 'cs_test_local_repair');
  assert.equal(Object.hasOwn(accepted[0], 'payload'), false);

  const invalid = signedRequest(event, 'whsec_wrong_local_secret');
  await receiveStripeWebhook(invalid.req, invalid.res, 'STRIPE_WEBHOOK_SECRET');
  assert.equal(invalid.res.code, 400);
  assert.equal(accepted.length, 1);
});

test('mounted Express webhook route verifies the raw body and durably accepts the event', async (t) => {
  const originalCreate = StripeWebhookEvent.create;
  const accepted = [];
  const server = app.listen(0, '127.0.0.1');

  t.after(async () => {
    StripeWebhookEvent.create = originalCreate;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  StripeWebhookEvent.create = async (document) => {
    accepted.push(document);
    return document;
  };

  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const payload = JSON.stringify(
    stripeEvent(
      'checkout.session.completed',
      paidSession({
        metadata: {
          paymentType: 'consultation',
          consultationType: 'Ikin',
          expectedAmountCents: '1200',
        },
      }),
      'evt_test_mounted_route',
    ),
  );
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: process.env.STRIPE_WEBHOOK_SECRET,
  });

  const response = await fetch(
    `http://127.0.0.1:${address.port}/api/order/stripe/webhook`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': signature,
      },
      body: payload,
    },
  );

  assert.equal(response.status, 202);
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].stripeEventId, 'evt_test_mounted_route');
});

test('acknowledges duplicate delivery without enqueueing a second copy', async (t) => {
  const originalCreate = StripeWebhookEvent.create;
  const originalUpdateOne = StripeWebhookEvent.updateOne;

  t.after(() => {
    StripeWebhookEvent.create = originalCreate;
    StripeWebhookEvent.updateOne = originalUpdateOne;
  });

  const duplicateError = new Error('duplicate');
  duplicateError.code = 11000;
  StripeWebhookEvent.create = async () => {
    throw duplicateError;
  };
  StripeWebhookEvent.updateOne = async () => ({ matchedCount: 0 });

  const event = stripeEvent(
    'checkout.session.completed',
    paidSession(),
  );
  const { req, res } = signedRequest(event);

  await receiveStripeWebhook(req, res, 'STRIPE_WEBHOOK_SECRET');

  assert.equal(res.code, 200);
  assert.equal(res.payload.duplicate, true);
});

test('requeues a previously failed durable event when Stripe redelivers it', async (t) => {
  const originalCreate = StripeWebhookEvent.create;
  const originalUpdateOne = StripeWebhookEvent.updateOne;

  t.after(() => {
    StripeWebhookEvent.create = originalCreate;
    StripeWebhookEvent.updateOne = originalUpdateOne;
  });

  const duplicateError = new Error('duplicate');
  duplicateError.code = 11000;
  StripeWebhookEvent.create = async () => {
    throw duplicateError;
  };
  StripeWebhookEvent.updateOne = async () => ({ matchedCount: 1 });

  const event = stripeEvent(
    'checkout.session.completed',
    paidSession(),
  );
  const { req, res } = signedRequest(event);

  await receiveStripeWebhook(req, res, 'STRIPE_WEBHOOK_SECRET');

  assert.equal(res.code, 202);
  assert.equal(res.payload.retryQueued, true);
});

test('acknowledges payment failures without recording them as successful transactions', async (t) => {
  const originalCreate = StripeWebhookEvent.create;
  let enqueueCalls = 0;

  t.after(() => {
    StripeWebhookEvent.create = originalCreate;
  });

  StripeWebhookEvent.create = async () => {
    enqueueCalls += 1;
  };

  const event = stripeEvent('payment_intent.payment_failed', {
    id: 'pi_test_failed_payment',
    object: 'payment_intent',
  });
  const { req, res } = signedRequest(event);

  await receiveStripeWebhook(req, res, 'STRIPE_WEBHOOK_SECRET');

  assert.equal(res.code, 200);
  assert.equal(enqueueCalls, 0);
});

test('records membership initiation once and does not approve the applicant', async (t) => {
  const originalFindById = MembershipApplication.findById;
  const originalUpdateOne = MembershipApplication.updateOne;
  const originalSendInitiationReceipt =
    InitiationReceiptMailer.sendInitiationPaymentReceiptEmail;
  const application = {
    _id: '64b000000000000000000001',
    status: 'Accepted',
    paymentStatus: 'Pending',
    fullName: 'Test Member',
    email: 'member@example.invalid',
  };
  const receiptRequests = [];
  let updateCalls = 0;

  t.after(() => {
    MembershipApplication.findById = originalFindById;
    MembershipApplication.updateOne = originalUpdateOne;
    InitiationReceiptMailer.sendInitiationPaymentReceiptEmail =
      originalSendInitiationReceipt;
  });

  InitiationReceiptMailer.sendInitiationPaymentReceiptEmail = async (receipt) => {
    assert.equal(application.paymentStatus, 'Paid');
    receiptRequests.push(receipt);
    return { id: 'receipt_test_only' };
  };

  MembershipApplication.findById = async () => application;
  MembershipApplication.updateOne = async (_filter, update) => {
    updateCalls += 1;
    Object.assign(application, update.$set);
    return { matchedCount: 1 };
  };

  const session = paidSession({
    amount_total: 22_400,
    metadata: {
      applicationId: String(application._id),
      paymentType: 'initiation_fee',
      packageName: 'Basic',
      expectedAmountCents: '22400',
    },
  });

  await processMembershipCheckout(session);
  assert.equal(application.paymentStatus, 'Paid');
  assert.equal(application.paymentMethod, 'stripe');
  assert.equal(application.paymentAmount, 224);
  assert.equal(application.initiationPackage, 'Basic');
  assert.equal(application.status, 'Paid');
  assert.equal(updateCalls, 1);
  assert.equal(receiptRequests.length, 1);
  assert.equal(receiptRequests[0].email, 'member@example.invalid');
  assert.equal(receiptRequests[0].paymentMethod, 'Stripe');
  assert.equal(receiptRequests[0].amount, 224);

  await processMembershipCheckout(session);
  assert.equal(updateCalls, 1);
  assert.equal(receiptRequests.length, 2);
  assert.equal(
    receiptRequests[0].idempotencyKey,
    receiptRequests[1].idempotencyKey,
  );
});

test('does not save a selected initiation package before Stripe confirms payment', async (t) => {
  const originalFindById = MembershipApplication.findById;
  const originalPricingFindOne = Pricing.findOne;
  const originalCreate = stripeSessionsPrototype.create;
  const application = {
    _id: '64b000000000000000000004',
    status: 'Accepted',
    paymentStatus: 'Pending',
    saveCalls: 0,
    async save() {
      this.saveCalls += 1;
    },
  };
  let checkoutParameters;

  t.after(() => {
    MembershipApplication.findById = originalFindById;
    Pricing.findOne = originalPricingFindOne;
    stripeSessionsPrototype.create = originalCreate;
  });

  MembershipApplication.findById = async () => application;
  Pricing.findOne = async () => ({
    basicInitiation: 224,
    standardInitiation: 450,
    premiumInitiation: 750,
  });
  stripeSessionsPrototype.create = async (parameters) => {
    checkoutParameters = parameters;
    return {
      id: 'cs_test_unpaid_initiation',
      url: 'https://checkout.stripe.com/test-unpaid-initiation',
    };
  };

  const response = {
    code: 200,
    redirectUrl: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
    redirect(url) {
      this.redirectUrl = url;
      return this;
    },
  };

  await initializeInitiationPayment(
    {
      query: {
        applicationId: String(application._id),
        packageName: 'Standard',
      },
    },
    response,
  );

  assert.equal(response.code, 200);
  assert.equal(
    response.redirectUrl,
    'https://checkout.stripe.com/test-unpaid-initiation',
  );
  assert.equal(checkoutParameters.metadata.packageName, 'Standard');
  assert.equal(application.initiationPackage, undefined);
  assert.equal(application.paymentAmount, undefined);
  assert.equal(application.saveCalls, 0);
});

test('admin initiation payments query keeps confirmed payments and submitted transfers only', async (t) => {
  const originalFind = MembershipApplication.find;
  let receivedFilter;

  t.after(() => {
    MembershipApplication.find = originalFind;
  });

  MembershipApplication.find = (filter) => {
    receivedFilter = filter;
    return {
      sort() {
        return {
          lean: async () => [
            {
              _id: 'paid-initiation',
              paymentStatus: 'Paid',
              initiationPackage: 'Basic',
              paymentAmount: 224,
            },
            {
              _id: 'pending-bank-transfer',
              paymentStatus: 'Pending',
              initiationPackage: 'Standard',
              paymentAmount: 450,
              paymentMethod: 'bank_transfer',
              bankTransferStatus: 'Pending',
              bankTransferReceipt: 'https://receipt.example.invalid/bank.jpg',
            },
          ],
        };
      },
    };
  };

  const response = {
    code: 200,
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  await getAllInitiationPayments({}, response);

  assert.equal(response.code, 200);
  assert.equal(response.payload.count, 2);
  assert.deepEqual(receivedFilter, {
    initiationPackage: { $in: ['Basic', 'Standard', 'Premium'] },
    $or: [
      { paymentStatus: 'Paid' },
      {
        bankTransferStatus: { $in: ['Pending', 'Verified', 'Rejected'] },
        $or: [
          { paymentMethod: 'bank_transfer' },
          { bankTransferReference: { $exists: true, $ne: '' } },
          { bankTransferReceipt: { $exists: true, $ne: '' } },
        ],
      },
    ],
  });
});

test('approved applicants do not expose legacy unpaid Stripe selections as records', async (t) => {
  const originalFind = MembershipApplication.find;

  t.after(() => {
    MembershipApplication.find = originalFind;
  });

  const staleUnpaidStripeSelection = {
    _id: 'legacy-unpaid-stripe',
    status: 'Accepted',
    paymentStatus: 'Pending',
    paymentMethod: 'stripe',
    paymentReference: 'cs_test_abandoned',
    initiationPackage: 'Basic',
    paymentAmount: 224,
    toObject() {
      const { toObject, ...plainApplication } = this;
      return plainApplication;
    },
  };
  const paidStripePayment = {
    _id: 'paid-stripe-initiation',
    status: 'Accepted',
    paymentStatus: 'Paid',
    paymentMethod: 'stripe',
    initiationPackage: 'Premium',
    paymentAmount: 750,
  };
  const pendingBankTransfer = {
    _id: 'submitted-bank-transfer',
    status: 'Accepted',
    paymentStatus: 'Pending',
    paymentMethod: 'bank_transfer',
    bankTransferStatus: 'Pending',
    bankTransferReceipt: 'https://receipt.example.invalid/pending.jpg',
    initiationPackage: 'Standard',
    paymentAmount: 450,
  };

  MembershipApplication.find = () => ({
    sort: async () => [
      staleUnpaidStripeSelection,
      paidStripePayment,
      pendingBankTransfer,
    ],
  });

  const response = {
    code: 200,
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  await getApprovedApplications({}, response);

  assert.equal(response.code, 200);
  assert.equal(
    response.payload.applications[0].initiationPackage,
    undefined,
  );
  assert.equal(response.payload.applications[0].paymentAmount, undefined);
  assert.equal(response.payload.applications[0].paymentMethod, undefined);
  assert.equal(response.payload.applications[0].paymentReference, undefined);
  assert.equal(response.payload.applications[1].paymentAmount, 750);
  assert.equal(response.payload.applications[2].paymentAmount, 450);
});

test('verifies a bank transfer and sends an initiation receipt once', async (t) => {
  const originalFindById = MembershipApplication.findById;
  const originalUpdateOne = MembershipApplication.updateOne;
  const originalSendInitiationReceipt =
    InitiationReceiptMailer.sendInitiationPaymentReceiptEmail;
  const application = {
    _id: '64b000000000000000000003',
    status: 'Accepted',
    paymentStatus: 'Pending',
    paymentMethod: 'bank_transfer',
    paymentAmount: 450,
    initiationPackage: 'Standard',
    bankTransferStatus: 'Pending',
    bankTransferReference: 'bank_ref_test_003',
    fullName: 'Bank Transfer Member',
    email: 'bank-member@example.invalid',
  };
  const receiptRequests = [];

  t.after(() => {
    MembershipApplication.findById = originalFindById;
    MembershipApplication.updateOne = originalUpdateOne;
    InitiationReceiptMailer.sendInitiationPaymentReceiptEmail =
      originalSendInitiationReceipt;
  });

  MembershipApplication.findById = async () => application;
  MembershipApplication.updateOne = async (_filter, update) => {
    if (application.paymentStatus === 'Paid') {
      return { matchedCount: 0 };
    }
    Object.assign(application, update.$set);
    return { matchedCount: 1 };
  };
  InitiationReceiptMailer.sendInitiationPaymentReceiptEmail = async (receipt) => {
    assert.equal(application.paymentStatus, 'Paid');
    receiptRequests.push(receipt);
    return { id: 'receipt_test_only' };
  };

  const response = {
    code: 200,
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  await verifyInitiationBankTransfer(
    { params: { applicationId: String(application._id) } },
    response,
  );

  assert.equal(response.code, 200);
  assert.equal(response.payload.success, true);
  assert.equal(response.payload.receiptEmailSent, true);
  assert.equal(receiptRequests.length, 1);
  assert.equal(receiptRequests[0].email, 'bank-member@example.invalid');
  assert.equal(receiptRequests[0].packageName, 'Standard');
  assert.equal(receiptRequests[0].amount, 450);
  assert.equal(receiptRequests[0].paymentMethod, 'Bank transfer');

  const duplicateResponse = {
    code: 200,
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  await verifyInitiationBankTransfer(
    { params: { applicationId: String(application._id) } },
    duplicateResponse,
  );

  assert.equal(duplicateResponse.code, 400);
  assert.equal(receiptRequests.length, 1);
});

test('marks an application fee paid without approving the membership application', async (t) => {
  const originalFindById = MembershipApplication.findById;
  const originalUpdateOne = MembershipApplication.updateOne;
  const application = {
    _id: '64b000000000000000000002',
    status: 'Payment Pending',
    applicationFeeStatus: 'Pending',
    applicationFeeAmount: 12,
    applicationFeeReference: 'cs_test_fee',
  };

  t.after(() => {
    MembershipApplication.findById = originalFindById;
    MembershipApplication.updateOne = originalUpdateOne;
  });

  MembershipApplication.findById = async () => application;
  MembershipApplication.updateOne = async (filter, update) => {
    if (filter.status === 'Payment Pending') {
      application.status = update.$set.status;
    } else {
      Object.assign(application, update.$set);
    }
    return { matchedCount: 1 };
  };

  await processMembershipCheckout(
    paidSession({
      id: 'cs_test_fee',
      amount_total: 1_200,
      metadata: {
        applicationId: String(application._id),
        paymentType: 'application_fee',
        expectedAmountCents: '1200',
      },
    }),
  );

  assert.equal(application.applicationFeeStatus, 'Paid');
  assert.equal(application.applicationFeeAmount, 12);
  assert.equal(application.applicationFeePaymentMethod, 'stripe');
  assert.equal(application.status, 'Pending');
});

test('records paid consultations idempotently and validates the original amount', async (t) => {
  const originalFindOne = Consultation.findOne;
  const originalFindOneAndUpdate = Consultation.findOneAndUpdate;
  let record = {
    stripeSessionId: 'cs_test_consultation',
    amount: 15,
    currency: 'USD',
    paymentMethod: 'stripe',
    paymentStatus: 'pending',
  };
  let writes = 0;

  t.after(() => {
    Consultation.findOne = originalFindOne;
    Consultation.findOneAndUpdate = originalFindOneAndUpdate;
  });

  Consultation.findOne = async () => record;
  Consultation.findOneAndUpdate = async (_filter, update) => {
    writes += 1;
    record = { ...record, ...update.$set };
    return record;
  };

  const session = paidSession({
    id: 'cs_test_consultation',
    amount_total: 1_500,
    metadata: {
      paymentType: 'consultation',
      consultationType: 'Ikin',
      expectedAmountCents: '1500',
    },
  });

  await processCompletedConsultationCheckout(session);
  assert.equal(record.paymentStatus, 'paid');
  assert.equal(record.paymentMethod, 'stripe');
  assert.equal(record.amount, 15);
  assert.equal(record.consultationType, 'Ikin');
  assert.equal(writes, 1);

  await processCompletedConsultationCheckout(session);
  assert.equal(writes, 1);

  record.paymentStatus = 'pending';
  record.amount = 16;
  await assert.rejects(
    processCompletedConsultationCheckout(session),
    /does not match its payment record/,
  );
  assert.equal(writes, 1);
});

test('dispatches a paid consultation session through the shared Stripe worker', async (t) => {
  const originalFindOne = Consultation.findOne;
  const originalFindOneAndUpdate = Consultation.findOneAndUpdate;
  let record = {
    stripeSessionId: 'cs_test_consultation_dispatch',
    amount: 15,
    currency: 'USD',
    paymentMethod: 'stripe',
    paymentStatus: 'pending',
  };

  t.after(() => {
    Consultation.findOne = originalFindOne;
    Consultation.findOneAndUpdate = originalFindOneAndUpdate;
  });

  Consultation.findOne = async () => record;
  Consultation.findOneAndUpdate = async (_filter, update) => {
    record = { ...record, ...update.$set };
    return record;
  };

  await processStripeCheckoutSession(
    paidSession({
      id: 'cs_test_consultation_dispatch',
      amount_total: 1_500,
      metadata: {
        paymentType: 'consultation',
        consultationType: 'Ikin',
        expectedAmountCents: '1500',
      },
    }),
  );

  assert.equal(record.paymentStatus, 'paid');
  assert.equal(record.paymentMethod, 'stripe');
  assert.equal(record.consultationType, 'Ikin');
  assert.equal(record.amount, 15);
});

test('creates consultation Stripe checkout with the configured price and return URLs', async (t) => {
  const originalCreate = stripeSessionsPrototype.create;
  const originalPricingFindOne = Pricing.findOne;
  const originalConsultationCreate = Consultation.create;
  const server = app.listen(0, '127.0.0.1');
  let checkoutParameters;
  let createdRecord;

  t.after(async () => {
    stripeSessionsPrototype.create = originalCreate;
    Pricing.findOne = originalPricingFindOne;
    Consultation.create = originalConsultationCreate;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  stripeSessionsPrototype.create = async (parameters) => {
    checkoutParameters = parameters;
    return {
      id: 'cs_test_consultation_checkout',
      url: 'https://checkout.stripe.com/test-consultation',
    };
  };
  Pricing.findOne = async () => ({
    opeleConsultation: 10,
    ikinConsultation: 15,
    oneHourConsultation: 100,
  });
  Consultation.create = async (record) => {
    createdRecord = record;
    return record;
  };

  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const response = await fetch(
    `http://127.0.0.1:${address.port}/api/consultations/stripe?type=Ikin`,
    { redirect: 'manual' },
  );

  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get('location'),
    'https://checkout.stripe.com/test-consultation',
  );
  assert.equal(checkoutParameters.mode, 'payment');
  assert.equal(checkoutParameters.line_items[0].price_data.unit_amount, 1_500);
  assert.equal(checkoutParameters.metadata.paymentType, 'consultation');
  assert.equal(checkoutParameters.metadata.consultationType, 'Ikin');
  assert.equal(checkoutParameters.metadata.expectedAmountCents, '1500');
  assert.equal(
    checkoutParameters.success_url,
    'https://frontend.example.invalid/consultation-payment-success?session_id={CHECKOUT_SESSION_ID}',
  );
  assert.equal(checkoutParameters.cancel_url, 'https://frontend.example.invalid/consultation');
  assert.equal(createdRecord.amount, 15);
  assert.equal(createdRecord.paymentStatus, 'pending');
});

test('records consultation bank transfers as pending and retains receipt details', async (t) => {
  const originalPricingFindOne = Pricing.findOne;
  const originalConsultationCreate = Consultation.create;
  let createdRecord;

  t.after(() => {
    Pricing.findOne = originalPricingFindOne;
    Consultation.create = originalConsultationCreate;
  });

  Pricing.findOne = async () => ({
    opeleConsultation: 10,
    ikinConsultation: 15,
    oneHourConsultation: 100,
  });
  Consultation.create = async (record) => {
    createdRecord = { _id: 'consultation-bank-transfer-test', ...record };
    return createdRecord;
  };

  const response = {
    code: 200,
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  await bankTransferConsultation(
    {
      body: {
        type: 'Ikin',
        images: ['private-consultation-receipts-0123456789abcdef'],
      },
    },
    response,
  );

  assert.equal(response.code, 200);
  assert.equal(response.payload.success, true);
  assert.equal(response.payload.paymentMethod, 'bank_transfer');
  assert.equal(response.payload.paymentStatus, 'pending');
  assert.equal(response.payload.bankTransferStatus, 'pending');
  assert.equal(createdRecord.amount, 15);
  assert.equal(
    createdRecord.bankTransferReceipt,
    'private-consultation-receipts-0123456789abcdef',
  );
  assert.equal(
    createdRecord.bankTransferReceiptPublicId,
    'private-consultation-receipts-0123456789abcdef',
  );
  assert.equal(response.payload.bankTransferReceipt, undefined);
});

test('Admin consultation list includes bank transfers but only paid Stripe records', async (t) => {
  const originalFind = Consultation.find;
  let receivedFilter;

  t.after(() => {
    Consultation.find = originalFind;
  });

  Consultation.find = (filter) => {
    receivedFilter = filter;
    return {
      sort() {
        return this;
      },
      lean: async () => [],
    };
  };

  const response = {
    code: 200,
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  await getAllConsultations({}, response);

  assert.equal(response.code, 200);
  assert.deepEqual(receivedFilter, {
    $or: [
      { paymentMethod: 'bank_transfer' },
      { paymentMethod: 'stripe', paymentStatus: 'paid' },
    ],
  });
});
