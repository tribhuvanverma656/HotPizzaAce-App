export function identity(kind, value) {
  const raw = value.trim();
  if (kind === "auto") kind = /^[+0-9 -]+$/.test(raw) ? "phone" : "email";
  if (kind === "email") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw))
      throw Error("Enter a valid email address.");
    return { email: raw.toLowerCase() };
  }
  const phone = raw.replace(/[\s-]/g, "").replace(/^\+91/, "");
  if (!/^[6-9]\d{9}$/.test(phone))
    throw Error("Enter a 10-digit Indian mobile number.");
  return { phone: "+91" + phone };
}
export function reorderLines(items, products, uuid) {
  if (!items?.length || items.length > 50)
    throw Error("Choose items from the current menu.");
  return items.map((i) => {
    const p = products.find((x) => x.id === i.productId && !x.archived);
    const fail = () => {
      throw Error(
        i.name + " or its options have changed. Choose it from the menu again.",
      );
    };
    if (!p || !Array.isArray(i.options)) fail();
    const names = [...i.options];
    const match = (list) => {
      if (!list.length) return undefined;
      const name = names.shift(),
        found = list.filter((x) => x.name === name);
      if (found.length !== 1) fail();
      return found[0].id;
    };
    const sizeId = match(p.sizes),
      crustId = match(p.crusts);
    const toppingIds = names.map((name) => {
      const found = p.toppings.filter((x) => x.name === name);
      if (found.length !== 1) fail();
      return found[0].id;
    });
    return {
      name: i.name,
      unit: i.unitPrice,
      selection: {
        id: uuid(),
        productId: p.id,
        sizeId,
        crustId,
        toppingIds,
        quantity: i.quantity,
        notes: i.notes || "",
      },
    };
  });
}
export function pickupSlots(now = Date.now()) {
  const step = 900000,
    offset = 330 * 60000;
  const first = Math.ceil((now + 30 * 60000) / step) * step;
  const slots = [];
  for (
    let time = first;
    time < first + 86400000 && slots.length < 6;
    time += step
  ) {
    const local = new Date(time + offset);
    if (local.getUTCHours() < 11) continue;
    const fmt = (t) => new Date(t + offset).toISOString().slice(11, 16);
    slots.push({
      time,
      label:
        local.toISOString().slice(0, 10) +
        " · " +
        fmt(time) +
        "–" +
        fmt(time + step) +
        " IST",
    });
  }
  return slots;
}

export function rewardQuote(settings, rule, coupon) {
  if (!coupon.startsWith("ACERWD")) return settings;
  if (!rule || coupon !== "ACERWD" + rule.revision || rule.balance < rule.cost)
    throw Error("Review your reward balance.");
  return {
    ...settings,
    couponCode: coupon,
    couponPercent: 100,
    couponMaximum: rule.amount * 100,
    couponMinimum: (rule.amount + 1) * 100,
  };
}
export function scheduleNote(slot, notes, now = Date.now()) {
  if (!slot) return notes;
  if (slot.time < now + 900000) throw Error("Choose another pickup time.");
  const message =
    "Pickup IST " +
    slot.label.replace(" · ", " ").replace(" IST", "") +
    " requested. " +
    notes;
  if (message.length > 300)
    throw Error("Please shorten your pickup instructions.");
  return message.trim();
}
