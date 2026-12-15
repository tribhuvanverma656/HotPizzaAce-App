import { loginCallback, readLoginCode } from "./auth-callback.mjs";
import { policy, permitsMethod } from "./release-policy.mjs";
import * as Browser from "expo-web-browser";
import * as Crypto from "expo-crypto";
import * as Store from "expo-secure-store";
import Razorpay from "react-native-razorpay";
import {
  parseRazorpayCheckout,
  parseRazorpayProof,
  parseRazorpayCheckoutStatus,
  canResumeRazorpayCheckout,
} from "./payment-contract.mjs";

const base = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const refreshKey = "customer.refresh";
let session = null;
let refreshPromise;

async function post(path, body, token) {
  if (!policy.catalogMode || !key?.startsWith("sb_publishable_"))
    throw new Error("Customer service is not configured.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(base + path, {
      method: "POST",
      headers: {
        apikey: key,
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(
        data.msg ||
          data.error_description ||
          data.error ||
          "Unable to reach the ordering service.",
      );
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}
async function saveSession(data) {
  if (!data.user?.id || !data.access_token || !data.refresh_token)
    throw new Error("Sign-in could not be verified.");
  await Store.setItemAsync(refreshKey, data.refresh_token);
  session = {
    user: data.user,
    token: data.access_token,
    expires: Date.now() + data.expires_in * 1000,
  };
  return session;
}
export async function restoreCustomer() {
  if (session?.expires > Date.now() + 60000) return session;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refresh_token = await Store.getItemAsync(refreshKey);
      if (!refresh_token) return null;
      try {
        return await saveSession(
          await post("/auth/v1/token?grant_type=refresh_token", {
            refresh_token,
          }),
        );
      } catch (e) {
        if (![400, 401, 403].includes(e.status)) throw e;
        session = null;
        await Store.deleteItemAsync(refreshKey);
        return null;
      }
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}
export async function signIn(email, password) {
  return saveSession(
    await post("/auth/v1/token?grant_type=password", {
      email: email.trim(),
      password,
    }),
  );
}
export async function requestOtp(address) {
  await post("/auth/v1/otp", { ...address, create_user: true });
}
export async function verifyOtp(address, token) {
  if (!/^\d{6,8}$/.test(token))
    throw Error("Enter the latest verification code.");
  return saveSession(
    await post("/auth/v1/verify", {
      ...address,
      type: address.phone ? "sms" : "email",
      token,
    }),
  );
}
export async function appleLogin() {
  return saveSession(await providerSession("apple"));
}
export async function googleSession() {
  return providerSession("google");
}
async function providerSession(provider) {
  const callback = loginCallback(policy);
  const verifier =
    Crypto.randomUUID().replace(/-/g, "") +
    Crypto.randomUUID().replace(/-/g, "");
  const challenge = (
    await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      verifier,
      { encoding: Crypto.CryptoEncoding.BASE64 },
    )
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const url = new URL(base + "/auth/v1/authorize");
  for (const [k, v] of Object.entries({
    provider,
    redirect_to: callback,
    code_challenge: challenge,
    code_challenge_method: "s256",
  }))
    url.searchParams.set(k, v);
  const result = await Browser.openAuthSessionAsync(url.toString(), callback);
  if (result.type !== "success")
    throw new Error("Sign-in was closed. You can try again.");
  const code = readLoginCode(result.url, callback);
  return post("/auth/v1/token?grant_type=pkce", {
    auth_code: code,
    code_verifier: verifier,
  });
}
export async function googleLogin() {
  return saveSession(await googleSession());
}
export async function logoutCustomer() {
  const token = session?.token;
  session = null;
  await Store.deleteItemAsync(refreshKey);
  if (token)
    await post("/auth/v1/logout?scope=local", {}, token).catch(() => {});
}
let creatingGuest;
export async function guestCustomer(create = false) {
  if (!creatingGuest)
    creatingGuest = (async () => {
      let id = await Store.getItemAsync("guest.current");
      if (!id && create) {
        id = "guest." + Crypto.randomUUID();
        await Store.setItemAsync("guest.current", id);
      }
      return id ? { id, guest: true } : null;
    })().finally(() => {
      creatingGuest = null;
    });
  const result = await creatingGuest;
  return !result && create ? guestCustomer(true) : result;
}
export async function forgetGuest() {
  const guest = await guestCustomer();
  if (guest) await Store.deleteItemAsync("customer.device." + guest.id);
  await Store.deleteItemAsync("guest.current");
}
const nonces = new Map();
async function deviceNonce(nonceKey) {
  let guestSession = await Store.getItemAsync(nonceKey);
  if (!guestSession) {
    guestSession = (Crypto.randomUUID() + Crypto.randomUUID()).replace(
      /-/g,
      "",
    );
    await Store.setItemAsync(nonceKey, guestSession);
  }
  return guestSession;
}
export async function commerce(userId, path, body) {
  const guest = userId?.startsWith("guest.");
  const current = guest ? await guestCustomer() : await restoreCustomer();
  if (!current || (guest ? current.id : current.user.id) !== userId)
    throw Error("Reopen your orders to check your session.");
  const nonceKey = "customer.device." + userId;
  if (!nonces.has(nonceKey))
    nonces.set(
      nonceKey,
      deviceNonce(nonceKey).finally(() => nonces.delete(nonceKey)),
    );
  const guestSession = await nonces.get(nonceKey);
  return post(
    "/functions/v1/hpa-commerce",
    {
      method: body === undefined ? "GET" : "POST",
      path,
      body: body ?? null,
      guestSession,
    },
    guest ? undefined : current.token,
  );
}
export async function placeOrder(user, request, methods) {
  if (!permitsMethod(request.paymentMethod, policy, methods))
    throw new Error("This payment method is unavailable. Review your order.");
  const key = "cart." + user.id;
  const hash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    JSON.stringify(request),
  );
  const previous = JSON.parse((await Store.getItemAsync(key)) || "null");
  const idempotencyKey =
    previous?.hash === hash ? previous.id : Crypto.randomUUID();
  await Store.setItemAsync(key, JSON.stringify({ hash, id: idempotencyKey }));
  const { order } = await commerce(user.id, ["orders"], {
    ...request,
    idempotencyKey,
  });
  if (!order?.id || !request.branchId || order.branchId !== request.branchId)
    throw new Error("Check My orders to confirm this order.");
  // Only retire the retry ID after the server acknowledges this order.
  await Store.deleteItemAsync(key).catch(() => {});
  return order;
}
export async function payOrder(user, order) {
  if (
    !policy.mode ||
    order.paymentMode !== policy.paymentMode ||
    order.paymentReviewRequired ||
    order.refundSyncPending ||
    order.refund ||
    order.status !== "pending" ||
    !["initiated", "failed"].includes(order.paymentStatus)
  )
    throw new Error(
      "This order is unavailable for payment. Refresh its status.",
    );
  const storage = "attempt." + user.id + "." + order.id;
  const saved = JSON.parse((await Store.getItemAsync(storage)) || "null");
  const attemptId = saved?.id || Crypto.randomUUID();
  const args = { attemptId },
    expected = { attemptId, orderId: order.id };
  const action = (name, data) =>
    commerce(user.id, ["orders", order.id, "payment", name], data);
  if (saved?.proof) {
    const result = await action("verify", { attemptId, ...saved.proof });
    await Store.deleteItemAsync(storage);
    return result.order;
  }
  if (saved?.opened) {
    const state = parseRazorpayCheckoutStatus(
      await action("status", args),
      expected,
    );
    if (!canResumeRazorpayCheckout(order, attemptId, state))
      throw new Error(
        "Payment is being checked. Refresh the order before paying again.",
      );
  }
  await Store.setItemAsync(
    storage,
    JSON.stringify({ id: attemptId, opened: !!saved?.opened }),
  );
  const checkout = parseRazorpayCheckout(
    await action("checkout", args),
    expected,
  );
  if (checkout.mode !== policy.mode || checkout.amount !== order.total)
    throw new Error("Payment total or checkout mode changed. Review the order.");
  await Store.setItemAsync(
    storage,
    JSON.stringify({ id: attemptId, opened: true }),
  );
  let result;
  try {
    result = await Razorpay.open({
      key: checkout.keyId,
      order_id: checkout.providerOrderId,
      amount: checkout.amount,
      currency: checkout.currency,
      name: order.branchName
        ? "Hot Pizza Ace · " + order.branchName
        : "Hot Pizza Ace",
      description: order.number,
      prefill: {
        method: order.paymentMethod,
        email: user.email || "",
        contact: order.customer.phone,
        name: order.customer.name,
      },
      theme: { color: "#AD2B1A" },
    });
  } catch {
    throw new Error(
      "Payment did not finish. Check the payment status here before retrying.",
    );
  }
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
    parseRazorpayProof(result, checkout.providerOrderId);
  const proof = { razorpay_order_id, razorpay_payment_id, razorpay_signature };
  await Store.setItemAsync(storage, JSON.stringify({ id: attemptId, proof }));
  const verified = (await action("verify", { attemptId, ...proof })).order;
  await Store.deleteItemAsync(storage);
  return verified;
}

export async function syncAccountCart(owner, branch, revision, items) {
  const current = await restoreCustomer();
  if (!current || current.user.id !== owner) throw Error("Account changed");
  return post("/rest/v1/rpc/hpa_account_cart", {
    p_owner: owner, p_branch: branch, p_revision: revision, p_items: items,
  }, current.token);
}
