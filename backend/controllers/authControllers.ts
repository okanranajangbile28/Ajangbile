import crypto from 'crypto';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { Request, Response } from 'express';
import validator from 'validator';
import { isValidObjectId } from 'mongoose';

import User from '../models/userModel';
import catchAsync from '../utils/catchAsync';
import AppError from '../utils/appError';
import { sendMail } from '../utils/email';
import { IUser } from '../types';
import { resolvePrivateMediaReference } from '../utils/privateCloudinaryMedia';
import { logSafeError } from '../utils/safeLog';

// ======================================================
// JWT CONFIGURATION
// ======================================================

const getJWTSecret = (): string => {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new AppError('Authentication configuration error', 500);
  }

  return secret;
};

const signToken = (id: string) =>
  jwt.sign(
    {
      id,
      type: 'website-user',
    },
    getJWTSecret(),
    {
      algorithm: 'HS256',
      expiresIn: process.env.JWT_EXPIRES_IN,
    },
  );

// ======================================================
// INPUT VALIDATION
// ======================================================

const normalizeEmail = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const email = value.trim().toLowerCase();

  if (email.length > 254 || !validator.isEmail(email)) {
    return null;
  }

  return email;
};

const isValidLoginPassword = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  Buffer.byteLength(value, 'utf8') <= 4096;

const isValidNewPassword = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length >= 8 &&
  Buffer.byteLength(value, 'utf8') <= 72;

// ======================================================
// AUTHENTICATION COOKIE
// ======================================================

const cookieOptions = () => ({
  httpOnly: true,

  secure: process.env.NODE_ENV === 'production',

  sameSite:
    process.env.NODE_ENV === 'production'
      ? ('none' as const)
      : ('lax' as const),

  path: '/',
});

// ======================================================
// CREATE AND SEND JWT
// ======================================================

const createSendToken = (
  user: IUser,
  statusCode: number,
  _req: Request,
  res: Response,
) => {
  const token = signToken(user.id);

  const cookieDays = Number(process.env.JWT_COOKIE_EXPIRES_IN);

  if (!Number.isFinite(cookieDays) || cookieDays <= 0) {
    throw new AppError('Authentication configuration error', 500);
  }

  res.cookie('jwt', token, {
    ...cookieOptions(),

    expires: new Date(Date.now() + cookieDays * 24 * 60 * 60 * 1000),
  });

  const userResponse = user.toJSON();

  if (typeof userResponse.photo === 'string' && userResponse.photo) {
    try {
      userResponse.photo = resolvePrivateMediaReference(userResponse.photo);
    } catch {
      userResponse.photo = '';
    }
  }

  res.set('Cache-Control', 'no-store');

  res.status(statusCode).json({
    status: 'success',

    token,

    data: {
      user: userResponse,
    },
  });
};

// ======================================================
// USER REGISTRATION
// ======================================================

export const signup = catchAsync(async (req, res, next) => {
  const email = normalizeEmail(req.body.email);

  if (!email) {
    return next(new AppError('Please provide a valid email', 400));
  }

  if (!isValidNewPassword(req.body.password)) {
    return next(
      new AppError(
        'Password must contain at least 8 characters and must not exceed 72 bytes.',
        400,
      ),
    );
  }

  if (req.body.password !== req.body.passwordConfirm) {
    return next(new AppError('Passwords are not the same', 400));
  }

  const newUser = await User.create({
    firstname: req.body.firstname,

    lastname: req.body.lastname,

    fullname: `${req.body.firstname} ${req.body.lastname}`,

    username: req.body.username,

    email,

    phone: req.body.phone,

    gender: req.body.gender,

    occupation: req.body.occupation,

    state: req.body.state,

    localGovernment: req.body.localGovernment,

    city: req.body.city,

    address: req.body.address,

    photo: req.body.images?.[0] || '',

    password: req.body.password,

    passwordConfirm: req.body.passwordConfirm,

    role: 'member',

    approvalStatus: 'Pending',
  });

  createSendToken(newUser, 201, req, res);
});

// ======================================================
// NORMAL LOGIN
// ======================================================

export const login = catchAsync(async (req, res, next) => {
  const email = normalizeEmail(req.body.email);

  const password = req.body.password;

  if (!email || !isValidLoginPassword(password)) {
    return next(new AppError('Please provide a valid email and password', 400));
  }

  const user = await User.findOne({
    email,
  }).select('+password');

  if (!user || !(await user.correctPassword(password, user.password))) {
    return next(new AppError('Incorrect email or password', 401));
  }

  createSendToken(user, 200, req, res);
});

// ======================================================
// ADMIN LOGIN
// ======================================================

export const adminLogin = catchAsync(async (req, res, next) => {
  const email = normalizeEmail(req.body.email);

  const password = req.body.password;

  if (!email || !isValidLoginPassword(password)) {
    return next(new AppError('Please provide valid admin credentials', 400));
  }

  const user = await User.findOne({
    email,
  }).select('+password');

  if (
    !user ||
    !(await user.correctPassword(password, user.password)) ||
    (user.role !== 'admin' && user.role !== 'developer')
  ) {
    return next(new AppError('Incorrect admin credentials', 401));
  }

  createSendToken(user, 200, req, res);
});

// ======================================================
// LOGOUT
// ======================================================

export const logout = (_req: Request, res: Response) => {
  res.clearCookie('jwt', cookieOptions());

  res.set('Cache-Control', 'no-store');

  res.status(200).json({
    status: 'success',
  });
};

// ======================================================
// VERIFY JWT
// ======================================================

const jwtVerifyPromisified = (
  token: string,
  secret: string,
): Promise<JwtPayload> =>
  new Promise((resolve, reject) => {
    jwt.verify(
      token,
      secret,
      {
        algorithms: ['HS256'],
      },
      (err, decoded) => {
        if (err) {
          return reject(err);
        }

        if (!decoded || typeof decoded === 'string') {
          return reject(new Error('Invalid token'));
        }

        resolve(decoded as JwtPayload);
      },
    );
  });

// ======================================================
// PROTECT PRIVATE ROUTES
// ======================================================

export const protect = catchAsync<'auth'>(async (req, res, next) => {
  let token: string | undefined;

  const authorization = req.headers.authorization;

  if (authorization) {
    const match = authorization.match(/^Bearer\s+(\S+)$/i);

    if (!match) {
      return next(new AppError('Invalid authorization header', 401));
    }

    const bearerToken = match[1];
    if (!['null', 'undefined'].includes(bearerToken.toLowerCase())) {
      token = bearerToken;
    }
  }

  if (!token && typeof req.cookies?.jwt === 'string') {
    token = req.cookies.jwt;
  }

  if (!token || token.length > 8192) {
    return next(new AppError('You are not logged in!', 401));
  }

  const secret = getJWTSecret();

  let decoded: JwtPayload;

  try {
    decoded = await jwtVerifyPromisified(token, secret);
  } catch (error) {
    return next(
      new AppError(
        'Invalid or expired login session. Please log in again.',
        401,
      ),
    );
  }

  if (
    decoded.type !== 'website-user' ||
    typeof decoded.id !== 'string' ||
    !isValidObjectId(decoded.id) ||
    typeof decoded.iat !== 'number' ||
    typeof decoded.exp !== 'number'
  ) {
    return next(new AppError('Invalid authentication token', 401));
  }

  const currentUser = await User.findById(decoded.id).select('+active');

  if (!currentUser) {
    return next(new AppError('User no longer exists', 401));
  }

  if (currentUser.active === false) {
    return next(new AppError('User account is inactive', 401));
  }

  if (currentUser.changedPasswordAfter(decoded.iat)) {
    return next(new AppError('Password changed. Login again.', 401));
  }

  req.user = currentUser;

  res.locals.user = currentUser;

  res.set('Cache-Control', 'no-store');

  next();
});

// ======================================================
// ROLE-BASED AUTHORIZATION
// ======================================================

export const restrictTo = (...roles: Array<'admin' | 'developer' | 'member'>) =>
  catchAsync<'auth'>(async (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError('You do not have permission', 403));
    }

    next();
  });

// ======================================================
// GENERIC PASSWORD RECOVERY RESPONSE
// ======================================================

const sendRecoveryResponse = (res: Response) => {
  res.status(200).json({
    status: 'success',

    message:
      'If an eligible account exists, a password reset link will be sent to its email address.',
  });
};

// ======================================================
// PASSWORD RECOVERY
// ======================================================

export const forgotPassword = catchAsync(async (req, res) => {
  const email = normalizeEmail(req.body.email);

  if (!email) {
    return sendRecoveryResponse(res);
  }

  const user = await User.findOne({
    email,
    role: 'member',
  });

  if (!user) {
    return sendRecoveryResponse(res);
  }

  const resetToken = user.createPasswordResetToken();

  await user.save({
    validateBeforeSave: false,
  });

  try {
    const resetURL = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;

    await sendMail({
      to: user.email,

      subject: 'Password Reset',

      html: `
          <h2>Password Reset</h2>
          <p>You requested a password reset.</p>
          <p>
            <a href="${resetURL}">
              Reset Password
            </a>
          </p>
          <p>This link expires in 10 minutes.</p>
          <p>If you did not request this,
          please ignore this email.</p>
        `,
    });
  } catch (error) {
    await User.updateOne(
      {
        _id: user.id,

        passwordResetToken: crypto
          .createHash('sha256')
          .update(resetToken)
          .digest('hex'),
      },
      {
        $unset: {
          passwordResetToken: 1,
          passwordResetExpires: 1,
        },
      },
    );

    logSafeError('authControllers.password_recovery_email_failed', error);
  }

  sendRecoveryResponse(res);
});

// ======================================================
// ADMIN PASSWORD RECOVERY
// ======================================================

export const adminForgotPassword = catchAsync(async (req, res) => {
  const email = normalizeEmail(req.body.email);

  const adminEmail = normalizeEmail(process.env.ADMIN_RESET_EMAIL);

  if (!email || !adminEmail || email !== adminEmail) {
    return sendRecoveryResponse(res);
  }

  const user = await User.findOne({
    email: adminEmail,

    role: {
      $in: ['admin', 'developer'],
    },
  });

  if (!user) {
    return sendRecoveryResponse(res);
  }

  const resetToken = user.createPasswordResetToken();

  await user.save({
    validateBeforeSave: false,
  });

  try {
    const resetURL = `${process.env.FRONTEND_URL}/admin-reset-password/${resetToken}`;

    await sendMail({
      to: user.email,

      subject: 'Admin Password Reset',

      text: 'Reset your admin password',

      html: `
          <h2>Admin Password Reset</h2>
          <p>You requested a password reset
          for your Ajangbile admin account.</p>
          <p>
            <a href="${resetURL}">
              Reset Admin Password
            </a>
          </p>
          <p>This link expires in 10 minutes.</p>
          <p>If you did not request this,
          please ignore this email.</p>
        `,
    });
  } catch (error) {
    await User.updateOne(
      {
        _id: user.id,

        passwordResetToken: crypto
          .createHash('sha256')
          .update(resetToken)
          .digest('hex'),
      },
      {
        $unset: {
          passwordResetToken: 1,
          passwordResetExpires: 1,
        },
      },
    );

    logSafeError('authControllers.admin_password_recovery_email_failed', error);
  }

  sendRecoveryResponse(res);
});

// ======================================================
// RESET PASSWORD
// ======================================================

export const resetPassword = catchAsync(async (req, res, next) => {
  const token = req.params.token;

  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
    return next(new AppError('Token invalid or expired', 400));
  }

  if (
    !isValidNewPassword(req.body.password) ||
    req.body.password !== req.body.passwordConfirm
  ) {
    return next(
      new AppError(
        'Provide matching passwords of at least 8 characters and no more than 72 bytes.',
        400,
      ),
    );
  }

  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

  const user = await User.findOne({
    passwordResetToken: hashedToken,

    passwordResetExpires: {
      $gt: Date.now(),
    },
  }).select('+passwordResetToken +passwordResetExpires');

  if (!user) {
    return next(new AppError('Token invalid or expired', 400));
  }

  user.password = req.body.password;

  user.passwordConfirm = req.body.passwordConfirm;

  user.passwordResetToken = undefined;

  user.passwordResetExpires = undefined;

  await user.save();

  createSendToken(user, 200, req, res);
});

// ======================================================
// CHANGE CURRENT PASSWORD
// ======================================================

export const updatePassword = catchAsync<'auth'>(async (req, res, next) => {
  if (!isValidLoginPassword(req.body.passwordCurrent)) {
    return next(new AppError('Please provide your current password', 400));
  }

  if (
    !isValidNewPassword(req.body.password) ||
    req.body.password !== req.body.passwordConfirm
  ) {
    return next(
      new AppError(
        'Provide matching passwords of at least 8 characters and no more than 72 bytes.',
        400,
      ),
    );
  }

  const user = await User.findById(req.user.id).select(
    '+password +passwordResetToken +passwordResetExpires',
  );

  if (!user) {
    return next(new AppError('User not found', 404));
  }

  if (!(await user.correctPassword(req.body.passwordCurrent, user.password))) {
    return next(new AppError('Current password wrong', 401));
  }

  user.password = req.body.password;

  user.passwordConfirm = req.body.passwordConfirm;

  user.passwordResetToken = undefined;

  user.passwordResetExpires = undefined;

  await user.save();

  createSendToken(user, 200, req, res);
});
