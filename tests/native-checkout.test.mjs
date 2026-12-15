import test from "node:test";
import assert from "node:assert/strict";
import {
  parseRazorpayCheckout,
  parseRazorpayProof,
  canResumeRazorpayCheckout,
} from "../src/payment-contract.mjs";
import { getCartTotals } from "../src/pricing.mjs";
const attemptId = "24568a00-7a35-4567-9d68-200000000001";
test("payment setup and proof are bound to the server-issued order", () => {
  const expected = { orderId: "internal-order", attemptId };
  const checkout = {
    ...expected,
    provider: "razorpay",
    mode: "test",
    keyId: "rzp_test_example",
    providerOrderId: "order_example",
    amount: 15000,
    currency: "INR",
  };
  assert.equal(parseRazorpayCheckout(checkout, expected).amount, 15000);
  assert.throws(() =>
    parseRazorpayCheckout({ ...checkout, orderId: "another" }, expected),
  );
  assert.throws(() =>
    parseRazorpayCheckout({ ...checkout, keyId: "rzp_live_wrong" }, expected),
  );
  assert.throws(() =>
    parseRazorpayProof(
      {
        razorpay_order_id: "order_other",
        razorpay_payment_id: "pay_example",
        razorpay_signature: "a".repeat(64),
      },
      "order_example",
    ),
  );
  assert.equal(
    canResumeRazorpayCheckout(
      {
        id: expected.orderId,
        status: "pending",
        paymentMode: "razorpay_test",
        paymentStatus: "paid",
      },
      attemptId,
      { ...expected, provider: "razorpay", mode: "test", resumable: true },
    ),
    false,
  );
});
test("delivery fees and rounded payable total use the selected fulfillment", () => {
  const product = {
    id: "side",
    name: "Side",
    available: true,
    price: 5050,
    sizes: [],
    crusts: [],
    toppings: [],
  };
  const items = [
    { id: "line-1", productId: "side", quantity: 1, toppingIds: [], notes: "" },
  ];
  const settings = {
    deliveryFee: 2000,
    couponMinimum: 0,
    couponMaximum: 0,
    couponPercent: 0,
  };
  assert.equal(
    getCartTotals(items, [product], settings, "", "pickup").total,
    5100,
  );
  assert.equal(
    getCartTotals(items, [product], settings, "", "delivery").total,
    7100,
  );
});
