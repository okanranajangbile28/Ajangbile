import axios from 'axios';

const EXCHANGE_RATE_URL = 'https://open.er-api.com/v6/latest/USD';

const CACHE_DURATION = 60 * 60 * 1000;

const MAX_RATE_AGE = 48 * 60 * 60 * 1000;

interface ExchangeRate {
  rate: number;
  fetchedAt: number;
  updatedAt: number;
  source: string;
}

let cachedRate: ExchangeRate | null = null;

// ======================================================
// GET USD TO NGN EXCHANGE RATE
// ======================================================

export const getUsdToNgnRate = async (): Promise<ExchangeRate> => {
  const now = Date.now();

  if (
    cachedRate &&
    now - cachedRate.fetchedAt < CACHE_DURATION &&
    now - cachedRate.updatedAt < MAX_RATE_AGE
  ) {
    return { ...cachedRate };
  }

  try {
    const response = await axios.get(EXCHANGE_RATE_URL, {
      timeout: 10000,
      maxRedirects: 0,
    });

    const data = response.data;

    if (data.result !== 'success' || data.base_code !== 'USD') {
      throw new Error('Invalid exchange rate response');
    }

    const rate = Number(data.rates?.NGN);

    const updatedAt = Number(data.time_last_update_unix) * 1000;

    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error('Invalid USD to NGN exchange rate');
    }

    if (
      !Number.isFinite(updatedAt) ||
      updatedAt <= 0 ||
      updatedAt > now + 300000 ||
      now - updatedAt >= MAX_RATE_AGE
    ) {
      throw new Error('Exchange rate is outdated');
    }

    cachedRate = {
      rate,
      fetchedAt: Date.now(),
      updatedAt,
      source: 'ExchangeRate-API',
    };

    return { ...cachedRate };
  } catch {
    if (cachedRate && Date.now() - cachedRate.updatedAt < MAX_RATE_AGE) {
      return { ...cachedRate };
    }

    throw new Error(
      'Exchange rate temporarily unavailable. Please try again later.',
    );
  }
};

// ======================================================
// CONVERT USD TO NGN AND KOBO
// ======================================================

export const convertUsdToNgn = async (usdAmount: number) => {
  if (!Number.isFinite(usdAmount) || usdAmount <= 0) {
    throw new Error('Invalid USD amount');
  }

  const usdCents = Math.round(usdAmount * 100);

  if (!Number.isSafeInteger(usdCents) || usdCents <= 0) {
    throw new Error('Invalid USD amount');
  }

  const exchangeRate = await getUsdToNgnRate();

  const amountInKobo = Math.round(usdCents * exchangeRate.rate);

  if (!Number.isSafeInteger(amountInKobo) || amountInKobo <= 0) {
    throw new Error('Invalid converted payment amount');
  }

  return {
    usdAmount: usdCents / 100,
    ngnAmount: amountInKobo / 100,
    amountInKobo,
    exchangeRate: exchangeRate.rate,
    rateUpdatedAt: new Date(exchangeRate.updatedAt),
    source: exchangeRate.source,
  };
};
