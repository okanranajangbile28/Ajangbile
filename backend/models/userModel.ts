import crypto from 'crypto';
import validator from 'validator';
import bcrypt from 'bcrypt';

import { Model, model, models, Query, Schema } from 'mongoose';

import { IUser, IUserMethods } from '../types';

type UserModel = Model<IUser, {}, IUserMethods>;

// ======================================================
// REMOVE SENSITIVE FIELDS FROM SERIALIZED USER DATA
// ======================================================

const removeSensitiveFields = (_doc: unknown, ret: Record<string, any>) => {
  delete ret.password;
  delete ret.passwordConfirm;
  delete ret.passwordResetToken;
  delete ret.passwordResetExpires;
  delete ret.passwordChangedAt;

  return ret;
};

// ======================================================
// USER SCHEMA
// ======================================================

const userSchema = new Schema<IUser, UserModel, IUserMethods>(
  {
    firstname: {
      type: String,
      required: [true, 'Please provide your first name'],
      trim: true,
    },

    lastname: {
      type: String,
      required: [true, 'Please provide your last name'],
      trim: true,
    },

    fullname: {
      type: String,
      required: [true, 'Please provide your full name'],
      trim: true,
    },

    username: {
      type: String,
      lowercase: true,
      unique: true,
      required: [true, 'Please provide a username'],
      trim: true,
    },

    email: {
      type: String,
      required: [true, 'Please provide your email'],
      unique: true,
      lowercase: true,
      trim: true,

      validate: [validator.isEmail, 'Please provide a valid email'],
    },

    phone: {
      type: String,
      required: [true, 'Please provide your phone number'],
      trim: true,
    },

    gender: {
      type: String,
      required: [true, 'Please select your gender'],
    },

    occupation: {
      type: String,
      required: [true, 'Please provide your occupation'],
      trim: true,
    },

    chieftaincyTitle: {
      type: String,
      default: '',
      trim: true,
    },

    state: {
      type: String,
      required: [true, 'Please provide your state'],
    },

    localGovernment: {
      type: String,
      required: [true, 'Please provide your local government'],
    },

    city: {
      type: String,
      required: [true, 'Please provide your city'],
    },

    address: {
      type: String,
      required: [true, 'Please provide your address'],
    },

    // Cloudinary profile image URL
    photo: {
      type: String,
      default: '',
    },

    // Account role
    role: {
      type: String,
      enum: ['admin', 'developer', 'member'],
      default: 'member',
    },

    // Membership approval
    approvalStatus: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
    },

    approvedAt: Date,

    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },

    // Password
    password: {
      type: String,
      required: [true, 'Please provide a password'],
      minlength: 8,
      select: false,

      validate: {
        validator: function (this: any, value: string) {
          return Buffer.byteLength(value, 'utf8') <= 72;
        },

        message: 'Password must not exceed 72 bytes.',
      },
    },

    // Password confirmation
    passwordConfirm: {
      type: String,
      select: false,

      required: [
        function (this: any) {
          return this.isNew || this.isModified('password');
        },
        'Please confirm your password',
      ],

      validate: {
        validator: function (this: any, value: string) {
          return value === this.password;
        },

        message: 'Passwords are not the same!',
      },
    },

    // Required internally for JWT validation
    passwordChangedAt: Date,

    // Sensitive password recovery fields
    passwordResetToken: {
      type: String,
      select: false,
    },

    passwordResetExpires: {
      type: Number,
      select: false,
    },

    // Account activation
    active: {
      type: Boolean,
      default: true,
      select: false,
    },
  },

  {
    toJSON: {
      transform: removeSensitiveFields,
    },

    toObject: {
      transform: removeSensitiveFields,
    },
  },
);

// ======================================================
// HASH PASSWORD BEFORE SAVING
// ======================================================

userSchema.pre('save', async function (this: IUser) {
  if (!this.isModified('password')) {
    return;
  }

  if (Buffer.byteLength(this.password, 'utf8') > 72) {
    throw new Error('Password must not exceed 72 bytes.');
  }

  this.password = await bcrypt.hash(this.password, 12);

  this.passwordConfirm = undefined;
});

// ======================================================
// RECORD PASSWORD CHANGE
// ======================================================

userSchema.pre<IUser>('save', function (this: IUser) {
  if (!this.isModified('password') || this.isNew) {
    return;
  }

  this.passwordChangedAt = new Date(Date.now() - 1000);
});

// ======================================================
// EXCLUDE INACTIVE USERS
// ======================================================

userSchema.pre<Query<any, IUser>>(/^find/, function (this: Query<any, IUser>) {
  this.find({
    active: {
      $ne: false,
    },
  });
});

// ======================================================
// VERIFY PASSWORD
// ======================================================

userSchema.methods.correctPassword = async function (
  candidatePassword: string,
  userPassword: string,
) {
  if (
    typeof candidatePassword !== 'string' ||
    typeof userPassword !== 'string'
  ) {
    return false;
  }

  return bcrypt.compare(candidatePassword, userPassword);
};

// ======================================================
// CHECK WHETHER PASSWORD CHANGED AFTER JWT ISSUE
// ======================================================

userSchema.methods.changedPasswordAfter = function (
  this: IUser,
  JWTTimestamp: number,
) {
  if (this.passwordChangedAt) {
    const changedTimestamp = Math.floor(
      this.passwordChangedAt.getTime() / 1000,
    );

    return JWTTimestamp < changedTimestamp;
  }

  return false;
};

// ======================================================
// GENERATE SECURE PASSWORD RESET TOKEN
// ======================================================

userSchema.methods.createPasswordResetToken = function (this: IUser) {
  const resetToken = crypto.randomBytes(32).toString('hex');

  this.passwordResetToken = crypto
    .createHash('sha256')
    .update(resetToken)
    .digest('hex');

  // Token expires after 10 minutes
  this.passwordResetExpires = Date.now() + 10 * 60 * 1000;

  return resetToken;
};

// ======================================================
// EXPORT MODEL
// ======================================================

const User: UserModel =
  (models.User as unknown as UserModel | undefined) ??
  (model('User', userSchema as unknown as Schema) as unknown as UserModel);

export default User;
