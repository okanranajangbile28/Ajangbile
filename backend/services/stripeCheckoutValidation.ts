import Stripe from 'stripe';

export const validatePaidCheckoutSession = (
  session: Stripe.Checkout.Session,
): number => {
  if (
    session.mode !== 'payment' ||
    session.status !== 'complete' ||
    session.payment_status !== 'paid'
  ) {
    throw new Error('Stripe checkout session is not a completed paid session.');
  }

  if (session.currency?.toLowerCase() !== 'usd') {
    throw new Error('Stripe checkout session currency is not supported.');
  }

  const amountCents = session.amount_total;

  if (!Number.isInteger(amountCents) || !amountCents || amountCents < 1) {
    throw new Error('Stripe checkout session amount is invalid.');
  }

  const expectedAmountCents = session.metadata?.expectedAmountCents;

  if (expectedAmountCents !== undefined) {
    const expected = Number(expectedAmountCents);

    if (!Number.isInteger(expected) || expected < 1 || expected !== amountCents) {
      throw new Error('Stripe checkout session amount does not match its order.');
    }
  }

  return amountCents;
};
