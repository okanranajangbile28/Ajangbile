import jwt, { JwtPayload } from 'jsonwebtoken';
import { NextFunction, Request, Response } from 'express';

const TOKEN_ISSUER = 'ajangbile-membership';
const TOKEN_AUDIENCE = 'membership-application-fee-receipt';
const TOKEN_PURPOSE = 'submit-application-fee-receipt';
const TOKEN_LIFETIME_SECONDS = 2 * 60 * 60;

const getSigningSecret = (): string => {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error('Invalid receipt authorization configuration.');
  }

  return secret;
};

export const assertApplicationReceiptAuthorizationConfigured = (): void => {
  getSigningSecret();
};

export const createApplicationReceiptAuthorization = (
  applicationId: string,
): string =>
  jwt.sign(
    { purpose: TOKEN_PURPOSE },
    getSigningSecret(),
    {
      algorithm: 'HS256',
      audience: TOKEN_AUDIENCE,
      expiresIn: TOKEN_LIFETIME_SECONDS,
      issuer: TOKEN_ISSUER,
      subject: applicationId,
    },
  );

export const verifyApplicationReceiptAuthorization = (
  token: unknown,
  applicationId: unknown,
): boolean => {
  if (
    typeof token !== 'string' ||
    token.length === 0 ||
    token.length > 4096 ||
    typeof applicationId !== 'string' ||
    applicationId.length === 0
  ) {
    return false;
  }

  try {
    const payload = jwt.verify(token, getSigningSecret(), {
      algorithms: ['HS256'],
      audience: TOKEN_AUDIENCE,
      issuer: TOKEN_ISSUER,
    });

    return (
      typeof payload !== 'string' &&
      (payload as JwtPayload & { purpose?: string }).purpose === TOKEN_PURPOSE &&
      payload.sub === applicationId
    );
  } catch {
    return false;
  }
};

export const requireApplicationReceiptAuthorization = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const applicationId = req.get('x-application-id');
  const token = req.get('x-application-receipt-authorization');

  if (
    typeof applicationId !== 'string' ||
    !/^[a-f\d]{24}$/i.test(applicationId) ||
    !verifyApplicationReceiptAuthorization(token, applicationId)
  ) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({
      success: false,
      message:
        'This receipt submission is no longer authorized. Restart the application to continue.',
    });
    return;
  }

  next();
};
