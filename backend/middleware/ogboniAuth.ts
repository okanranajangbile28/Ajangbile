import { Request, Response, NextFunction } from 'express';

import jwt, { JwtPayload } from 'jsonwebtoken';
import { isValidObjectId } from 'mongoose';

import OgboniMember from '../models/OgboniMember';
import AppError from '../utils/appError';
import { logSafeError } from '../utils/safeLog';

// ================= VERIFY JWT =================

const verifyToken = (token: string, secret: string): Promise<JwtPayload> => {
  return new Promise((resolve, reject) => {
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
          return reject(new Error('Invalid authentication token'));
        }

        resolve(decoded as JwtPayload);
      },
    );
  });
};

// ================= PROTECT OGBONI MEMBER =================

export const protectOgboniMember = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const authorization = req.headers.authorization;
    const match = authorization?.match(/^Bearer\s+(\S+)$/i);
    const bearerToken = match?.[1];
    const token =
      bearerToken && !['null', 'undefined'].includes(bearerToken.toLowerCase())
        ? bearerToken
        : req.cookies?.ogboni_jwt;

    if (
      (authorization && !match) ||
      typeof token !== 'string' ||
      token.length === 0 ||
      token.length > 8192
    ) {
      return next(
        new AppError('You must be logged in as an Ogboni member.', 401),
      );
    }

    const secret = process.env.JWT_SECRET;

    if (!secret || secret.length < 32) {
      return next(new AppError('Authentication configuration error.', 500));
    }

    let decoded: JwtPayload;

    try {
      decoded = await verifyToken(token, secret);
    } catch {
      return next(
        new AppError('Invalid or expired Ogboni member session.', 401),
      );
    }

    // Verify token type and required claims
    if (
      decoded.type !== 'ogboni-member' ||
      typeof decoded.id !== 'string' ||
      !isValidObjectId(decoded.id) ||
      typeof decoded.iat !== 'number' ||
      typeof decoded.exp !== 'number'
    ) {
      return next(new AppError('Invalid Ogboni member authentication.', 401));
    }

    // Retrieve the current membership account
    const member = await OgboniMember.findById(decoded.id);

    if (!member) {
      return next(new AppError('Ogboni member account no longer exists.', 401));
    }

    // Verify current approval status
    if (member.approved !== true || member.rejectedAt) {
      return next(
        new AppError('Your Ogboni membership is no longer approved.', 403),
      );
    }

    // Invalidate old tokens after password changes
    if (member.passwordChangedAt) {
      const changedTimestamp = Math.floor(
        member.passwordChangedAt.getTime() / 1000,
      );

      if (decoded.iat <= changedTimestamp) {
        return next(
          new AppError('Password changed. Please log in again.', 401),
        );
      }
    }

    // Preserve existing request compatibility
    req.ogboniMember = member;

    res.locals.ogboniMemberId = member._id.toString();

    res.set('Cache-Control', 'no-store');

    next();
  } catch (error) {
    logSafeError('ogboniAuth.authentication_middleware_failed', error);

    return next(new AppError('Unable to authenticate membership.', 500));
  }
};

// ================= PROFILE OWNERSHIP =================

export const restrictToOwnProfile = (
  req: Request,
  _res: Response,
  next: NextFunction,
): void => {
  if (!req.ogboniMember) {
    return next(new AppError('Membership authentication required.', 401));
  }

  if (!isValidObjectId(req.params.id)) {
    return next(new AppError('Invalid member ID.', 400));
  }

  if (req.ogboniMember._id.toString() !== req.params.id) {
    return next(new AppError('You can only modify your own profile.', 403));
  }

  next();
};
