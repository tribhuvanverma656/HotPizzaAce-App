export function pickupArgs(order, fix, now = Date.now()) {
  const { latitude: lat, longitude: lon, accuracy } = fix?.coords || {};
  if (
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    !Number.isFinite(lon) ||
    Math.abs(lon) > 180 ||
    !Number.isFinite(fix?.timestamp) ||
    Math.abs(now - fix.timestamp) > 30000 ||
    !Number.isFinite(accuracy) ||
    accuracy < 0 ||
    accuracy > 200
  )
    throw Error("Waiting for accurate GPS. Move outdoors and retry pickup.");
  return {
    p_order: order,
    p_lat: lat,
    p_lon: lon,
    p_at: Math.round(fix.timestamp),
    p_accuracy: accuracy,
  };
}
