const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function readRazorpayCapability(snapshot) {
  if (!snapshot || typeof snapshot !== "object") return null;
  const catalog = snapshot;
  const value = catalog.payments;
  if (!value || typeof value !== "object") return null;
  const payments = value;
  if (
    payments.provider !== "razorpay" ||
    payments.enabled !== true ||
    !(
      (catalog.mode === "development" && payments.mode === "test") ||
      (catalog.mode === "production" && payments.mode === "live")
    )
  )
    return null;
  return {
    provider: "razorpay",
    mode: payments.mode,
    enabled: true,
  };
}
export function parseRazorpayCheckout(value, expected) {
  if (!value || typeof value !== "object")
    throw new Error("Payment details are unavailable.");
  const result = value;
  if (
    result.provider !== "razorpay" ||
    !["test", "live"].includes(String(result.mode)) ||
    typeof result.keyId !== "string" ||
    !new RegExp(`^rzp_${result.mode}_[A-Za-z0-9]+$`).test(result.keyId) ||
    typeof result.providerOrderId !== "string" ||
    !/^order_[A-Za-z0-9]+$/.test(result.providerOrderId) ||
    !Number.isSafeInteger(result.amount) ||
    Number(result.amount) <= 0 ||
    result.currency !== "INR" ||
    result.orderId !== expected.orderId ||
    result.attemptId !== expected.attemptId ||
    !uuid.test(expected.attemptId)
  )
    throw new Error(
      "Payment details could not be verified. Check your order before trying again.",
    );
  return result;
}
export function parseRazorpayProof(value, providerOrderId) {
  if (!value || typeof value !== "object")
    throw new Error("Payment confirmation is incomplete.");
  const proof = value;
  if (
    proof.razorpay_order_id !== providerOrderId ||
    typeof proof.razorpay_payment_id !== "string" ||
    !/^pay_[A-Za-z0-9]+$/.test(proof.razorpay_payment_id) ||
    typeof proof.razorpay_signature !== "string" ||
    !/^[a-f0-9]{64}$/i.test(proof.razorpay_signature)
  )
    throw new Error(
      "Payment confirmation could not be verified. Check your order before paying again.",
    );
  return proof;
}
export function parseRazorpayCheckoutStatus(value, expected) {
  if (!value || typeof value !== "object")
    throw new Error("Payment status is unavailable.");
  const result = value;
  if (
    result.provider !== "razorpay" ||
    !["test", "live"].includes(String(result.mode)) ||
    result.orderId !== expected.orderId ||
    result.attemptId !== expected.attemptId ||
    !uuid.test(expected.attemptId) ||
    typeof result.resumable !== "boolean"
  )
    throw new Error(
      "Payment status could not be verified. Keep this order and check again.",
    );
  return result;
}
export function canResumeRazorpayCheckout(order, attemptId, capability) {
  if (!capability || typeof capability !== "object") return false;
  const result = capability;
  return (
    uuid.test(attemptId) &&
    order.status === "pending" &&
    ["initiated", "failed"].includes(order.paymentStatus) &&
    ["razorpay_test", "razorpay_live"].includes(order.paymentMode) &&
    result.provider === "razorpay" &&
    result.mode === (order.paymentMode === "razorpay_test" ? "test" : "live") &&
    result.orderId === order.id &&
    result.attemptId === attemptId &&
    result.resumable === true
  );
}
