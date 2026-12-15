export function updatePath(manifest, mode, installed) {
  if (
    !["development", "production"].includes(mode) ||
    manifest?.mode !== mode ||
    manifest?.published !== true
  )
    return null;
  const valid = (v) =>
    typeof v === "string" && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v);
  if (!valid(installed) || !valid(manifest.version)) return null;
  const current = installed.split(".").map(Number),
    latest = manifest.version.split(".").map(Number);
  const i = current.findIndex((n, k) => n !== latest[k]);
  return i >= 0 && latest[i] > current[i] ? "/android" : null;
}
