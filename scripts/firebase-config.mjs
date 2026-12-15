import {readFileSync, existsSync} from "node:fs";
import {fileURLToPath} from "node:url";

export function validateClient(config, variant, expectedProject) {
  if (!["staging","release"].includes(variant)) throw Error("Invalid Firebase variant");
  if (variant === 'release' && (expectedProject !== 'hot-pizza-ace-production' ||
      config.client?.some(c => c.client_info?.android_client_info?.package_name?.endsWith('.staging'))))
    throw Error("Use a separate Firebase project for production.");
  if (config.private_key || config.type === 'service_account')
    throw Error("Server credentials are forbidden in Android builds.");
  const pkg = "com.hotpizzaace.ordering" + (variant === "staging" ? ".staging" : "");
  if (!expectedProject || config.project_info?.project_id !== expectedProject)
    throw Error("Firebase project does not match this build target.");
  const matches = config.client?.filter(c => c.client_info?.android_client_info?.package_name === pkg);
  const sender = config.project_info.project_number;
  if (matches?.length !== 1 || !/^\d+$/.test(sender) ||
      !matches[0].client_info.mobilesdk_app_id?.startsWith("1:" + sender + ":android:") ||
      !matches[0].api_key?.some(k => k.current_key))
    throw Error("Missing or ambiguous Firebase Android client for " + pkg);
}

export function checkFirebase(variant) {
  const path = fileURLToPath(new URL("../android/app/src/" + variant + "/google-services.json", import.meta.url));
  const project = process.env.HPA_FIREBASE_PROJECT_ID;
  const eas = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (variant === 'release') {
    const issues=releasePushIssues(process.env);
    if (issues.length) throw Error(issues.join(" "));
  }
  if (!existsSync(path) && !project && !eas && process.env.EXPO_PUBLIC_DIRECT_FCM !== 'true' &&
      process.env.EXPO_PUBLIC_FCM_DIAGNOSTIC !== 'true') return;
  if (!existsSync(path)) throw Error("Missing variant-specific Firebase client file.");
  validateClient(JSON.parse(readFileSync(path, "utf8")), variant, project);
  if (eas && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(eas))
    throw Error("Invalid Expo project ID.");
}

export function releasePushIssues(env) {
  const issues=[];
  if (env.EXPO_PUBLIC_FCM_DIAGNOSTIC === 'true') issues.push('Disable diagnostic token copying.');
  if (env.EXPO_PUBLIC_EAS_PROJECT_ID) issues.push('Use direct Android FCM only.');
  if (env.EXPO_PUBLIC_DIRECT_FCM !== 'true') issues.push('The release requires direct Android FCM.');
  if (env.HPA_FIREBASE_PROJECT_ID !== 'hot-pizza-ace-production')
    issues.push('Missing separate production Firebase project.');
  return issues;
}
