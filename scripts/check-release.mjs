import { createHash } from "node:crypto";
import {checkFirebase} from "./firebase-config.mjs";
import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";
import { policy } from "../src/release-policy.mjs";
const env = process.env;
const problems = [];
if (env.EXPO_NO_DOTENV !== "1") problems.push("Disable automatic dotenv loading to exclude local staging values.");
if (!policy.production) problems.push("Provide matching production store URL, confirmed Supabase project reference, URL and production target.");
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "")) problems.push("Supply the production publishable key.");
else if (createHash("sha256").update(env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY).digest("hex") !== "346b4d5fd34b16960a6a3915c1bd6115086e6c1e6932813958cbb63de4113957") problems.push("Publishable key does not match the reviewed production project.");
const privateBuild = env.HPA_RELEASE_PROFILE === "owner-verification";
if (env.HPA_RELEASE_PROFILE && !privateBuild) problems.push("Unknown release profile.");
if (privateBuild) {
  if (!policy.branchCash || policy.cash || policy.paymentMode !== "razorpay_live")
    problems.push("Owner verification requires live online checkout and branch-controlled cash.");
} else if (env.EXPO_PUBLIC_ENABLE_COD !== "false" || env.EXPO_PUBLIC_LIVE_CHECKOUT !== "false") {
  problems.push("Keep payments disabled during preparation.");
}
for (const name of ["HPA_UPLOAD_STORE","HPA_UPLOAD_ALIAS","HPA_UPLOAD_STORE_PASSWORD","HPA_UPLOAD_KEY_PASSWORD"]) {
  if (!env[name]?.trim()) problems.push("Missing " + name);
}
if (env.HPA_UPLOAD_STORE && (!isAbsolute(env.HPA_UPLOAD_STORE) || !existsSync(env.HPA_UPLOAD_STORE) || /debug\.keystore$/i.test(env.HPA_UPLOAD_STORE))) problems.push("Select an existing private upload keystore by absolute path.");
if (env.HPA_UPLOAD_ALIAS?.toLowerCase() === "androiddebugkey") problems.push("Debug signing is not allowed.");
try { checkFirebase("release"); } catch (error) {
  problems.push(error instanceof SyntaxError ? "Invalid Firebase client JSON." : error.message);
}
if (problems.length) {
  console.error("Release build blocked. No credentials displayed.");
  for (const reason of problems) console.error("- " + reason);
  process.exitCode = 1;
} else if (privateBuild) console.log("Owner verification. Online checkout enabled, cash controlled by branch.");
else console.log("Local inputs present. Checkout disabled. Remote state not verified.");

