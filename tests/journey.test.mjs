import test from "node:test";
import assert from "node:assert/strict";
import {
  identity,
  reorderLines,
  pickupSlots,
  rewardQuote,
  scheduleNote,
} from "../src/journey.mjs";
test("owner rule updates invalidate old quotes and require coins", () => {
  const rule = { revision: 3, cost: 100, amount: 50, earn: 10, balance: 100 };
  assert.equal(rewardQuote({}, rule, "ACERWD3").couponMaximum, 5000);
  assert.throws(() => rewardQuote({}, rule, "ACERWD2"));
  assert.throws(() => rewardQuote({}, { ...rule, balance: 99 }, "ACERWD3"));
  assert.equal(
    rewardQuote({}, { ...rule, amount: 25, revision: 4 }, "ACERWD4")
      .couponMaximum,
    2500,
  );
  assert.throws(() => rewardQuote({}, null, "ACERWD4"));
});
test("pickup times use IST and reject expired choices", () => {
  const now = Date.parse("2026-12-12T17:55:00Z");
  const [t] = pickupSlots(now);
  assert.equal(
    scheduleNote(t, "", now),
    "Pickup IST 2026-12-13 11:00–11:15 requested.",
  );
  assert.throws(() => scheduleNote(t, "", t.time));
});
test("OTP normalizes India mobile and email", () => {
  assert.equal(identity("phone", "+91 90000 00000").phone, "+919000000000");
  assert.equal(identity("email", " A@Example.com ").email, "a@example.com");
  assert.throws(() => identity("phone", "0000000000"));
});
test("reorder checks named choices, never guesses a replacement", () => {
  const p = {
    id: "dish",
    sizes: [{ name: "Small", id: "s" }],
    crusts: [],
    toppings: [],
  };
  const item = { productId: "dish", options: ["Small"], quantity: 1 };
  assert.equal(
    reorderLines([item], [p], () => "fresh")[0].selection.id,
    "fresh",
  );
  assert.throws(() =>
    reorderLines([{ ...item, options: ["Large"] }], [p], () => "fresh"),
  );
});

test("combined login accepts Indian phones and email including numeric usernames", () => {
  assert.deepEqual(identity("auto", "+91 90000-00000"), {phone:"+919000000000"});
  assert.deepEqual(identity("auto", " 123@Example.com "), {email:"123@example.com"});
  for(const bad of ["", "123", "abc@", "9000000000@"]) assert.throws(()=>identity("auto",bad));
});
