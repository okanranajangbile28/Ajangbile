import { Request, Response } from 'express';
import Stripe from 'stripe';
import StripeWebhookEvent from '../models/stripeWebhookEventModel';

let stripeClient: Stripe | null | undefined;

const getStripeClient = (): Stripe | null => {
  if (stripeClient !== undefined) {
    return stripeClient;
  }

  stripeClient = process.env.STRIPE_SECRET_KEY
    ? new Stripe(process.env.STRIPE_SECRET_KEY)
    : null;

  return stripeClient;
};

const isDuplicateKeyError = (error: unknown): boolean =>
  Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: number }).code === 11000,
  );

/**
 * Verify a provider signature, persist only the identifiers needed by the
 * worker, then acknowledge. Customer details and the full Stripe payload are
 * deliberately not copied into the webhook inbox.
 */
export const receiveStripeWebhook = async (
  req: Request,
  res: Response,
  webhookSecretName: string,
): Promise<void> => {
  const stripe = getStripeClient();

  if (!stripe) {
    res.status(500).json({
      success: false,
      message: 'Stripe is not configured.',
    });
    return;
  }

  const signature = req.get('stripe-signature');

  if (!signature) {
    res.status(400).json({
      success: false,
      message: 'Missing Stripe signature.',
    });
    return;
  }

  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({
      success: false,
      message: 'Stripe webhook body must be the original raw request body.',
    });
    return;
  }

  const webhookSecret = process.env[webhookSecretName];

  if (!webhookSecret) {
    console.error(`[StripeWebhook] Missing configuration: ${webhookSecretName}`);
    res.status(500).json({
      success: false,
      message: 'Stripe webhook secret is not configured.',
    });
    return;
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
  } catch {
    console.error('[StripeWebhook] Signature verification failed.');
    res.status(400).json({
      success: false,
      message: 'Invalid Stripe webhook signature.',
    });
    return;
  }

  if (event.type === 'payment_intent.payment_failed') {
    // Failed attempts are not payment records. The Admin lists exclude unpaid
    // Stripe checkouts while keeping manual bank-transfer review intact.
    res.status(200).json({ success: true, received: true });
    return;
  }

  if (event.type !== 'checkout.session.completed') {
    res.status(200).json({ success: true, received: true });
    return;
  }

  const session = event.data.object as Stripe.Checkout.Session;

  if (!session.id) {
    res.status(400).json({
      success: false,
      message: 'Stripe checkout session ID is missing.',
    });
    return;
  }

  try {
    await StripeWebhookEvent.create({
      stripeEventId: event.id,
      eventType: event.type,
      checkoutSessionId: session.id,
      status: 'pending',
      attempts: 0,
      nextAttemptAt: new Date(),
    });
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      try {
        const retry = await StripeWebhookEvent.updateOne(
          { stripeEventId: event.id, status: 'failed' },
          {
            $set: {
              status: 'pending',
              attempts: 0,
              nextAttemptAt: new Date(),
              processingStartedAt: undefined,
              processedAt: undefined,
              lastError: '',
            },
          },
        );

        if (retry.matchedCount > 0) {
          res.status(202).json({
            success: true,
            received: true,
            retryQueued: true,
          });
          return;
        }
      } catch (retryError: unknown) {
        console.error('[StripeWebhook] Failed to requeue durable event.', {
          eventId: event.id,
          errorName:
            retryError instanceof Error ? retryError.name : 'UnknownError',
        });
        res.status(500).json({
          success: false,
          message: 'Stripe event could not be durably requeued.',
        });
        return;
      }

      res.status(200).json({
        success: true,
        received: true,
        duplicate: true,
      });
      return;
    }

    console.error('[StripeWebhook] Durable event acceptance failed.', {
      eventId: event.id,
      eventType: event.type,
      errorName: error instanceof Error ? error.name : 'UnknownError',
    });
    res.status(500).json({
      success: false,
      message: 'Stripe event could not be durably accepted.',
    });
    return;
  }

  res.status(202).json({ success: true, received: true });
};
