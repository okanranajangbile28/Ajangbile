import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import mongoose, { isValidObjectId } from 'mongoose';
import validator from 'validator';

import MemberSignupRequest from '../models/memberSignupRequest';
import User from '../models/userModel';
import { logSafeError } from '../utils/safeLog';

// ======================================================
// SECURITY HELPERS
// ======================================================

const isDuplicateError = (error: unknown): boolean => {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
};

const validPasswordHash = (value: unknown): value is string => {
  return (
    typeof value === 'string' &&
    /^\$2[ab]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(value)
  );
};

const isAdmin = (res: Response): boolean => {
  return res.locals.user?.role === 'admin';
};

const internalError = (
  res: Response,
  operation: string,
  error: unknown,
): void => {
  const safeOperation = operation.replace(/[^A-Za-z0-9_.-]/g, '_');
  logSafeError(`memberSignupController.${safeOperation}`, error);
  res.status(500).json({
    success: false,
    message: 'Unable to complete the request. Please try again later.',
  });
};

class MembershipError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

// ======================================================
// SUBMIT SIGNUP REQUEST
// ======================================================

export const signupRequest = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const fields = {
      fullname: 200,
      username: 100,
      email: 254,
      phone: 30,
      gender: 50,
      occupation: 200,
      state: 100,
      localGovernment: 100,
      city: 100,
      address: 500,
    };

    const data: Record<string, string> = {};

    for (const [field, maxLength] of Object.entries(fields)) {
      const value = req.body[field];

      if (
        typeof value !== 'string' ||
        !value.trim() ||
        value.trim().length > maxLength
      ) {
        res.status(400).json({
          success: false,
          message: `Please provide a valid ${field}.`,
        });
        return;
      }

      data[field] = value.trim();
    }

    data.email = data.email.toLowerCase();
    data.username = data.username.toLowerCase();

    if (!validator.isEmail(data.email)) {
      res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
      return;
    }

    const password = req.body.password;

    if (
      typeof password !== 'string' ||
      password.length < 8 ||
      Buffer.byteLength(password, 'utf8') > 72
    ) {
      res.status(400).json({
        success: false,
        message:
          'Password must contain at least 8 characters and must not exceed 72 bytes.',
      });
      return;
    }

    if (
      req.body.passwordConfirm !== undefined &&
      password !== req.body.passwordConfirm
    ) {
      res.status(400).json({
        success: false,
        message: 'Passwords do not match.',
      });
      return;
    }

    const chieftaincyTitle = req.body.chieftaincyTitle ?? '';

    if (typeof chieftaincyTitle !== 'string' || chieftaincyTitle.length > 200) {
      res.status(400).json({
        success: false,
        message: 'Invalid chieftaincy title.',
      });
      return;
    }

    const duplicateFilter = {
      $or: [{ email: data.email }, { username: data.username }],
    };

    const existingRequest = await MemberSignupRequest.exists(duplicateFilter);

    const existingUser = await User.exists(duplicateFilter);

    if (existingRequest || existingUser) {
      res.status(400).json({
        success: false,
        message: 'An account or application already exists with these details.',
      });
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const photo =
      Array.isArray(req.body.images) && typeof req.body.images[0] === 'string'
        ? req.body.images[0]
        : '';

    const request = await MemberSignupRequest.create({
      ...data,

      password: hashedPassword,

      chieftaincyTitle: chieftaincyTitle.trim(),

      photo,

      status: 'Pending',
    });

    res.set('Cache-Control', 'no-store');

    res.status(201).json({
      success: true,
      message:
        'Your registration request has been submitted successfully and is awaiting administrator approval.',
      requestId: request._id,
      status: request.status,
    });
  } catch (error) {
    if (isDuplicateError(error)) {
      res.status(400).json({
        success: false,
        message: 'An account or application already exists with these details.',
      });
      return;
    }

    if (error instanceof mongoose.Error.ValidationError) {
      res.status(400).json({
        success: false,
        message: 'Invalid membership application details.',
      });
      return;
    }

    internalError(res, 'signup', error);
  }
};

// ======================================================
// GET ALL SIGNUP REQUESTS
// ======================================================

export const getSignupRequests = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  if (!isAdmin(res)) {
    res.status(403).json({
      success: false,
      message: 'Administrator permission required.',
    });
    return;
  }

  try {
    const requests = await MemberSignupRequest.find()
      .select('-password -passwordConfirm')
      .sort({ createdAt: -1 });

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      requests,
    });
  } catch (error) {
    internalError(res, 'list applications', error);
  }
};

// ======================================================
// APPROVE SIGNUP REQUEST
// ======================================================

export const approveSignupRequest = async (
  req: Request,
  res: Response,
): Promise<void> => {
  if (!isAdmin(res)) {
    res.status(403).json({
      success: false,
      message: 'Administrator permission required.',
    });
    return;
  }

  if (!isValidObjectId(req.params.id)) {
    res.status(400).json({
      success: false,
      message: 'Invalid application ID.',
    });
    return;
  }

  try {
    await mongoose.connection.transaction(async (session) => {
      const request = await MemberSignupRequest.findById(req.params.id)
        .select('+password')
        .session(session);

      if (!request) {
        throw new MembershipError(404, 'Signup request not found.');
      }

      if (request.status !== 'Pending') {
        throw new MembershipError(
          409,
          'Only pending applications can be approved.',
        );
      }

      const passwordHash = request.password;

      if (!validPasswordHash(passwordHash)) {
        throw new MembershipError(
          409,
          'This application requires a password recovery review.',
        );
      }

      const existingUser = await User.collection.findOne(
        {
          $or: [{ email: request.email }, { username: request.username }],
        },
        { session },
      );

      if (existingUser) {
        throw new MembershipError(
          409,
          'A user with this email or username already exists.',
        );
      }

      const names = request.fullname.trim().split(/\s+/);

      const approvedAt = new Date();

      const user = new User({
        fullname: request.fullname,

        firstname: names[0],

        lastname: names.slice(1).join(' ') || names[0],

        username: request.username,

        email: request.email,

        password: passwordHash,

        passwordConfirm: passwordHash,

        phone: request.phone,

        gender: request.gender,

        occupation: request.occupation,

        chieftaincyTitle: request.chieftaincyTitle,

        state: request.state,

        localGovernment: request.localGovernment,

        city: request.city,

        address: request.address,

        photo: request.photo,

        role: 'member',

        approvalStatus: 'Approved',

        approvedAt,

        approvedBy: res.locals.user._id,

        active: true,
      });

      // Validate the account before inserting it.
      await user.validate();

      // Preserve the existing bcrypt hash.
      // Do not run the normal password hashing save hook.
      const userData = user.toObject({
        transform: false,
        virtuals: false,
      });

      delete (userData as any).passwordConfirm;
      delete (userData as any).passwordResetToken;
      delete (userData as any).passwordResetExpires;

      await User.collection.insertOne(userData, { session });

      // Complete approval and remove obsolete credentials.
      const result = await MemberSignupRequest.collection.updateOne(
        {
          _id: request._id,
          status: 'Pending',
        },
        {
          $set: {
            status: 'Approved',
            approvedAt,
            createdUser: user._id,
            updatedAt: approvedAt,
          },

          $unset: {
            password: '',
            passwordConfirm: '',
          },
        },
        { session },
      );

      if (result.modifiedCount !== 1) {
        throw new MembershipError(409, 'The application status has changed.');
      }
    });

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      message: 'Signup request approved successfully.',
    });
  } catch (error) {
    if (error instanceof MembershipError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    if (isDuplicateError(error)) {
      res.status(409).json({
        success: false,
        message: 'A user with this email or username already exists.',
      });
      return;
    }

    internalError(res, 'approve application', error);
  }
};

// ======================================================
// REJECT SIGNUP REQUEST
// ======================================================

export const rejectSignupRequest = async (
  req: Request,
  res: Response,
): Promise<void> => {
  if (!isAdmin(res)) {
    res.status(403).json({
      success: false,
      message: 'Administrator permission required.',
    });
    return;
  }

  if (!isValidObjectId(req.params.id)) {
    res.status(400).json({
      success: false,
      message: 'Invalid application ID.',
    });
    return;
  }

  try {
    const result = await MemberSignupRequest.collection.updateOne(
      {
        _id: new mongoose.Types.ObjectId(req.params.id),
        status: 'Pending',
      },
      {
        $set: {
          status: 'Rejected',
          updatedAt: new Date(),
        },

        $unset: {
          password: '',
          passwordConfirm: '',
        },
      },
    );

    if (result.modifiedCount !== 1) {
      res.status(409).json({
        success: false,
        message: 'Application not found or it has already been processed.',
      });
      return;
    }

    res.set('Cache-Control', 'no-store');

    res.status(200).json({
      success: true,
      message: 'Signup request rejected.',
    });
  } catch (error) {
    internalError(res, 'reject application', error);
  }
};
