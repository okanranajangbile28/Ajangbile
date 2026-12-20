import { logSafeError, logSafeEvent } from '../utils/safeLog';
import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import validator from 'validator';
import { isValidObjectId } from 'mongoose';

import OgboniMember from '../models/OgboniMember';
import { ogboniLearningContent } from '../data/ogboniLearningContent';

import { sendApprovalEmail, sendPasswordResetEmail } from '../utils/sendEmail';
import { resolvePrivateMediaReference } from '../utils/privateCloudinaryMedia';

// ================= SECURITY HELPERS =================

const getJWTSecret = (): string => {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error('Invalid JWT configuration');
  }

  return secret;
};

const signOgboniToken = (id: string) =>
  jwt.sign(
    {
      id,
      type: 'ogboni-member',
    },
    getJWTSecret(),
    {
      algorithm: 'HS256',
      expiresIn: process.env.JWT_EXPIRES_IN,
    },
  );

const ogboniCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite:
    process.env.NODE_ENV === 'production'
      ? ('none' as const)
      : ('lax' as const),
  path: '/',
});

export const logoutOgboniMember = (_req: Request, res: Response): void => {
  res.clearCookie('ogboni_jwt', ogboniCookieOptions());
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ success: true });
};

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

const isValidPassword = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim().length >= 8 &&
  Buffer.byteLength(value.trim(), 'utf8') <= 72;

const handleError = (res: Response, operation: string) => {
  const safeOperation = operation.replace(/[^A-Za-z0-9_.-]/g, '_');
  logSafeEvent(`ogboniController.${safeOperation}_failed`);
  res.status(500).json({
    success: false,
    message: 'Something went wrong. Please try again.',
  });
};

// ================= REGISTER =================

export const registerMember = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const {
      username,
      email,
      password,
      fullName,
      phoneNumber,
      gender,
      dateOfBirth,
      occupation,
      chiefTitle,
      state,
      lga,
      city,
      address,
      reason,
    } = req.body;

    const cleanEmail = normalizeEmail(email);

    if (
      typeof username !== 'string' ||
      !username.trim() ||
      username.trim().length > 100 ||
      !cleanEmail
    ) {
      res.status(400).json({
        success: false,
        message: 'Please provide a valid username and email.',
      });

      return;
    }

    if (!isValidPassword(password)) {
      res.status(400).json({
        success: false,
        message:
          'Password must contain at least 8 characters and must not exceed 72 bytes.',
      });

      return;
    }

    const existingUser = await OgboniMember.findOne({
      $or: [{ email: cleanEmail }, { username: username.trim() }],
    });

    if (existingUser) {
      res.status(400).json({
        success: false,
        message: 'Unable to register with these account details.',
      });

      return;
    }

    const hashedPassword = await bcrypt.hash(password.trim(), 12);

    await OgboniMember.create({
      username: username.trim(),
      email: cleanEmail,
      password: hashedPassword,

      fullName,
      phoneNumber,
      gender,
      dateOfBirth,
      occupation,
      chiefTitle,
      state,
      lga,
      city,
      address,
      reason,

      photo: req.body.images?.[0] || '',

      approved: false,
    });

    res.status(201).json({
      success: true,
      message: 'Application submitted successfully. Please wait for approval.',
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      res.status(400).json({
        success: false,
        message: 'Unable to register with these account details.',
      });

      return;
    }

    handleError(res, 'registration');
  }
};

// ================= LOGIN =================

export const loginMember = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = req.body.password;

    if (
      !email ||
      typeof password !== 'string' ||
      !password.trim() ||
      Buffer.byteLength(password, 'utf8') > 4096
    ) {
      res.status(400).json({
        success: false,
        message: 'Please provide a valid email and password.',
      });

      return;
    }

    const user = await OgboniMember.findOne({
      email,
    }).select('+password');

    if (!user || !(await bcrypt.compare(password.trim(), user.password))) {
      res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });

      return;
    }

    if (!user.approved) {
      res.status(403).json({
        success: false,
        message: 'Your membership has not yet been approved.',
      });

      return;
    }

    const token = signOgboniToken(user.id);
    const cookieDays = Number(process.env.JWT_COOKIE_EXPIRES_IN);

    if (!Number.isFinite(cookieDays) || cookieDays <= 0) {
      res.status(500).json({
        success: false,
        message: 'Authentication configuration error.',
      });
      return;
    }

    res.cookie('ogboni_jwt', token, {
      ...ogboniCookieOptions(),
      expires: new Date(Date.now() + cookieDays * 24 * 60 * 60 * 1000),
    });

    let photo = '';

    try {
      photo = resolvePrivateMediaReference(user.photo);
    } catch {
      // Keep login available when protected image delivery is temporarily
      // unavailable. The member can retry the profile request after login.
    }

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        _id: user._id.toString(),
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        photo,
        phoneNumber: user.phoneNumber,
        gender: user.gender,
        dateOfBirth: user.dateOfBirth,
        occupation: user.occupation,
        chiefTitle: user.chiefTitle,
        state: user.state,
        lga: user.lga,
        city: user.city,
        address: user.address,
        approved: true,
      },
    });
  } catch {
    handleError(res, 'login');
  }
};

// ================= APPROVED MEMBER SESSION =================

export const getOgboniMemberSession = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const member = req.ogboniMember;

  if (!member) {
    res.status(401).json({
      success: false,
      message: 'Ogboni member authentication required.',
    });
    return;
  }

  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    member: {
      _id: member._id.toString(),
      username: member.username,
      email: member.email,
      fullName: member.fullName,
      photo: member.photo,
      phoneNumber: member.phoneNumber,
      gender: member.gender,
      dateOfBirth: member.dateOfBirth,
      occupation: member.occupation,
      chiefTitle: member.chiefTitle,
      state: member.state,
      lga: member.lga,
      city: member.city,
      address: member.address,
      approved: true,
    },
  });
};

// ================= MEMBER HERITAGE CONTENT =================

export const getOgboniLearningContent = (
  _req: Request,
  res: Response,
): void => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    content: ogboniLearningContent,
  });
};

// ================= GET ALL MEMBERS =================

export const getAllMembers = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const members = await OgboniMember.find()
      .select(
        '-password -passwordResetToken -passwordResetExpires -passwordChangedAt',
      )
      .sort({
        createdAt: -1,
      });

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      members,
    });
  } catch {
    handleError(res, 'get members');
  }
};

// ================= GET REJECTED MEMBERS =================

export const getRejectedMembers = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const members = await OgboniMember.find({
      approved: { $ne: true },
      rejectedAt: { $ne: null },
    })
      .select(
        '-password -passwordResetToken -passwordResetExpires -passwordChangedAt',
      )
      .populate('rejectedBy', 'name email')
      .sort({
        rejectedAt: -1,
      });

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      members,
    });
  } catch {
    handleError(res, 'get rejected members');
  }
};

// ================= MEMBER DIRECTORY =================

export const getMemberDirectory = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const members = await OgboniMember.find(
      { approved: true },
      {
        fullName: 1,
        username: 1,
        occupation: 1,
        chiefTitle: 1,
        chieftaincyTitle: 1,
        city: 1,
        state: 1,
        lga: 1,
        photo: 1,
      },
    ).sort({
      fullName: 1,
    });

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      members,
    });
  } catch {
    handleError(res, 'member directory');
  }
};

// ================= APPROVE MEMBER =================

export const approveMember = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (!isValidObjectId(req.params.id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid member ID.',
      });

      return;
    }

    const member = await OgboniMember.findOneAndUpdate(
      {
        _id: req.params.id,
        approved: { $ne: true },
        rejectedAt: null,
      },
      {
        $set: {
          approved: true,
        },
      },
      {
        returnDocument: 'after',
        runValidators: true,
      },
    );

    if (!member) {
      const existingMember = await OgboniMember.findById(req.params.id);

      if (!existingMember) {
        res.status(404).json({
          success: false,
          message: 'Member not found.',
        });

        return;
      }

      if (existingMember.rejectedAt) {
        res.status(409).json({
          success: false,
          message:
            'This application was previously rejected and cannot be approved through the normal approval process.',
        });

        return;
      }

      res.status(200).json({
        success: true,
        message: 'Member is already approved.',
        member: existingMember,
      });

      return;
    }

    let emailSent = true;

    try {
      await sendApprovalEmail(member.email, member.fullName || member.username);
    } catch (error) {
      emailSent = false;
      logSafeError('ogboniController.approval_email_delivery_failed', error);
    }

    res.status(200).json({
      success: true,
      message: emailSent
        ? 'Member approved successfully'
        : 'Member approved, but the notification email failed.',
      member,
      emailSent,
    });
  } catch {
    handleError(res, 'member approval');
  }
};

// ================= REJECT MEMBER =================

export const rejectMember = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (!isValidObjectId(req.params.id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid member ID.',
      });

      return;
    }

    // Ensure the administrator is authenticated.
    if (!req.user?._id) {
      res.status(401).json({
        success: false,
        message: 'Administrator authentication required.',
      });

      return;
    }

    const member = await OgboniMember.findOneAndUpdate(
      {
        _id: req.params.id,
        approved: { $ne: true },
        rejectedAt: null,
      },
      {
        $set: {
          rejectedAt: new Date(),
          rejectedBy: req.user._id,
        },
      },
      {
        returnDocument: 'after',
        runValidators: true,
      },
    );

    if (!member) {
      res.status(404).json({
        success: false,
        message: 'Pending application not found or already processed.',
      });

      return;
    }

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      message: 'Application rejected and retained successfully.',
      member,
    });
  } catch {
    handleError(res, 'member rejection');
  }
};

// ================= DELETE MEMBER =================

export const deleteMember = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (!isValidObjectId(req.params.id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid member ID.',
      });

      return;
    }

    const member = await OgboniMember.findByIdAndDelete(req.params.id);

    if (!member) {
      res.status(404).json({
        success: false,
        message: 'Member not found.',
      });

      return;
    }

    res.status(200).json({
      success: true,
      message: 'Member deleted successfully.',
    });
  } catch {
    handleError(res, 'member deletion');
  }
};

// ================= UPDATE MEMBER PROFILE =================

export const updateMemberProfile = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    if (!isValidObjectId(req.params.id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid member ID.',
      });

      return;
    }

    const protectedFields = [
      '_id',
      'id',
      'approved',
      'rejectedAt',
      'rejectedBy',
      'role',
      'email',
      'password',
      'passwordConfirm',
      'passwordResetToken',
      'passwordResetExpires',
      'passwordChangedAt',
    ];

    const invalidFields = Object.keys(req.body).some(
      (key) =>
        protectedFields.includes(key) ||
        key.startsWith('$') ||
        key.includes('.'),
    );

    if (invalidFields) {
      res.status(400).json({
        success: false,
        message: 'Protected account fields cannot be modified.',
      });

      return;
    }

    const allowedFields = [
      'fullName',
      'phoneNumber',
      'occupation',
      'state',
      'lga',
      'city',
      'address',
    ];

    const updates: Record<string, string> = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        if (
          typeof req.body[field] !== 'string' ||
          req.body[field].length > 500
        ) {
          res.status(400).json({
            success: false,
            message: `Invalid ${field}.`,
          });

          return;
        }

        updates[field] = req.body[field].trim();
      }
    }

    if (req.body.images?.length) {
      updates.photo = req.body.images[0];
    }

    const member = await OgboniMember.findOneAndUpdate(
      {
        _id: req.params.id,
        approved: true,
      },
      {
        $set: updates,
      },
      {
        returnDocument: 'after',
        runValidators: true,
      },
    );

    if (!member) {
      res.status(404).json({
        success: false,
        message: 'Approved member not found.',
      });

      return;
    }

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      user: member.toObject(),
    });
  } catch {
    handleError(res, 'profile update');
  }
};

// ================= PASSWORD RECOVERY RESPONSE =================

const recoveryResponse = (res: Response) => {
  res.status(200).json({
    success: true,
    message: 'If an account exists for this email, a reset link has been sent.',
  });
};

// ================= FORGOT PASSWORD =================

export const forgotPassword = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const email = normalizeEmail(req.body.email);

    if (!email) {
      recoveryResponse(res);
      return;
    }

    const member = await OgboniMember.findOne({
      email,
      approved: true,
    });

    if (!member) {
      recoveryResponse(res);
      return;
    }

    const resetToken = crypto.randomBytes(32).toString('hex');

    const hashedToken = crypto
      .createHash('sha256')
      .update(resetToken)
      .digest('hex');

    const result = await OgboniMember.updateOne(
      {
        _id: member.id,
        approved: true,
      },
      {
        $set: {
          passwordResetToken: hashedToken,
          passwordResetExpires: new Date(Date.now() + 30 * 60 * 1000),
        },
      },
    );

    if (result.matchedCount === 0) {
      recoveryResponse(res);
      return;
    }

    try {
      await sendPasswordResetEmail(
        member.email,
        member.fullName || member.username,
        resetToken,
      );
    } catch (error) {
      await OgboniMember.updateOne(
        {
          _id: member.id,
          passwordResetToken: hashedToken,
        },
        {
          $unset: {
            passwordResetToken: 1,
            passwordResetExpires: 1,
          },
        },
      );

      logSafeError('ogboniController.password_reset_email_failed', error);
    }

    recoveryResponse(res);
  } catch {
    handleError(res, 'password recovery');
  }
};

// ================= RESET PASSWORD =================

export const resetPassword = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const token = req.params.token;
    const password = req.body.password;

    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
      res.status(400).json({
        success: false,
        message: 'Password reset link is invalid or has expired.',
      });

      return;
    }

    if (!isValidPassword(password)) {
      res.status(400).json({
        success: false,
        message:
          'Password must contain at least 8 characters and must not exceed 72 bytes.',
      });

      return;
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const member = await OgboniMember.findOne({
      approved: true,
      passwordResetToken: hashedToken,
      passwordResetExpires: {
        $gt: new Date(),
      },
    });

    if (!member) {
      res.status(400).json({
        success: false,
        message: 'Password reset link is invalid or has expired.',
      });

      return;
    }

    const hashedPassword = await bcrypt.hash(password.trim(), 12);

    const updatedMember = await OgboniMember.findOneAndUpdate(
      {
        _id: member.id,
        approved: true,
        passwordResetToken: hashedToken,
        passwordResetExpires: {
          $gt: new Date(),
        },
      },
      {
        $set: {
          password: hashedPassword,
          passwordChangedAt: new Date(),
        },

        $unset: {
          passwordResetToken: 1,
          passwordResetExpires: 1,
        },
      },
      {
        returnDocument: 'after',
        runValidators: true,
      },
    );

    if (!updatedMember) {
      res.status(400).json({
        success: false,
        message: 'Password reset link is invalid or has expired.',
      });

      return;
    }

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch {
    handleError(res, 'password reset');
  }
};
