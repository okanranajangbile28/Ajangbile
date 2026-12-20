const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET =
  'local_private_media_test_secret_with_more_than_32_characters';
process.env.CLOUDINARY_CLOUD_NAME = 'ajangbile-test';
process.env.CLOUDINARY_API_KEY = 'local-test-api-key';
process.env.CLOUDINARY_API_SECRET =
  'local_private_media_cloudinary_secret_only';
process.env.RESEND_API_KEY = 're_local_private_media_test_only';

const User = require('../dist/models/userModel').default;
const Pricing = require('../dist/models/pricingModel').default;
const MembershipApplication =
  require('../dist/models/membershipApplicationModel').default;
const MemberSignupRequest =
  require('../dist/models/memberSignupRequest').default;
const Order = require('../dist/models/orderModel').default;
const Product = require('../dist/models/productsModel').default;
const bcrypt = require('bcrypt');
const cloudinary = require('cloudinary').v2;
const sharp = require('sharp');
const { uploadPhoto, cloudUpload } = require('../dist/controllers/imageHandler');
const { protect, restrictTo } = require('../dist/controllers/authControllers');
const {
  createApplication,
  submitApplicationFeeBankTransfer,
} = require('../dist/controllers/membershipApplicationController');
const { signupRequest } = require('../dist/controllers/memberSignupController');
const {
  uploadInitiationBankTransferReceipt,
  submitInitiationBankTransfer,
} = require('../dist/controllers/paymentController');
const {
  uploadBankTransferReceipt,
  createBankTransferOrder,
} = require('../dist/controllers/orderController');
const orderRouter = require('../dist/routes/orderRoute').default;
const media = require('../dist/utils/privateCloudinaryMedia');
const {
  buildLegacyMediaAuditPipeline,
  classifyLegacyMediaReference,
} = require('../dist/scripts/auditLegacyPrivateMedia');
const {
  buildMigrationReferenceFilter,
  buildMigrationReferenceUpdate,
  buildConfidentialFolderMigrationCandidate,
  createLegacyPrivateTargetPublicId,
  hasCompatibleCompanionPublicId,
  isCloudinaryNotFound,
  isConfidentialCloudinaryAsset,
  normalizeCloudinaryImageFormat,
  parseLegacyCloudinaryImageUrl,
} = require('../dist/scripts/migrateLegacyPrivateMedia');

const tokenFor = (id) =>
  jwt.sign(
    { id, type: 'website-user' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '5m' },
  );

test('authenticated upload tokens are scoped, temporary and do not contain document URLs', () => {
  const publicId =
    'private-membership-payment-receipts-0123456789abcdef0123456789abcdef';
  const token = media.createPrivateUploadToken(
    publicId,
    'initiation-transfer-receipt',
  );

  assert.equal(
    media.verifyPrivateUploadToken(token, 'initiation-transfer-receipt'),
    publicId,
  );
  assert.ok(!token.includes('res.cloudinary.com'));
  assert.throws(() =>
    media.verifyPrivateUploadToken(token, 'order-transfer-receipt'),
  );
  assert.throws(() =>
    media.verifyPrivateUploadToken(
      token,
      'initiation-transfer-receipt',
      Math.floor(Date.now() / 1000) + 60 * 60,
    ),
  );
});

test('shop receipt upload route returns an opaque scoped token accepted by order creation', async (t) => {
  const app = express();
  const server = app.listen(0, '127.0.0.1');
  const originalUploadStream = cloudinary.uploader.upload_stream;
  let receivedOptions;

  t.after(async () => {
    cloudinary.uploader.upload_stream = originalUploadStream;
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  cloudinary.uploader.upload_stream = (options, callback) => {
    receivedOptions = options;
    return {
      end() {
        callback(null, {
          public_id: `${options.folder}/${options.public_id}`,
          secure_url: `https://res.cloudinary.com/demo/image/authenticated/${options.public_id}.webp`,
        });
      },
      on() {},
    };
  };

  app.use('/api/order', orderRouter);
  await new Promise((resolve) => server.once('listening', resolve));

  const image = await sharp({
    create: {
      width: 1,
      height: 1,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('image', new Blob([image], { type: 'image/png' }), 'receipt.png');

  const response = await fetch(
    `http://127.0.0.1:${server.address().port}/api/order/bank-transfer/receipt`,
    { method: 'POST', body: form },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(receivedOptions.type, 'authenticated');
  assert.ok(payload.receiptToken);
  assert.equal(payload.receiptUrl, payload.receiptToken);
  assert.ok(!JSON.stringify(payload).includes('res.cloudinary.com'));
  assert.equal(
    media.verifyPrivateUploadToken(payload.receiptToken, 'order-transfer-receipt'),
    receivedOptions.folder + '/' + receivedOptions.public_id,
  );
});

test('public product-image uploads retain the existing public Cloudinary delivery type', async (t) => {
  const app = express();
  const server = app.listen(0, '127.0.0.1');
  const originalUploadStream = cloudinary.uploader.upload_stream;
  const receivedOptions = [];

  t.after(async () => {
    cloudinary.uploader.upload_stream = originalUploadStream;
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  cloudinary.uploader.upload_stream = (options, callback) => {
    receivedOptions.push(options);
    return {
      end() {
        callback(null, {
          public_id: `${options.folder}/${options.public_id}`,
          secure_url: `https://res.cloudinary.com/demo/image/upload/${options.public_id}.webp`,
        });
      },
      on() {},
    };
  };

  app.post('/product-image', uploadPhoto(), cloudUpload('products'), (req, res) =>
    res.json({ image: req.body.images[0] }),
  );
  app.post(
    '/private-image',
    uploadPhoto(),
    cloudUpload('membership/passports', { deliveryType: 'authenticated' }),
    (req, res) => res.json({ image: req.body.images[0] }),
  );
  for (const folder of ['users', 'announcements', 'iledi-ogboni-posts']) {
    app.post(
      `/private-${folder}`,
      uploadPhoto(),
      cloudUpload(folder, { deliveryType: 'authenticated' }),
      (req, res) => res.json({ image: req.body.images[0] }),
    );
  }
  app.post(
    '/unsafe-announcement',
    uploadPhoto(),
    cloudUpload('announcements'),
    (req, res) => res.json({ image: req.body.images[0] }),
  );

  await new Promise((resolve) => server.once('listening', resolve));
  const image = await sharp({
    create: {
      width: 1,
      height: 1,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .png()
    .toBuffer();
  const makeForm = () => {
    const form = new FormData();
    form.append('image', new Blob([image], { type: 'image/png' }), 'fixture.png');
    return form;
  };

  const response = await fetch(
    `http://127.0.0.1:${server.address().port}/product-image`,
    { method: 'POST', body: makeForm() },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(receivedOptions[0].type, 'upload');
  assert.equal(receivedOptions[0].folder, 'products');
  assert.match(payload.image, /^https:\/\/res\.cloudinary\.com\//);

  const privateResponse = await fetch(
    `http://127.0.0.1:${server.address().port}/private-image`,
    { method: 'POST', body: makeForm() },
  );
  const privatePayload = await privateResponse.json();

  assert.equal(privateResponse.status, 200);
  assert.equal(receivedOptions[1].type, 'authenticated');
  assert.equal(receivedOptions[1].format, 'webp');
  assert.match(privatePayload.image, /^membership\/passports\/private-/);
  assert.ok(!privatePayload.image.startsWith('https://'));

  for (const [folder, index] of [
    ['users', 2],
    ['announcements', 3],
    ['iledi-ogboni-posts', 4],
  ]) {
    const privateFolderResponse = await fetch(
      `http://127.0.0.1:${server.address().port}/private-${folder}`,
      { method: 'POST', body: makeForm() },
    );
    const privateFolderPayload = await privateFolderResponse.json();
    assert.equal(privateFolderResponse.status, 200);
    assert.equal(receivedOptions[index].folder, folder);
    assert.equal(receivedOptions[index].type, 'authenticated');
    assert.match(privateFolderPayload.image, new RegExp(`^${folder}/private-`));
    assert.ok(!privateFolderPayload.image.startsWith('https://'));
  }

  const unsafeResponse = await fetch(
    `http://127.0.0.1:${server.address().port}/unsafe-announcement`,
    { method: 'POST', body: makeForm() },
  );
  assert.equal(unsafeResponse.status, 500);
  assert.equal(receivedOptions.length, 5);
});

test('Cloudinary administrator download links are authenticated and expire within one hour', () => {
  const now = Math.floor(Date.now() / 1000);
  const url = new URL(
    media.createPrivateMediaDeliveryUrl(
      'private-membership-passports-0123456789abcdef',
    ),
  );

  assert.equal(url.hostname, 'api.cloudinary.com');
  assert.equal(url.pathname, '/v1_1/ajangbile-test/image/download');
  assert.equal(url.searchParams.get('type'), 'authenticated');
  assert.equal(url.searchParams.get('format'), 'webp');
  assert.ok(Number(url.searchParams.get('expires_at')) > now);
  assert.ok(Number(url.searchParams.get('expires_at')) <= now + 60 * 60);
  assert.ok(url.searchParams.get('signature'));

  const legacyUrl = new URL(
    media.createPrivateMediaDeliveryUrl(
      `private-legacy/jpg/${'a'.repeat(64)}`,
    ),
  );
  assert.equal(legacyUrl.searchParams.get('format'), 'jpg');
  assert.throws(() =>
    media.createPrivateMediaDeliveryUrl(
      `private-legacy/not-a-format/${'a'.repeat(64)}`,
    ),
  );
});

test('membership applications store private asset IDs and omit document references from public responses', async (t) => {
  const originalUploadStream = cloudinary.uploader.upload_stream;
  const originalPricingFindOne = Pricing.findOne;
  const originalApplicationCreate = MembershipApplication.create;
  const uploadedOptions = [];
  let createdApplication;

  t.after(() => {
    cloudinary.uploader.upload_stream = originalUploadStream;
    Pricing.findOne = originalPricingFindOne;
    MembershipApplication.create = originalApplicationCreate;
  });

  cloudinary.uploader.upload_stream = (options, callback) => {
    uploadedOptions.push(options);
    return {
      end() {
        callback(null, {
          public_id: `${options.folder}/${options.public_id}`,
          secure_url: `https://res.cloudinary.com/demo/image/authenticated/${options.public_id}.webp`,
        });
      },
      on() {},
    };
  };
  Pricing.findOne = async () => ({ applicationFee: 25 });
  MembershipApplication.create = async (document) => {
    createdApplication = { ...document, _id: 'application-private-media-test' };
    return createdApplication;
  };

  const response = {
    code: 0,
    headers: {},
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
  };

  await createApplication(
    {
      body: { fullName: 'Fixture Applicant' },
      files: {
        passportPhoto: [{ buffer: Buffer.from('fixture-photo') }],
        signature: [{ buffer: Buffer.from('fixture-signature') }],
      },
    },
    response,
  );

  assert.equal(response.code, 201);
  assert.equal(response.payload.application, undefined);
  assert.equal(response.payload.applicationId, 'application-private-media-test');
  assert.match(createdApplication.photo, /^membership\/passports\//);
  assert.match(createdApplication.signature, /^membership\/signatures\//);
  assert.equal(uploadedOptions.length, 2);
  assert.ok(uploadedOptions.every((options) => options.type === 'authenticated'));
  assert.ok(uploadedOptions.every((options) => options.format === 'webp'));
  assert.ok(!JSON.stringify(response.payload).includes('res.cloudinary.com'));
});

test('member signup responses omit the protected applicant photo reference', async (t) => {
  const originalHash = bcrypt.hash;
  const originalRequestExists = MemberSignupRequest.exists;
  const originalUserExists = User.exists;
  const originalRequestCreate = MemberSignupRequest.create;
  let createdRequest;

  t.after(() => {
    bcrypt.hash = originalHash;
    MemberSignupRequest.exists = originalRequestExists;
    User.exists = originalUserExists;
    MemberSignupRequest.create = originalRequestCreate;
  });

  bcrypt.hash = async () => 'local-fixture-password-hash';
  MemberSignupRequest.exists = async () => false;
  User.exists = async () => false;
  MemberSignupRequest.create = async (document) => {
    createdRequest = { _id: 'member-signup-private-media-test', ...document };
    return createdRequest;
  };

  const response = {
    code: 0,
    headers: {},
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  await signupRequest(
    {
      body: {
        fullname: 'Fixture Applicant',
        username: 'fixture-applicant',
        email: 'fixture@example.invalid',
        phone: '+2348000000000',
        gender: 'Other',
        occupation: 'Teacher',
        state: 'Ogun',
        localGovernment: 'Abeokuta South',
        city: 'Abeokuta',
        address: 'Fixture address',
        password: 'FixturePassword123',
        images: ['private-member-signups-0123456789abcdef'],
      },
    },
    response,
  );

  assert.equal(response.code, 201);
  assert.equal(
    createdRequest.photo,
    'private-member-signups-0123456789abcdef',
  );
  assert.equal(response.payload.request, undefined);
  assert.equal(response.payload.photo, undefined);
  assert.equal(response.payload.requestId, 'member-signup-private-media-test');
});

test('application-fee transfer receipt submission stores a protected ID and returns no receipt URL', async (t) => {
  const originalUploadStream = cloudinary.uploader.upload_stream;
  const originalApplicationFindById = MembershipApplication.findById;
  const originalPricingFindOne = Pricing.findOne;
  const application = {
    _id: '507f1f77bcf86cd799439011',
    applicationFeeStatus: 'Pending',
    save: async () => {},
  };

  t.after(() => {
    cloudinary.uploader.upload_stream = originalUploadStream;
    MembershipApplication.findById = originalApplicationFindById;
    Pricing.findOne = originalPricingFindOne;
  });

  cloudinary.uploader.upload_stream = (options, callback) => ({
    end() {
      callback(null, {
        public_id: `${options.folder}/${options.public_id}`,
        secure_url: `https://res.cloudinary.com/demo/image/authenticated/${options.public_id}.webp`,
      });
    },
    on() {},
  });
  MembershipApplication.findById = async () => application;
  Pricing.findOne = async () => ({ applicationFee: 25 });

  const response = {
    code: 0,
    headers: {},
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
  };

  await submitApplicationFeeBankTransfer(
    {
      get(name) {
        return {
          'x-application-id': application._id,
          'x-application-receipt-authorization': require('../dist/utils/applicationReceiptAuthorization').createApplicationReceiptAuthorization(
            application._id,
          ),
        }[name.toLowerCase()];
      },
      body: {
        applicationId: application._id,
      },
      files: {
        applicationFeeReceipt: [{ buffer: Buffer.from('fixture-receipt') }],
      },
    },
    response,
  );

  assert.equal(response.code, 200);
  assert.equal(response.payload.application, undefined);
  assert.equal(response.payload.receiptUrl, undefined);
  assert.match(application.applicationFeeBankTransferReceipt, /^membership\//);
  assert.equal(
    application.applicationFeeBankTransferReceipt,
    application.applicationFeeBankTransferReceiptPublicId,
  );
  assert.ok(!JSON.stringify(response.payload).includes('res.cloudinary.com'));
});

test('initiation and order receipt upload APIs return submission tokens instead of media URLs', async () => {
  const makeResponse = () => ({
    code: 0,
    headers: {},
    payload: undefined,
    status(code) {
      this.code = code;
      return this;
    },
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  });

  const initiationResponse = makeResponse();
  await uploadInitiationBankTransferReceipt(
    {
      body: {
        images: ['private-membership-payment-receipts-0123456789abcdef'],
      },
    },
    initiationResponse,
  );

  assert.equal(initiationResponse.code, 200);
  assert.equal(
    initiationResponse.payload.receiptUrl,
    initiationResponse.payload.receiptToken,
  );
  assert.ok(!initiationResponse.payload.receiptToken.startsWith('https://'));
  assert.equal(
    media.verifyPrivateUploadToken(
      initiationResponse.payload.receiptToken,
      'initiation-transfer-receipt',
    ),
    'private-membership-payment-receipts-0123456789abcdef',
  );

  const orderResponse = makeResponse();
  await uploadBankTransferReceipt(
    {
      body: {
        images: ['private-bank-transfer-receipts-0123456789abcdef'],
      },
    },
    orderResponse,
    (error) => {
      if (error) throw error;
    },
  );

  assert.equal(orderResponse.code, 200);
  assert.equal(orderResponse.payload.url, undefined);
  assert.equal(
    media.verifyPrivateUploadToken(
      orderResponse.payload.receiptToken,
      'order-transfer-receipt',
    ),
    'private-bank-transfer-receipts-0123456789abcdef',
  );
  assert.ok(!JSON.stringify(orderResponse.payload).includes('res.cloudinary.com'));
});

test('initiation bank-transfer submission verifies its token and stores only the private asset ID', async (t) => {
  const originalApplicationFindById = MembershipApplication.findById;
  const originalPricingFindOne = Pricing.findOne;
  const application = {
    _id: 'membership-payment-test',
    status: 'Accepted',
    paymentStatus: 'Pending',
    async save() {},
  };

  t.after(() => {
    MembershipApplication.findById = originalApplicationFindById;
    Pricing.findOne = originalPricingFindOne;
  });

  MembershipApplication.findById = async () => application;
  Pricing.findOne = async () => ({
    basicInitiation: 224,
    standardInitiation: 450,
    premiumInitiation: 750,
  });

  const receiptToken = media.createPrivateUploadToken(
    'private-membership-payment-receipts-0123456789abcdef',
    'initiation-transfer-receipt',
  );
  const response = {
    code: 0,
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

  await submitInitiationBankTransfer(
    {
      body: {
        applicationId: application._id,
        packageName: 'Standard',
        receiptToken,
        transferReference: 'LOCAL-TRANSFER-REFERENCE',
      },
    },
    response,
  );

  assert.equal(response.code, 200);
  assert.equal(
    application.bankTransferReceipt,
    'private-membership-payment-receipts-0123456789abcdef',
  );
  assert.equal(
    application.bankTransferReceiptPublicId,
    'private-membership-payment-receipts-0123456789abcdef',
  );
  assert.equal(application.paymentAmount, 450);
  assert.ok(!JSON.stringify(response.payload).includes('res.cloudinary.com'));
});

test('shop bank-transfer order creation verifies the receipt token and stores the private asset ID', async (t) => {
  const app = express();
  const server = app.listen(0, '127.0.0.1');
  const originalProductFindById = Product.findById;
  const originalOrderCreate = Order.create;
  let createdOrder;

  t.after(async () => {
    Product.findById = originalProductFindById;
    Order.create = originalOrderCreate;
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  Product.findById = async (id) => ({
    _id: id,
    productName: 'Fixture Product',
    price: 12,
    images: ['https://res.cloudinary.com/demo/image/upload/product.webp'],
  });
  Order.create = async (document) => {
    createdOrder = document;
    return { _id: 'fixture-order-id', ...document };
  };

  const receiptToken = media.createPrivateUploadToken(
    'private-bank-transfer-receipts-0123456789abcdef',
    'order-transfer-receipt',
  );
  app.use(express.json());
  app.post('/order', createBankTransferOrder);
  await new Promise((resolve) => server.once('listening', resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/order`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
        cart: [{ productID: 'fixture-product-id', amount: 2 }],
        shippingInfo: {
          firstName: 'Fixture',
          lastName: 'Buyer',
          email: 'buyer@example.invalid',
          phoneNumber: '+2348000000000',
          address: 'Fixture address',
          city: 'Abeokuta',
          state: 'Ogun',
          shippingFee: 5,
        },
        receiptToken,
        bankTransferReference: 'FIXTURE-TRANSFER',
      }),
  });
  const payload = await response.json();

  assert.equal(response.status, 201);
  assert.equal(
    createdOrder.bankTransferReceipt,
    'private-bank-transfer-receipts-0123456789abcdef',
  );
  assert.equal(payload.order.id, 'fixture-order-id');
  assert.equal(payload.bankTransferReceipt, undefined);
  assert.ok(!JSON.stringify(payload).includes('res.cloudinary.com'));
});

test('anonymous and ordinary registered users cannot receive administrator document links', async (t) => {
  const app = express();
  const server = app.listen(0, '127.0.0.1');
  const originalFindById = User.findById;

  t.after(async () => {
    User.findById = originalFindById;
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  app.use(cookieParser());
  app.get(
    '/admin-document',
    protect,
    restrictTo('admin', 'developer'),
    media.secureAdminMediaResponse,
    (_req, res) =>
      res.json({
        application: {
          photo: 'private-membership-passports-0123456789abcdef',
          photoPublicId: 'private-membership-passports-0123456789abcdef',
          signature: 'private-membership-signatures-0123456789abcdef',
          image: 'private-announcements-0123456789abcdef',
        },
      }),
  );

  await new Promise((resolve) => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const anonymous = await fetch(`${origin}/admin-document`);
  assert.equal(anonymous.status, 401);

  User.findById = (id) => ({
    select: async () => ({
      _id: id,
      role: 'member',
      active: true,
      changedPasswordAfter: () => false,
    }),
  });
  const member = await fetch(`${origin}/admin-document`, {
    headers: { Authorization: `Bearer ${tokenFor('64b000000000000000000041')}` },
  });
  assert.equal(member.status, 403);

  User.findById = (id) => ({
    select: async () => ({
      _id: id,
      role: 'admin',
      active: true,
      changedPasswordAfter: () => false,
    }),
  });
  const admin = await fetch(`${origin}/admin-document`, {
    headers: { Authorization: `Bearer ${tokenFor('64b000000000000000000042')}` },
  });
  const payload = await admin.json();

  assert.equal(admin.status, 200);
  assert.equal(admin.headers.get('cache-control'), 'private, no-store, max-age=0');
  assert.equal(payload.application.photoPublicId, undefined);
  assert.match(payload.application.photo, /^https:\/\/api\.cloudinary\.com\//);
  assert.match(payload.application.signature, /^https:\/\/api\.cloudinary\.com\//);
  assert.match(payload.application.image, /^https:\/\/api\.cloudinary\.com\//);
  assert.ok(payload.application.photo.includes('expires_at='));

  const cookieAdminToken = tokenFor('64b000000000000000000043');
  const cookieAdmin = await fetch(`${origin}/admin-document`, {
    headers: { Cookie: `jwt=${cookieAdminToken}` },
  });
  assert.equal(cookieAdmin.status, 200);

  User.findById = (id) => ({
    select: async () => ({
      _id: id,
      role: 'admin',
      active: false,
      changedPasswordAfter: () => false,
    }),
  });
  const deactivated = await fetch(`${origin}/admin-document`, {
    headers: {
      Authorization: `Bearer ${tokenFor('64b000000000000000000044')}`,
    },
  });
  assert.equal(deactivated.status, 401);

  const expiredToken = jwt.sign(
    { id: '64b000000000000000000045', type: 'website-user' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: -1 },
  );
  const expired = await fetch(`${origin}/admin-document`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  assert.equal(expired.status, 401);
});

test('approved members receive expiring links for private announcements, feed posts, and profile photos', async (t) => {
  const app = express();
  const server = app.listen(0, '127.0.0.1');
  app.get(
    '/private-media',
    (req, _res, next) => {
      req.ogboniMember = { approved: true };
      next();
    },
    media.secureApprovedMemberMediaResponse,
    (_req, res) =>
      res.json({
        announcement: { image: 'announcements/private-announcements-example' },
        post: { image: 'iledi-ogboni-posts/private-iledi-ogboni-posts-example' },
        member: { photo: 'users/private-users-example' },
      }),
  );
  app.get('/private-media-anonymous', media.secureApprovedMemberMediaResponse, (_req, res) =>
    res.json({ image: 'announcements/private-announcements-example' }),
  );
  await new Promise((resolve) => server.once('listening', resolve));

  t.after(async () => {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  const origin = `http://127.0.0.1:${server.address().port}`;
  const anonymous = await fetch(`${origin}/private-media-anonymous`);
  assert.equal(anonymous.status, 403);

  const response = await fetch(`${origin}/private-media`);
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
  for (const reference of [
    payload.announcement.image,
    payload.post.image,
    payload.member.photo,
  ]) {
    assert.match(reference, /^https:\/\/api\.cloudinary\.com\//);
    assert.ok(reference.includes('expires_at='));
  }
});

test('legacy public Cloudinary assets remain countable without emitting record data', () => {
  assert.equal(
    classifyLegacyMediaReference(
      'https://res.cloudinary.com/demo/image/upload/v1/member-signups/example.webp',
    ),
    'publicCloudinaryUrls',
  );
  assert.equal(
    classifyLegacyMediaReference('private-membership-passports-0123456789abcdef'),
    'protectedPublicIds',
  );
  assert.equal(
    classifyLegacyMediaReference(
      'announcements/private-announcements-0123456789abcdef',
    ),
    'protectedPublicIds',
  );
  assert.equal(
    classifyLegacyMediaReference('users/private-users-0123456789abcdef'),
    'protectedPublicIds',
  );
  assert.equal(
    classifyLegacyMediaReference(
      'iledi-ogboni-posts/private-iledi-ogboni-posts-0123456789abcdef',
    ),
    'protectedPublicIds',
  );
  assert.equal(
    classifyLegacyMediaReference(`private-legacy/jpg/${'a'.repeat(64)}`),
    'protectedPublicIds',
  );
  assert.equal(classifyLegacyMediaReference(''), 'empty');

  const pipeline = buildLegacyMediaAuditPipeline('photo');
  const serialized = JSON.stringify(pipeline);
  assert.ok(!serialized.includes('$merge'));
  assert.ok(!serialized.includes('$out'));
  assert.ok(!serialized.includes('_id: 1'));
});

test('legacy Cloudinary migration parser isolates existing asset IDs and produces stable private IDs', () => {
  const parsed = parseLegacyCloudinaryImageUrl(
    'https://res.cloudinary.com/ajangbile/image/upload/c_fill,w_400/v1720000012/membership/passports/applicant-photo.jpg?x=1',
    'ajangbile',
  );

  assert.deepEqual(parsed, {
    cloudName: 'ajangbile',
    publicId: 'membership/passports/applicant-photo',
    format: 'jpg',
  });
  assert.equal(
    createLegacyPrivateTargetPublicId(
      parsed.cloudName,
      parsed.publicId,
      parsed.format,
    ),
    createLegacyPrivateTargetPublicId(
      parsed.cloudName,
      parsed.publicId,
      parsed.format,
    ),
  );
  assert.match(
    createLegacyPrivateTargetPublicId(
      parsed.cloudName,
      parsed.publicId,
      parsed.format,
    ),
    /^private-legacy\/jpg\/[a-f0-9]{64}$/,
  );
  assert.equal(
    parseLegacyCloudinaryImageUrl(
      'https://res.cloudinary.com/other/image/upload/v1720000012/membership/passports/applicant-photo.jpg',
      'ajangbile',
    ),
    undefined,
  );
  assert.equal(
    parseLegacyCloudinaryImageUrl(
      'https://res.cloudinary.com/ajangbile/image/upload/membership/passports/applicant-photo.jpg',
      'ajangbile',
    ),
    undefined,
  );
});

test('confidential Cloudinary inventory recognizes only reserved private folders and IDs', () => {
  assert.equal(
    isConfidentialCloudinaryAsset({
      asset_folder: 'membership/passports',
      public_id: 'applicant-photo',
    }),
    true,
  );
  assert.equal(
    isConfidentialCloudinaryAsset({
      folder: 'member-signups',
      public_id: 'legacy-photo',
    }),
    true,
  );
  assert.equal(
    isConfidentialCloudinaryAsset({
      public_id: 'private-membership-signatures-0123456789abcdef',
    }),
    true,
  );
  assert.equal(
    isConfidentialCloudinaryAsset({
      asset_folder: 'announcements',
      public_id: 'announcements/private-announcements-0123456789abcdef',
    }),
    true,
  );
  assert.equal(
    isConfidentialCloudinaryAsset({
      asset_folder: 'iledi-ogboni-posts',
      public_id: 'iledi-ogboni-posts/private-iledi-ogboni-posts-0123456789abcdef',
    }),
    true,
  );
  assert.equal(
    isConfidentialCloudinaryAsset({
      asset_folder: 'users',
      public_id: 'users/private-users-0123456789abcdef',
    }),
    true,
  );
  assert.equal(
    isConfidentialCloudinaryAsset({
      asset_folder: 'users',
      public_id: 'users/legacy-member-photo',
    }),
    true,
  );
  assert.equal(
    isConfidentialCloudinaryAsset({
      asset_folder: 'products',
      public_id: 'products/heritage-book',
    }),
    false,
  );
  assert.equal(normalizeCloudinaryImageFormat('JPEG'), 'jpg');
  assert.equal(normalizeCloudinaryImageFormat('webp'), 'webp');
  assert.equal(normalizeCloudinaryImageFormat('svg'), undefined);
});

test('private media migration recognizes nested Cloudinary 404 responses as missing assets', () => {
  assert.equal(
    isCloudinaryNotFound({
      error: {
        http_code: 404,
        message: 'Resource not found',
      },
    }),
    true,
  );
  assert.equal(isCloudinaryNotFound({ response: { status: 404 } }), true);
  assert.equal(
    isCloudinaryNotFound({ error: { http_code: 403 } }),
    false,
  );
});

test('unreferenced confidential-folder assets become private migration candidates', () => {
  const candidate = buildConfidentialFolderMigrationCandidate(
    'ajangbile',
    {
      asset_folder: 'membership/passports',
      public_id: 'membership/passports/legacy-photo',
      format: 'jpg',
      secure_url:
        'https://res.cloudinary.com/ajangbile/image/upload/v1720000012/membership/passports/legacy-photo.jpg',
    },
    false,
  );

  assert.ok(candidate);
  assert.equal(candidate.references.length, 0);
  assert.equal(candidate.conflictingPublicReferences, 0);
  assert.deepEqual(candidate.legacyPublicUrls, [
    'https://res.cloudinary.com/ajangbile/image/upload/v1720000012/membership/passports/legacy-photo.jpg',
  ]);
  assert.match(candidate.targetPublicId, /^private-legacy\/jpg\/[a-f0-9]{64}$/);
  assert.equal(
    buildConfidentialFolderMigrationCandidate(
      'ajangbile',
      {
        asset_folder: 'membership/passports',
        public_id: 'membership/passports/shared-photo',
        format: 'png',
      },
      true,
    )?.conflictingPublicReferences,
    1,
  );
  assert.equal(
    buildConfidentialFolderMigrationCandidate(
      'ajangbile',
      {
        asset_folder: 'products',
        public_id: 'products/heritage-book',
        format: 'jpg',
      },
      false,
    ),
    undefined,
  );
});

test('legacy receipt migration atomically updates matching URL and public ID references', () => {
  const reference = {
    documentId: 'local-test-document-id',
    field: 'bankTransferReceipt',
    originalValue:
      'https://res.cloudinary.com/ajangbile/image/upload/v1720000012/membership/payment-receipts/receipt.png',
    publicIdField: 'bankTransferReceiptPublicId',
    originalPublicIdExists: true,
    originalPublicIdValue: 'membership/payment-receipts/receipt',
  };
  const targetPublicId = `private-legacy/png/${'b'.repeat(64)}`;

  assert.equal(
    hasCompatibleCompanionPublicId(
      reference.originalPublicIdValue,
      'membership/payment-receipts/receipt',
    ),
    true,
  );
  assert.equal(
    hasCompatibleCompanionPublicId(
      'membership/payment-receipts/a-different-receipt',
      'membership/payment-receipts/receipt',
    ),
    false,
  );
  assert.equal(hasCompatibleCompanionPublicId('', 'membership/payment-receipts/receipt'), true);
  assert.equal(hasCompatibleCompanionPublicId(undefined, 'membership/payment-receipts/receipt'), true);
  assert.equal(hasCompatibleCompanionPublicId(42, 'membership/payment-receipts/receipt'), false);

  assert.deepEqual(buildMigrationReferenceFilter(reference), {
    _id: 'local-test-document-id',
    bankTransferReceipt: reference.originalValue,
    bankTransferReceiptPublicId: reference.originalPublicIdValue,
  });
  assert.deepEqual(buildMigrationReferenceUpdate(reference, targetPublicId), {
    $set: {
      bankTransferReceipt: targetPublicId,
      bankTransferReceiptPublicId: targetPublicId,
    },
  });

  assert.deepEqual(
    buildMigrationReferenceFilter({
      documentId: reference.documentId,
      field: reference.field,
      originalValue: reference.originalValue,
      publicIdField: reference.publicIdField,
      originalPublicIdExists: false,
      originalPublicIdValue: undefined,
    }),
    {
      _id: reference.documentId,
      bankTransferReceipt: reference.originalValue,
      bankTransferReceiptPublicId: { $exists: false },
    },
  );
});
