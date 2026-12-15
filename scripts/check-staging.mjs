import {checkFirebase} from "./firebase-config.mjs";
import { createRequire } from "node:module";
const fromExpo = createRequire(import.meta.resolve("expo/package.json"));
process.env.NODE_ENV = "production";
fromExpo("@expo/env").load(process.cwd(), { silent: true });
const { policy } = await import("../src/release-policy.mjs");
if (!policy.staging || process.env.EXPO_PUBLIC_LIVE_CHECKOUT === "true" ||
    !process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_")) {
  console.error("Staging requires the staging store and Supabase project, a publishable key and no live checkout.");
  process.exitCode = 1;
}

checkFirebase("staging");
