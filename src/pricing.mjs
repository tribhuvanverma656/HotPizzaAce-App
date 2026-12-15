// Barra checkout pricing, shared with the commerce service. Amounts are integer paise.
const MAX_AMOUNT = 100_000_000;
function checkAmount(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_AMOUNT)
    throw new Error("Invalid taxable value.");
}
export function validateGstInclusive(value) {
  if (
    !value ||
    !Number.isSafeInteger(value.rateBps) ||
    value.rateBps < 1 ||
    value.rateBps > 4000 ||
    value.rateBps % 2 !== 0 ||
    typeof value.code !== "string" ||
    !/^(?:\d{4}|\d{6}|\d{8})$/.test(value.code)
  )
    throw new Error("Review this item’s GST-inclusive rate and HSN/SAC code.");
}
export function calculateRestaurantGst(taxableValue, supplier) {
  checkAmount(taxableValue);
  if (
    supplier.cgstRate !== 2.5 ||
    supplier.sgstRate !== 2.5 ||
    supplier.stateCode !== "09" ||
    !supplier.gstin.startsWith(supplier.stateCode) ||
    !/^\d{14}$/.test(supplier.fssaiNumber)
  )
    throw new Error(
      "The restaurant tax registration must be reviewed before checkout.",
    );
  const cgst = Math.floor((taxableValue + 20) / 40);
  const sgst = cgst;
  return {
    supplier: { ...supplier },
    taxableValue,
    cgst,
    sgst,
    total: cgst + sgst,
  };
}
export function calculateOrderGst(items, deliveryFee, discount, supplier) {
  checkAmount(deliveryFee);
  checkAmount(discount);
  const grouped = new Map();
  let subtotal = 0;
  let inclusive = false;
  for (const item of items) {
    checkAmount(item.unitPrice);
    if (
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 20
    )
      throw new Error("Invalid item quantity.");
    const grossValue = item.unitPrice * item.quantity;
    checkAmount(grossValue);
    subtotal += grossValue;
    checkAmount(subtotal);
    if (item.gstInclusive !== undefined) {
      validateGstInclusive(item.gstInclusive);
      inclusive = true;
    }
    const pricing = item.gstInclusive ? "inclusive" : "exclusive";
    const rateBps = item.gstInclusive?.rateBps ?? 500;
    const code = item.gstInclusive?.code ?? "996331";
    const key = `${pricing}:${rateBps}:${code}`;
    const group = grouped.get(key) ?? {
      pricing,
      rateBps,
      code,
      grossValue: 0,
      deliveryFee: 0,
      discount: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      total: 0,
    };
    group.grossValue += grossValue;
    grouped.set(key, group);
  }
  if (discount > subtotal)
    throw new Error("The discount exceeds the item subtotal.");
  checkAmount(subtotal + deliveryFee - discount);
  if (!inclusive)
    return calculateRestaurantGst(subtotal + deliveryFee - discount, supplier);
  calculateRestaurantGst(0, supplier);
  const exclusiveKey = "exclusive:500:996331";
  if (deliveryFee && !grouped.has(exclusiveKey))
    grouped.set(exclusiveKey, {
      pricing: "exclusive",
      rateBps: 500,
      code: "996331",
      grossValue: 0,
      deliveryFee: 0,
      discount: 0,
      taxableValue: 0,
      cgst: 0,
      sgst: 0,
      total: 0,
    });
  const groups = [...grouped].sort(([first], [second]) =>
    first < second ? -1 : first > second ? 1 : 0,
  );
  let allocated = 0;
  const remainders = groups.map(([key, group]) => {
    const numerator = BigInt(discount) * BigInt(group.grossValue);
    const divisor = BigInt(subtotal || 1);
    group.discount = Number(numerator / divisor);
    allocated += group.discount;
    return {
      key,
      group,
      remainder: numerator % divisor,
    };
  });
  remainders.sort((first, second) =>
    first.remainder > second.remainder
      ? -1
      : first.remainder < second.remainder
        ? 1
        : first.key < second.key
          ? -1
          : first.key > second.key
            ? 1
            : 0,
  );
  for (let index = 0; index < discount - allocated; index++)
    remainders[index].group.discount += 1;
  for (const [key, group] of groups) {
    group.deliveryFee = key === exclusiveKey ? deliveryFee : 0;
    const baseGross = group.grossValue - group.discount;
    if (group.pricing === "inclusive") {
      group.cgst = Math.floor(
        (baseGross * group.rateBps + (10_000 + group.rateBps)) /
          (2 * (10_000 + group.rateBps)),
      );
      group.sgst = group.cgst;
      group.total = group.cgst + group.sgst;
      group.taxableValue = baseGross - group.total;
    } else {
      group.taxableValue = baseGross + group.deliveryFee;
      group.cgst = Math.floor(
        (group.taxableValue * group.rateBps + 10_000) / 20_000,
      );
      group.sgst = group.cgst;
      group.total = group.cgst + group.sgst;
    }
  }
  const taxGroups = groups.map(([, group]) => group);
  return {
    supplier: { ...supplier },
    taxableValue: taxGroups.reduce((sum, group) => sum + group.taxableValue, 0),
    cgst: taxGroups.reduce((sum, group) => sum + group.cgst, 0),
    sgst: taxGroups.reduce((sum, group) => sum + group.sgst, 0),
    total: taxGroups.reduce((sum, group) => sum + group.total, 0),
    version: 2,
    includedTotal: taxGroups.reduce(
      (sum, group) => sum + (group.pricing === "inclusive" ? group.total : 0),
      0,
    ),
    groups: taxGroups,
  };
}
export const NEAREST_RUPEE_POLICY = "nearest_rupee";
export function nearestRupeeAdjustment(
  unroundedTotal,
  subtotal,
  deliveryFee,
  tax,
) {
  if (
    ![unroundedTotal, subtotal, deliveryFee].every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    ) ||
    unroundedTotal > Number.MAX_SAFE_INTEGER - 50
  )
    throw new Error("The bill amounts cannot be rounded safely.");
  let payable = Math.floor((unroundedTotal + 50) / 100) * 100;
  const mrpOnly =
    deliveryFee === 0 &&
    tax?.version === 2 &&
    !!tax.groups?.length &&
    tax.groups.every((group) => group.pricing === "inclusive");
  if (mrpOnly && payable > subtotal) payable = Math.floor(subtotal / 100) * 100;
  return payable - unroundedTotal || 0;
}
const MAX_QUANTITY = 20;
export function formatCurrency(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100);
}
function checkMoney(value, label) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 100_000_000)
    throw new Error(
      `${label} must be a non-negative amount of at most ₹10,00,000 in paise.`,
    );
}
export function getOptionPrice(option, sizeId) {
  return (sizeId ? option.sizePrices?.[sizeId] : undefined) ?? option.price;
}
export function validateSelection(product, selection) {
  if (!product || product.id !== selection.productId)
    throw new Error("This menu item no longer exists.");
  if (!product.available || product.archived)
    throw new Error(
      `${product.name} is currently unavailable. Please remove it from your cart.`,
    );
  if (product.gstInclusive !== undefined) {
    validateGstInclusive(product.gstInclusive);
    if (product.crusts.length || product.toppings.length)
      throw new Error(
        "GST-inclusive items cannot have crust or topping add-ons. Use size variants for each MRP.",
      );
  }
  if (
    !Number.isSafeInteger(selection.quantity) ||
    selection.quantity < 1 ||
    selection.quantity > MAX_QUANTITY
  )
    throw new Error(`Choose a quantity between 1 and ${MAX_QUANTITY}.`);
  if (typeof selection.notes !== "string" || selection.notes.length > 300)
    throw new Error("Preparation notes must be 300 characters or fewer.");
  if (
    !Array.isArray(selection.toppingIds) ||
    selection.toppingIds.length > product.toppings.length ||
    new Set(selection.toppingIds).size !== selection.toppingIds.length
  )
    throw new Error("Select each topping only once.");
  for (const [key, options, label] of [
    ["sizeId", product.sizes, "size"],
    ["crustId", product.crusts, "crust"],
  ]) {
    const id = selection[key];
    if (
      options.length ? !id || !options.some((option) => option.id === id) : !!id
    )
      throw new Error(`Choose a valid ${label} for ${product.name}.`);
  }
  if (
    selection.toppingIds.some(
      (id) => !product.toppings.some((option) => option.id === id),
    )
  )
    throw new Error("One or more toppings are no longer available.");
  checkMoney(product.price, "Base price");
  for (const option of [
    ...product.sizes,
    ...product.crusts,
    ...product.toppings,
  ]) {
    checkMoney(option.price, "Option price");
    for (const [sizeId, price] of Object.entries(option.sizePrices ?? {})) {
      if (!product.sizes.some((size) => size.id === sizeId))
        throw new Error(
          "An add-on refers to a size that is no longer available.",
        );
      checkMoney(price, "Size-specific option price");
    }
  }
}
export function getUnitPrice(product, selection) {
  validateSelection(product, selection);
  const sizePrice =
    product.sizes.find((option) => option.id === selection.sizeId)?.price ??
    product.price;
  const crust = product.crusts.find(
    (option) => option.id === selection.crustId,
  );
  const crustPrice = crust ? getOptionPrice(crust, selection.sizeId) : 0;
  const unitPrice =
    sizePrice +
    crustPrice +
    product.toppings
      .filter((option) => selection.toppingIds.includes(option.id))
      .reduce(
        (sum, option) => sum + getOptionPrice(option, selection.sizeId),
        0,
      );
  checkMoney(unitPrice, "Item price");
  return unitPrice;
}
export function isCouponActive(settings) {
  return (
    !!settings.couponCode?.trim() &&
    settings.couponPercent > 0 &&
    settings.couponMaximum > 0
  );
}
export function getDeliveryFee(subtotal, settings, fulfillment = "delivery") {
  checkMoney(subtotal, "Food subtotal");
  checkMoney(settings.deliveryFee, "Delivery fee");
  if (settings.freeDeliveryThreshold != null)
    checkMoney(settings.freeDeliveryThreshold, "Free delivery threshold");
  const free =
    settings.freeDeliveryThreshold != null &&
    subtotal >= settings.freeDeliveryThreshold;
  return fulfillment === "delivery" && !free ? settings.deliveryFee : 0;
}
export function getCartTotals(
  cart,
  products,
  settings,
  coupon = "",
  fulfillment = "delivery",
) {
  const pricedItems = cart.map((item) => {
    const product = products.find(
      (candidate) => candidate.id === item.productId,
    );
    if (!product)
      throw new Error(
        "An item in your cart is no longer on the menu. Please remove it.",
      );
    return {
      unitPrice: getUnitPrice(product, item),
      quantity: item.quantity,
      ...(product.gstInclusive
        ? {
            gstInclusive: { ...product.gstInclusive },
          }
        : {}),
    };
  });
  const subtotal = pricedItems.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  checkMoney(subtotal, "Item subtotal");
  checkMoney(settings.deliveryFee, "Delivery fee");
  if (settings.freeDeliveryThreshold != null)
    checkMoney(settings.freeDeliveryThreshold, "Free delivery threshold");
  checkMoney(settings.couponMaximum, "Maximum discount");
  checkMoney(settings.couponMinimum, "Minimum coupon subtotal");
  if (
    !Number.isFinite(settings.couponPercent) ||
    settings.couponPercent < 0 ||
    settings.couponPercent > 100
  )
    throw new Error("Coupon discount must be between 0% and 100%.");
  let discount = 0;
  if (
    coupon &&
    isCouponActive(settings) &&
    subtotal >= settings.couponMinimum &&
    coupon.trim().toUpperCase() === settings.couponCode.trim().toUpperCase()
  ) {
    discount = Math.min(
      Math.round((subtotal * settings.couponPercent) / 100),
      settings.couponMaximum,
      subtotal,
    );
  }
  const deliveryFee = cart.length
    ? getDeliveryFee(subtotal, settings, fulfillment)
    : 0;
  const taxableValue = subtotal + deliveryFee - discount;
  checkMoney(taxableValue, "Order amount");
  if (!settings.billing && pricedItems.some((item) => item.gstInclusive))
    throw new Error(
      "Complete this branch’s GST billing profile before selling GST-inclusive items.",
    );
  const tax =
    settings.billing && cart.length
      ? calculateOrderGst(pricedItems, deliveryFee, discount, settings.billing)
      : undefined;
  const unroundedTotal =
    taxableValue + (tax?.total ?? 0) - (tax?.includedTotal ?? 0);
  const roundOff = cart.length
    ? nearestRupeeAdjustment(unroundedTotal, subtotal, deliveryFee, tax)
    : undefined;
  const total = unroundedTotal + (roundOff ?? 0);
  if (cart.length && total <= 0)
    throw new Error("The bill total must be at least ₹1 after round off.");
  return {
    subtotal,
    deliveryFee,
    discount,
    ...(tax
      ? {
          tax,
        }
      : {}),
    ...(roundOff !== undefined
      ? {
          roundOff,
          roundOffPolicy: NEAREST_RUPEE_POLICY,
        }
      : {}),
    total,
  };
}
