import { policy } from "./release-policy.mjs";
import { getUnitPrice } from "./pricing.mjs";
import { readRazorpayCapability } from "./payment-contract.mjs";
export const BARRA = "barra";
export const storeOrigin = new URL(
  process.env.EXPO_PUBLIC_STORE_URL || "https://hotpizzaace.com",
).origin;
if (!storeOrigin.startsWith("https://"))
  throw new Error("The ordering website requires HTTPS.");

export function barraMenu(catalog) {
  return branchMenu(catalog, BARRA);
}

export function servesPin(branch, postalCode) {
  const { deliveryEnabled, servicePostalCodes } = branch.settings;
  return deliveryEnabled && /^\d{6}$/.test(postalCode) && servicePostalCodes?.includes(postalCode);
}

export function branchMenu(catalog, branchId) {
  const branch = catalog.branches.find((b) => b.id === branchId);
  if (!branch) throw new Error("The selected restaurant is unavailable.");
  const settings = branch.settings;
  const open =
    settings.acceptingOrders &&
    !settings.temporarilyClosed &&
    (settings.deliveryEnabled || settings.pickupEnabled);
  const hidden = new Set(
    catalog.categories.filter((c) => c.archived).map((c) => c.id),
  );
  return {
    branch,
    categories: catalog.categories
      .filter((c) => !c.archived)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    online: !!policy.mode && readRazorpayCapability(catalog)?.mode === policy.mode,
    open,
    products: (branch.products ?? catalog.products).filter(
      (p) => !p.archived && !hidden.has(p.categoryId),
    ),
  };
}

export function reviewCart(lines, products) {
  return lines.map(({ selection, name, unit }) => {
    const product = products.find(p => p.id === selection.productId);
    try {
      const price = getUnitPrice(product, selection);
      return {
        selection,
        name: product.name,
        unit: price,
        notice: price !== unit ? "Price updated from " + money(unit) + " to " + money(price) : "",
      };
    } catch (error) {
      return { selection, name, unit, issue: error.message };
    }
  });
}

export function firstSelection(product) {
  return {
    productId: product.id,
    sizeId: product.sizes[0]?.id,
    crustId: product.crusts[0]?.id,
    toppingIds: [],
    quantity: 1,
    notes: "",
  };
}
export function unitPrice(product, item) {
  const size = product.sizes.find((s) => s.id === item.sizeId);
  const extras = [
    ...product.crusts.filter((c) => c.id === item.crustId),
    ...product.toppings.filter((t) => item.toppingIds.includes(t.id)),
  ];
  return extras.reduce(
    (sum, o) => sum + (o.sizePrices?.[item.sizeId] ?? o.price),
    size?.price ?? product.price,
  );
}
// The nearby temple in the street address resolves to a different place in Maps.
export function pickupLocation(address) {
  return /\bBarra\b/i.test(address) && /\bKanpur\b/i.test(address) && /ME\s*346\b/i.test(address)
    ? "Hot Pizza Ace Barra Kanpur"
    : address;
}
export function directionsUrl(address, platform, pickup) {
  if (platform === "ios")
    return "https://maps.apple.com/?daddr=" + encodeURIComponent(address) +
      (pickup ? "&saddr=" + encodeURIComponent(pickup) : "");
  return (
    "https://www.google.com/maps/dir/?api=1&destination=" +
    encodeURIComponent(address) +
    (pickup ? "&origin=" + encodeURIComponent(pickup) : "")
  );
}
export const money = (paise) =>
  (paise < 0 ? "-₹" : "₹") + (Math.abs(paise) / 100).toLocaleString("en-IN", {
    minimumFractionDigits: paise % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });

export function photoUrl(image, origin = storeOrigin) {
  if (typeof image !== "string") return null;
  try {
    const url = new URL(image, origin);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (
      !image.startsWith("https://") &&
      (!image.startsWith("/") || url.origin !== origin)
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}
export function menuMatches(products, category, query) {
  const needle = query.trim().toLowerCase();
  return products.filter(
    (p) =>
      (category === "all" || p.categoryId === category) &&
      (p.name + " " + (p.description || "")).toLowerCase().includes(needle),
  );
}
