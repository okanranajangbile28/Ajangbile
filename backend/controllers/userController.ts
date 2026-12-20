import User from '../models/userModel';
import catchAsync from '../utils/catchAsync';
import AppError from '../utils/appError';
import { deleteOne, getAll, getOne } from './handlerFactory';

const filterObj = (obj: { [x: string]: any }, ...allowedFields: string[]) => {
  const newObj: { [key: string]: any } = {};

  Object.keys(obj).forEach((el) => {
    if (allowedFields.includes(el)) {
      newObj[el] = obj[el];
    }
  });

  return newObj;
};

// ======================================================
// PROTECTED ACCOUNT FIELDS
// ======================================================

const protectedFields = [
  '_id',
  'id',
  'password',
  'passwordConfirm',
  'passwordCurrent',
  'passwordChangedAt',
  'passwordResetToken',
  'passwordResetExpires',
  'role',
  'approvalStatus',
  'approvedAt',
  'approvedBy',
  'active',
  '__v',
];

const containsProtectedFields = (body: Record<string, unknown>) => {
  return Object.keys(body).some(
    (key) =>
      protectedFields.includes(key) || key.startsWith('$') || key.includes('.'),
  );
};

// ======================================================
// GET CURRENT USER
// ======================================================

export const getMe = catchAsync<'auth'>(async (req, res, next) => {
  req.params.id = req.user.id;

  next();
});

// ======================================================
// UPDATE PERSONAL PROFILE
// ======================================================

export const updateMe = catchAsync<'auth'>(async (req, res, next) => {
  if (containsProtectedFields(req.body)) {
    return next(
      new AppError('Protected account fields cannot be updated here.', 400),
    );
  }

  const filteredBody = filterObj(
    req.body,
    'firstname',
    'lastname',
    'username',
    'email',
  );

  if (req.body.images?.length) {
    filteredBody.photo = req.body.images[0];
  }

  const currentUser = await User.findById(req.user.id);

  if (!currentUser) {
    return next(new AppError('User not found', 404));
  }

  if (
    filteredBody.firstname !== undefined ||
    filteredBody.lastname !== undefined
  ) {
    const firstname = filteredBody.firstname ?? currentUser.firstname;

    const lastname = filteredBody.lastname ?? currentUser.lastname;

    filteredBody.fullname = `${firstname} ${lastname}`.trim();
  }

  const updatedUser = await User.findByIdAndUpdate(req.user.id, filteredBody, {
    returnDocument: 'after',
    runValidators: true,
  }).select(
    '-password -passwordConfirm -passwordResetToken -passwordResetExpires',
  );

  if (!updatedUser) {
    return next(new AppError('User not found', 404));
  }

  res.status(200).json({
    status: 'success',

    data: {
      user: updatedUser,
    },
  });
});

// ======================================================
// DEACTIVATE OWN ACCOUNT
// ======================================================

export const deleteMe = catchAsync<'auth'>(async (req, res, next) => {
  const updatedUser = await User.findByIdAndUpdate(req.user.id, {
    active: false,
  });

  if (!updatedUser) {
    return next(new AppError('User not found', 404));
  }

  res.clearCookie('jwt', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
  });

  res.status(204).send();
});

// ======================================================
// DIRECT USER CREATION DISABLED
// ======================================================

export const createUser = catchAsync(async (_req, res) => {
  res.status(405).json({
    status: 'fail',
    message:
      'Direct user creation is disabled. Please use the registration process.',
  });
});

// ======================================================
// GET USERS
// ======================================================

export const getUser = getOne(User);

export const getAllUsers = getAll(User);

// ======================================================
// ADMIN UPDATE USER
//
// Only explicitly permitted profile fields can
// be modified through this endpoint.
// ======================================================

export const updateUser = catchAsync(async (req, res, next) => {
  if (containsProtectedFields(req.body)) {
    return next(
      new AppError(
        'Protected account fields cannot be updated through this endpoint.',
        400,
      ),
    );
  }

  const filteredBody = filterObj(
    req.body,
    'firstname',
    'lastname',
    'username',
    'email',
    'phone',
    'gender',
    'occupation',
    'chieftaincyTitle',
    'state',
    'localGovernment',
    'city',
    'address',
  );

  const currentUser = await User.findById(req.params.id);

  if (!currentUser) {
    return next(new AppError('User not found', 404));
  }

  if (
    filteredBody.firstname !== undefined ||
    filteredBody.lastname !== undefined
  ) {
    const firstname = filteredBody.firstname ?? currentUser.firstname;

    const lastname = filteredBody.lastname ?? currentUser.lastname;

    filteredBody.fullname = `${firstname} ${lastname}`.trim();
  }

  const updatedUser = await User.findByIdAndUpdate(
    req.params.id,
    filteredBody,
    {
      returnDocument: 'after',
      runValidators: true,
    },
  ).select(
    '-password -passwordConfirm -passwordResetToken -passwordResetExpires',
  );

  if (!updatedUser) {
    return next(new AppError('User not found', 404));
  }

  res.status(200).json({
    status: 'success',

    data: {
      data: updatedUser,
    },
  });
});

// ======================================================
// ADMIN DELETE USER
// ======================================================

export const deleteUser = deleteOne(User);
