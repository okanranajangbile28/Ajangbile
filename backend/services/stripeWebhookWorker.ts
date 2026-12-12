import Stripe from 'stripe';
import StripeWebhookEvent from '../models/stripeWebhookEventModel';
import { processCompletedCheckout } from '../controllers/stripeCheckout';
import { processMembershipCheckout } from '../controllers/paymentController';
import {
  processCompletedConsultationCheckout,
} from '../controllers/consultationPaymentController';
import { validatePaidCheckoutSession } from './stripeCheckoutValidation';

const POLL_INTERVAL_MS = 2_000;
const PROCESSING_LEASE_MS = 120_000;
const MAX_ATTEMPTS = 10;
const MAX_RETRY_DELAY_MS = 15 * 60 * 1_000;

let stripeClient: Stripe | null = null;
let pollTimer: NodeJS.Timeout | undefined;
let activePoll: Promise<void> | undefined;

const getStripeClient = (): Stripe => {
  if (stripeClient) {
    return stripeClient;
  }

  const secretKey = process.env.STRIPE_SECRET_KEY;

  if (!secretKey) {
    throw new Error('Stripe is not configured.');
  }

  stripeClient = new Stripe(secretKey, {
    timeout: 10_000,
    maxNetworkRetries: 1,
  });

  return stripeClient;
};

const safeErrorCode = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return 'UnknownError';
  }

  const candidate = error as Error & { code?: unknown };
  const value = typeof candidate.code === 'string' ? candidate.code : error.name;

  return value.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 120) || 'ProcessingError';
};

export const processStripeCheckoutSession = async (
  session: Stripe.Checkout.Session,
): Promise<void> => {
  // checkout.session.completed can be unpaid for delayed payment methods.
  // Do not create a payment record unless Stripe confirms the session is paid.
  if (session.status !== 'complete' || session.payment_status !== 'paid') {
    return;
  }

  validatePaidCheckoutSession(session);

  const paymentType = session.metadata?.paymentType;

  if (paymentType === 'application_fee' || paymentType === 'initiation_fee') {
    await processMembershipCheckout(session);
    return;
  }

  if (paymentType === 'consultation') {
    await processCompletedConsultationCheckout(session);
    return;
  }

  if (!paymentType || paymentType === 'shop' || paymentType === 'order') {
    // Sessions created before the paymentType metadata was added are shop
    // checkouts. Their existing line-item product metadata remains supported.
    await processCompletedCheckout(session);
    return;
  }

  throw new Error('Unsupported Stripe checkout payment type.');
};

const processCheckoutEvent = async (
  event: InstanceType<typeof StripeWebhookEvent>,
): Promise<void> => {
  if (!event.checkoutSessionId) {
    throw new Error('Checkout session ID is missing from the durable event.');
  }

  const session = await getStripeClient().checkout.sessions.retrieve(
    event.checkoutSessionId,
  );

  await processStripeCheckoutSession(session);
};

const processClaimedEvent = async (
  event: InstanceType<typeof StripeWebhookEvent>,
): Promise<void> => {
  try {
    if (event.eventType === 'checkout.session.completed') {
      await processCheckoutEvent(event);
    }

    await StripeWebhookEvent.updateOne(
      { _id: event._id, status: 'processing' },
      {
        $set: {
          status: 'processed',
          processedAt: new Date(),
          processingStartedAt: undefined,
          lastError: '',
        },
      },
    );
  } catch (error: unknown) {
    const attempt = event.attempts;
    const isFinalAttempt = attempt >= MAX_ATTEMPTS;
    const backoffMs = Math.min(
      1_000 * 2 ** Math.max(0, attempt - 1),
      MAX_RETRY_DELAY_MS,
    );
    const errorCode = safeErrorCode(error);

    await StripeWebhookEvent.updateOne(
      { _id: event._id, status: 'processing' },
      {
        $set: {
          status: isFinalAttempt ? 'failed' : 'pending',
          nextAttemptAt: new Date(Date.now() + backoffMs),
          processingStartedAt: undefined,
          lastError: errorCode,
        },
      },
    );

    console.error('[StripeWebhook] Event processing failed.', {
      eventId: event.stripeEventId,
      eventType: event.eventType,
      attempt,
      state: isFinalAttempt ? 'failed' : 'retry_scheduled',
      errorCode,
    });
  }
};

const claimNextEvent = async () => {
  const now = new Date();
  const expiredLease = new Date(now.getTime() - PROCESSING_LEASE_MS);

  return StripeWebhookEvent.findOneAndUpdate(
    {
      $or: [
        { status: 'pending', nextAttemptAt: { $lte: now } },
        { status: 'processing', processingStartedAt: { $lte: expiredLease } },
      ],
    },
    {
      $set: {
        status: 'processing',
        processingStartedAt: now,
      },
      $inc: { attempts: 1 },
    },
    {
      sort: { createdAt: 1 },
      new: true,
    },
  );
};

const poll = async (): Promise<void> => {
  while (true) {
    const event = await claimNextEvent();

    if (!event) {
      return;
    }

    await processClaimedEvent(event);
  }
};

const runPoll = (): void => {
  if (activePoll) {
    return;
  }

  activePoll = poll()
    .catch((error: unknown) => {
      console.error('[StripeWebhook] Queue polling failed.', {
        errorCode: safeErrorCode(error),
      });
    })
    .finally(() => {
      activePoll = undefined;
    });
};

export const startStripeWebhookWorker = async (): Promise<void> => {
  await StripeWebhookEvent.init();

  if (pollTimer) {
    return;
  }

  pollTimer = setInterval(runPoll, POLL_INTERVAL_MS);
  runPoll();
  console.log('[StripeWebhook] Durable event worker started.');
};

export const stopStripeWebhookWorker = async (): Promise<void> => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = undefined;
  }

  if (activePoll) {
    await activePoll;
  }
};
