import mongoose, { Document, Schema } from 'mongoose';
import validator from 'validator';

export interface IMemberSignupRequest extends Document {
  fullname: string;

  username: string;

  email: string;

  password?: string;

  phone: string;

  gender: string;

  occupation: string;

  chieftaincyTitle?: string;

  state: string;

  localGovernment: string;

  city: string;

  address: string;

  photo?: string;

  status: 'Pending' | 'Approved' | 'Rejected';

  adminNotes?: string;

  approvedAt?: Date;

  createdUser?: mongoose.Types.ObjectId;

  createdAt: Date;

  updatedAt: Date;
}

const memberSignupRequestSchema = new Schema<IMemberSignupRequest>(
  {
    fullname: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },

    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      validate: [validator.isEmail, 'Please provide a valid email address.'],
    },

    password: {
      type: String,
      required: function (this: IMemberSignupRequest): boolean {
        return this.status === 'Pending';
      },
      select: false,
      validate: {
        validator: function (value: string) {
          return /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(value);
        },
        message: 'Invalid password hash.',
      },
    },

    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },

    gender: {
      type: String,
      required: true,
      trim: true,
      maxlength: 50,
    },

    occupation: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },

    chieftaincyTitle: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200,
    },

    state: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    localGovernment: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    city: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    address: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },

    photo: {
      type: String,
      default: '',
      maxlength: 2048,
    },

    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
    },

    adminNotes: {
      type: String,
      trim: true,
      maxlength: 2000,
    },

    approvedAt: {
      type: Date,
    },

    createdUser: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,

    toJSON: {
      transform: (_doc, ret) => {
        delete (ret as any).password;
        delete (ret as any).passwordConfirm;

        return ret;
      },
    },

    toObject: {
      transform: (_doc, ret) => {
        delete (ret as any).password;
        delete (ret as any).passwordConfirm;

        return ret;
      },
    },
  },
);

memberSignupRequestSchema.index({
  status: 1,
  createdAt: -1,
});

export default mongoose.model<IMemberSignupRequest>(
  'MemberSignupRequest',
  memberSignupRequestSchema,
);
