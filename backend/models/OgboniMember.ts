import mongoose from 'mongoose';
import validator from 'validator';

// Remove sensitive information from API responses
const removeSensitiveFields = (_doc: unknown, ret: Record<string, any>) => {
  delete ret.password;
  delete ret.passwordResetToken;
  delete ret.passwordResetExpires;

  return ret;
};

const ogboniMemberSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,

      validate: [validator.isEmail, 'Please provide a valid email address'],
    },

    password: {
      type: String,
      required: true,
      select: false,
    },

    // Profile Photo (Cloudinary URL)
    photo: {
      type: String,
      default: '',
    },

    fullName: {
      type: String,
      default: '',
    },

    phoneNumber: {
      type: String,
      default: '',
    },

    gender: {
      type: String,
      default: '',
    },

    dateOfBirth: {
      type: String,
      default: '',
    },

    occupation: {
      type: String,
      default: '',
    },

    chiefTitle: {
      type: String,
      default: 'Not Assigned',
    },

    state: {
      type: String,
      default: '',
    },

    lga: {
      type: String,
      default: '',
    },

    city: {
      type: String,
      default: '',
    },

    address: {
      type: String,
      default: '',
    },

    reason: {
      type: String,
      default: '',
    },

    approved: {
      type: Boolean,
      default: false,
    },

    rejectedAt: {
      type: Date,
      default: null,
    },

    rejectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    // Password Reset
    passwordResetToken: {
      type: String,
      default: null,
      select: false,
    },

    passwordResetExpires: {
      type: Date,
      default: null,
      select: false,
    },

    // Used to invalidate old authentication tokens
    // following a password change
    passwordChangedAt: {
      type: Date,
      default: null,
    },
  },

  {
    timestamps: true,

    toJSON: {
      transform: removeSensitiveFields,
    },

    toObject: {
      transform: removeSensitiveFields,
    },
  },
);

export default mongoose.model('OgboniMember', ogboniMemberSchema);
