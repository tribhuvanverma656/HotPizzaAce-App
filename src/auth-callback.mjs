export function loginCallback(policy) {
  if (policy.staging) return "com.hotpizzaace.ordering.staging://auth/callback";
  if (policy.production) return "com.hotpizzaace.ordering://auth/callback";
  throw new Error("Customer service is not configured.");
}

export function readLoginCode(url, expected) {
  const invalid = new Error("Provider sign-in did not complete.");
  if (typeof url !== "string" || !url.startsWith(expected + "?") || url.includes("#"))
    throw invalid;
  const params = new URL(url).searchParams;
  const codes = params.getAll("code");
  if (params.has("error") || params.has("error_description") || codes.length !== 1 || !codes[0].trim())
    throw invalid;
  return codes[0];
}
