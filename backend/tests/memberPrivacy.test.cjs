const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'local_member_privacy_test_secret_which_is_long_enough';
process.env.SESSION_SECRET = 'local_member_privacy_session_secret_only';
process.env.JWT_EXPIRES_IN = '1h';
process.env.JWT_COOKIE_EXPIRES_IN = '30';
process.env.RESEND_API_KEY = 're_test_local_member_privacy_suite_only';

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const app = require('../dist/app').default;
const OgboniMember = require('../dist/models/OgboniMember').default;
const Announcement = require('../dist/models/announcementModel').default;
const {
  registerMember,
  loginMember,
} = require('../dist/controllers/ogboniController');

const memberId = '64b000000000000000000041';
let server;
let origin;

const makeMember = (overrides = {}) => ({
  _id: { toString: () => memberId },
  id: memberId,
  username: 'approved-member',
  email: 'member@example.invalid',
  fullName: 'Approved Member',
  photo: 'https://images.example.invalid/member.jpg',
  phoneNumber: '+2348000000000',
  gender: 'Other',
  dateOfBirth: '1990-01-01',
  occupation: 'Teacher',
  chiefTitle: 'Member',
  state: 'Ogun',
  lga: 'Abeokuta South',
  city: 'Abeokuta',
  address: 'Test address',
  approved: true,
  rejectedAt: null,
  passwordChangedAt: null,
  toObject() {
    return {
      _id: memberId,
      username: this.username,
      email: this.email,
      fullName: this.fullName,
      approved: this.approved,
    };
  },
  ...overrides,
});

const tokenFor = (id = memberId) =>
  jwt.sign({ id, type: 'ogboni-member' }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
  });

const get = (path, token) =>
  fetch(`${origin}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

const getWithCookie = (path, cookieName, token) =>
  fetch(`${origin}${path}`, {
    headers: { Cookie: `${cookieName}=${token}` },
  });

const request = (method, path, token) =>
  fetch(`${origin}${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

const withMemberLookup = async (member, run) => {
  const originalFindById = OgboniMember.findById;
  OgboniMember.findById = async () => member;

  try {
    await run();
  } finally {
    OgboniMember.findById = originalFindById;
  }
};

test('starts a local API listener without connecting to MongoDB', async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});

test('membership registration creates a pending account without issuing a session', async () => {
  const originalFindOne = OgboniMember.findOne;
  const originalCreate = OgboniMember.create;
  let createdMember;
  OgboniMember.findOne = async () => null;
  OgboniMember.create = async (document) => {
    createdMember = document;
    return document;
  };

  const response = {
    statusCode: 0,
    headers: {},
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    set() {
      return this;
    },
  };

  try {
    await registerMember(
      {
        body: {
          username: 'pending-member',
          email: 'pending@example.invalid',
          password: 'StrongPassword123!',
        },
      },
      response,
    );

    assert.equal(response.statusCode, 201);
    assert.equal(createdMember.approved, false);
    assert.equal(typeof createdMember.password, 'string');
    assert.notEqual(createdMember.password, 'StrongPassword123!');
    assert.equal(response.body.token, undefined);
  } finally {
    OgboniMember.findOne = originalFindOne;
    OgboniMember.create = originalCreate;
  }
});

test('a registered but unapproved account cannot log in', async () => {
  const originalFindOne = OgboniMember.findOne;
  const passwordHash = await bcrypt.hash('StrongPassword123!', 4);
  const pendingMember = {
    password: passwordHash,
    approved: false,
  };
  OgboniMember.findOne = () => ({ select: async () => pendingMember });

  const response = {
    statusCode: 0,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  try {
    await loginMember(
      {
        body: {
          email: 'pending@example.invalid',
          password: 'StrongPassword123!',
        },
      },
      response,
    );

    assert.equal(response.statusCode, 403);
    assert.equal(response.body.token, undefined);
  } finally {
    OgboniMember.findOne = originalFindOne;
  }
});

test('approved-member login omits private account fields and disables response caching', async () => {
  const originalFindOne = OgboniMember.findOne;
  const passwordHash = await bcrypt.hash('StrongPassword123!', 4);
  const approvedMember = makeMember({
    password: passwordHash,
    reason: 'Private application statement',
    toObject() {
      return {
        _id: memberId,
        username: this.username,
        email: this.email,
        reason: this.reason,
        password: this.password,
      };
    },
  });
  OgboniMember.findOne = () => ({ select: async () => approvedMember });

  const response = {
    statusCode: 0,
    headers: {},
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    cookie(name, value, options) {
      this.cookieData = { name, value, options };
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  try {
    await loginMember(
      {
        body: {
          email: 'member@example.invalid',
          password: 'StrongPassword123!',
        },
      },
      response,
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['Cache-Control'], 'no-store');
    assert.equal(response.body.user.approved, true);
    assert.equal(response.body.user.password, undefined);
    assert.equal(response.body.user.reason, undefined);
    assert.equal(response.body.user.passwordChangedAt, undefined);
    assert.equal(typeof response.body.token, 'string');
    assert.equal(response.cookieData.name, 'ogboni_jwt');
    assert.equal(response.cookieData.options.httpOnly, true);
    assert.equal(response.cookieData.options.sameSite, 'lax');
  } finally {
    OgboniMember.findOne = originalFindOne;
  }
});

test('unauthenticated requests cannot read private member resources or admin records', async () => {
  const paths = [
    '/api/ogboni/session',
    '/api/ogboni/learning',
    '/api/ogboni/directory',
    '/api/ogboni/posts',
    '/api/announcements',
    '/api/announcements/member-events',
    '/api/announcements/admin',
    '/api/ogboni/members',
    '/api/membership-applications',
  ];

  for (const path of paths) {
    const response = await get(path);
    assert.equal(response.status, 401, `${path} should reject no token`);
  }

  const approvedMemberToken = tokenFor();
  const applicantRecords = await get(
    '/api/membership-applications',
    approvedMemberToken,
  );
  assert.equal(
    applicantRecords.status,
    401,
    'Ogboni member credentials must not authorize applicant document records',
  );

  for (const [method, path] of [
    ['PATCH', '/api/ogboni/approve/64b000000000000000000041'],
    ['PATCH', '/api/membership-applications/approve/64b000000000000000000041'],
  ]) {
    const response = await request(method, path);
    assert.equal(response.status, 401, `${method} ${path} should require admin auth`);
  }
});

test('pending and rejected membership tokens cannot read member resources', async () => {
  const pendingToken = tokenFor();

  await withMemberLookup(makeMember({ approved: false }), async () => {
    for (const path of [
      '/api/ogboni/session',
      '/api/ogboni/learning',
      '/api/ogboni/directory',
      '/api/ogboni/posts',
      '/api/announcements',
      '/api/announcements/member-events',
    ]) {
      const response = await get(path, pendingToken);
      assert.equal(response.status, 403, `${path} should reject pending member`);
    }
  });

  await withMemberLookup(
    makeMember({ approved: true, rejectedAt: new Date() }),
    async () => {
      const response = await get('/api/ogboni/session', tokenFor());
      assert.equal(response.status, 403);
    },
  );
});

test('expired Ogboni tokens are rejected and approved members can use the HttpOnly session cookie', async () => {
  const expiredToken = jwt.sign(
    { id: memberId, type: 'ogboni-member' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: -1 },
  );

  const expiredResponse = await get('/api/ogboni/session', expiredToken);
  assert.equal(expiredResponse.status, 401);

  await withMemberLookup(makeMember(), async () => {
    const cookieToken = tokenFor();
    const cookieResponse = await getWithCookie(
      '/api/ogboni/session',
      'ogboni_jwt',
      cookieToken,
    );
    const cookieData = await cookieResponse.json();

    assert.equal(cookieResponse.status, 200);
    assert.equal(cookieData.member.approved, true);

    const placeholderBearerResponse = await fetch(`${origin}/api/ogboni/session`, {
      headers: {
        Authorization: 'Bearer null',
        Cookie: `ogboni_jwt=${cookieToken}`,
      },
    });
    assert.equal(placeholderBearerResponse.status, 200);
  });
});

test('cookie-authenticated writes require an allowed browser Origin and Ogboni logout clears the cookie', async () => {
  const memberToken = tokenFor();
  const rejectedWrite = await fetch(`${origin}/api/ogboni/posts/64b000000000000000000041/like`, {
    method: 'POST',
    headers: { Cookie: `ogboni_jwt=${memberToken}` },
  });
  assert.equal(rejectedWrite.status, 403);

  const logoutResponse = await fetch(`${origin}/api/ogboni/logout`, {
    method: 'POST',
    headers: {
      Origin: 'https://ajangbileheritage.com',
      Cookie: `ogboni_jwt=${memberToken}`,
    },
  });
  assert.equal(logoutResponse.status, 200);
  assert.match(logoutResponse.headers.get('set-cookie') || '', /ogboni_jwt=/);
  assert.match(logoutResponse.headers.get('set-cookie') || '', /Expires=/i);
});

test('an approved member receives only their verified profile fields and private learning content', async () => {
  await withMemberLookup(makeMember(), async () => {
    const token = tokenFor();
    const sessionResponse = await get('/api/ogboni/session', token);
    const sessionData = await sessionResponse.json();

    assert.equal(sessionResponse.status, 200);
    assert.equal(sessionResponse.headers.get('cache-control'), 'no-store');
    assert.equal(sessionData.member._id, memberId);
    assert.equal(sessionData.member.approved, true);
    assert.equal(sessionData.member.password, undefined);
    assert.equal(sessionData.member.reason, undefined);
    assert.equal(sessionData.member.passwordChangedAt, undefined);

    const learningResponse = await get('/api/ogboni/learning', token);
    const learningData = await learningResponse.json();
    assert.equal(learningResponse.status, 200);
    assert.equal(learningResponse.headers.get('cache-control'), 'no-store');
    assert.equal(
      learningData.content.hero.title,
      'The Character, Responsibility & Legacy of an Ogboni',
    );
  });
});

test('member announcements require approval, exclude inactive items, and keep Zoom links private', async () => {
  const originalFind = Announcement.find;
  const zoomUrl = 'https://zoom.us/j/123456789?pwd=private';
  const marker = Buffer.from(zoomUrl, 'utf8').toString('base64url');
  const records = [
    {
      _id: 'announcement-1',
      title: 'Member notice',
      message: 'Approved member notice',
      category: 'Announcement',
      active: true,
      pinned: false,
      toObject() {
        return { ...this };
      },
    },
    {
      _id: 'event-1',
      title: 'Private meeting',
      message: `Meeting details\n\n[[AJANGBILE_ZOOM_JOIN_URL:${marker}]]`,
      category: 'Event',
      active: true,
      pinned: false,
      toObject() {
        return { ...this };
      },
    },
    {
      _id: 'inactive-1',
      title: 'Inactive notice',
      message: 'This is deactivated',
      category: 'Announcement',
      active: false,
      pinned: false,
      toObject() {
        return { ...this };
      },
    },
  ];

  Announcement.find = (filter = {}) => ({
    sort: async () =>
      records.filter((record) => {
        if (filter.active && record.active === false) return false;
        if (filter.category && record.category !== filter.category) return false;
        return true;
      }),
  });

  try {
    await withMemberLookup(makeMember(), async () => {
      const token = tokenFor();
      const announcementsResponse = await get('/api/announcements', token);
      const announcementsData = await announcementsResponse.json();

      assert.equal(announcementsResponse.status, 200);
      assert.equal(announcementsResponse.headers.get('cache-control'), 'no-store');
      assert.ok(
        announcementsData.announcements.some((item) => item._id === 'announcement-1'),
      );
      assert.ok(
        !announcementsData.announcements.some((item) => item._id === 'inactive-1'),
      );
      assert.ok(
        !JSON.stringify(announcementsData).includes(zoomUrl),
        'The general member announcement response must omit Zoom join URLs.',
      );

      const eventsResponse = await get(
        '/api/announcements/member-events',
        token,
      );
      const eventsData = await eventsResponse.json();
      assert.equal(eventsResponse.status, 200);
      assert.equal(eventsData.events[0].meetingJoinUrl, zoomUrl);
      assert.ok(!eventsData.events.some((event) => event._id === 'inactive-1'));
    });
  } finally {
    Announcement.find = originalFind;
  }
});

test('server closes after the privacy checks', async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});
