import { policy } from "./release-policy.mjs";
const base = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export async function riderRequest(path, token, body) {
  if (!policy.catalogMode || !key?.startsWith("sb_publishable_")) {
    throw new Error("Partner sign-in has not been configured for this build.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(base + path, {
      method: "POST",
      signal: controller.signal,
      headers: {
        apikey: key,
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      if (path.includes("/token")) {
        if (res.status === 429 || res.status >= 500) {
          throw Object.assign(new Error(res.status === 429
            ? "Too many sign-in attempts. Wait a few minutes before trying again."
            : "Sign-in service temporarily unavailable. Try again later."), { transient: true });
        }
        if (path.includes("grant_type=refresh_token"))
          throw new Error("Session expired. Sign in again.");
        const details = await res.json().catch(() => null);
        if (details?.error_code === "invalid_credentials")
          throw new Error("Username or password incorrect. Use your latest rider password.");
        throw new Error("Partner sign-in unavailable. Ask the owner to check your rider account.");
      }
      if (res.status === 401 || res.status === 403)
        throw new Error(
          "Partner access unavailable. Sign in with an approved account.",
        );
      throw Object.assign(new Error("Delivery service is unavailable. Please try again."), {transient: res.status >= 500 || res.status === 429});
    }
    if (path.includes("/logout")) return;
    const response = await res.text();
    return response.trim() ? JSON.parse(response) : null;
  } catch (e) {
    if (controller.signal.aborted || e.name === "AbortError" || /fetch request has been canceled|network request failed/i.test(e.message) || e instanceof TypeError)
      throw Object.assign(new Error("Connection failed. Check your network and try again."), { transient: true });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
export async function riderProfile(token) {
  const result = await riderRequest(
    "/rest/v1/rpc/hpa_my_delivery_dashboard",
    token,
    {},
  );
  if (result === null) return null;
  if (!result?.name || !Array.isArray(result.orders))
    throw new Error("This account is not approved for deliveries.");
  return result;
}
export const logoutRider = (token) =>
  riderRequest("/auth/v1/logout?scope=local", token, {}).catch(() => {});
