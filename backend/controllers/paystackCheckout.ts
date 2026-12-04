import catchAsync from '../utils/catchAsync';
import getUniqueValues from '../utils/uniqueValues';
import { CartItem, IBaseObject } from '../types';

// ======================================================
// ARRANGE CART ITEMS
// Retained for compatibility with PayPal checkout.
// ======================================================

export const arrangeCart = (orderItems: CartItem[]): IBaseObject[] => {
  const uniqueID = getUniqueValues(orderItems, 'productID');

  const newOrderItems = uniqueID.map((id) => {
    const itemsWithSameID = orderItems.filter((item) => item.productID === id);

    const baseObject = itemsWithSameID.reduce(
      (acc: IBaseObject, item: CartItem) => {
        acc.productID = id;
        acc.productName = item.productName;
        acc.price = item.price;
        acc.image = item.image;

        acc.sizes.push({
          size: item.size || '',
          quantity: item.amount,
        });

        acc.totalQuantity += Number(item.amount);

        return acc;
      },
      {
        productName: '',
        price: 0,
        totalQuantity: 0,
        image: '',
        sizes: [],
        productID: '',
      },
    );

    return baseObject;
  });

  return newOrderItems;
};

// ======================================================
// PAYSTACK CHECKOUT
// Temporarily disabled pending secure integration.
// ======================================================

export const getCheckoutSession = catchAsync(async (req, res) => {
  res.status(503).json({
    status: 'fail',
    message:
      'Paystack checkout is temporarily unavailable. Please use another payment method.',
  });
});

// ======================================================
// PAYSTACK PAYMENT VERIFICATION
// ======================================================

export const verifyOrder = catchAsync(async (req, res) => {
  res.status(503).json({
    status: 'fail',
    message: 'Paystack payment verification is temporarily unavailable.',
  });
});

// ======================================================
// PAYSTACK ORDER UPDATE
// ======================================================

export const updatePayStackOrder = catchAsync(async (req, res) => {
  res.status(503).json({
    status: 'fail',
    message: 'Paystack order updates are temporarily unavailable.',
  });
});

// ======================================================
// PAYSTACK WEBHOOK
// Return 503 rather than acknowledging an unprocessed
// payment as successfully handled.
// ======================================================

export const payStackWebHook = catchAsync(async (req, res) => {
  res.status(503).json({
    status: 'fail',
    message: 'Paystack webhook processing is temporarily unavailable.',
  });
});
