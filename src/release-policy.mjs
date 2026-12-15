// These are public deployment identifiers. No gateway or admin secrets belong here.
export const stagingUrl = "https://cuehifcfukilhtfjhyoy.supabase.co";
export const stagingStore = "https://hotpizzaace-development.onrender.com";

export function checkoutPolicy({ base, store, target, project, online, cash }) {
  const staging = (!target || target === "staging") &&
    base === stagingUrl && store === stagingStore;
  const production = target === "production" && project === "xkvydujnsdqcsmooylwq" &&
    base === "https://" + project + ".supabase.co" && base !== stagingUrl &&
    store === "https://hotpizzaace.com";
  const mode = staging ? "test" : production && online === "true" ? "live" : null;
  return {
    staging, production, mode,
    paymentMode: mode && "razorpay_" + mode,
    branchCash: production && mode === "live" && cash === "branch",
    cash: staging || (production && cash === "true"),
    catalogMode: staging ? "development" : production ? "production" : null,
  };
}

export const policy = checkoutPolicy({
  base: process.env.EXPO_PUBLIC_SUPABASE_URL,
  store: process.env.EXPO_PUBLIC_STORE_URL,
  target: process.env.EXPO_PUBLIC_TARGET,
  project: process.env.EXPO_PUBLIC_PRODUCTION_REF,
  online: process.env.EXPO_PUBLIC_LIVE_CHECKOUT,
  cash: process.env.EXPO_PUBLIC_ENABLE_COD,
});

export function permitsMethod(method, rules = policy, methods = []) {
  if (method === "cash") return rules.cash || (rules.branchCash === true && Array.isArray(methods) && methods.includes("cash"));
  return !!rules.mode && ["upi", "card"].includes(method);
}
