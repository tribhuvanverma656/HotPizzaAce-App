import test from "node:test";
import assert from "node:assert/strict";
import { checkoutPolicy, permitsMethod, stagingUrl, stagingStore } from "../src/release-policy.mjs";

const prod = {
  base: "https://xkvydujnsdqcsmooylwq.supabase.co",
  project: "xkvydujnsdqcsmooylwq",
  target: "production", store: "https://hotpizzaace.com",
};
test("preparation blocks all payments including cash", () => {
  for (const flags of [{}, { online: "false", cash: "false" }]) {
    const rules = checkoutPolicy({ ...prod, ...flags });
    assert.equal(rules.production, true);
    for (const method of ["upi", "card", "cash"]) assert.equal(permitsMethod(method, rules), false);
  }
});
test("unrelated projects and mixed targets cannot enable checkout", () => {
  for (const overrides of [
    { base: stagingUrl }, { store: stagingStore }, { target: "staging" },
    { project: "a".repeat(20), base: "https://" + "a".repeat(20) + ".supabase.co" },
    { project: "cuehifcfukilhtfjhyoy", base: stagingUrl, store: stagingStore },
  ]) {
    const rules = checkoutPolicy({ ...prod, ...overrides, online: "true", cash: "true" });
    assert.equal(rules.catalogMode, null);
    assert.equal(rules.paymentMode, null);
    assert.equal(rules.cash, false);
  }
});
test("staging stays on test payments and online permission never grants COD", () => {
  assert.equal(checkoutPolicy({base: stagingUrl, store: stagingStore, online: "true"}).paymentMode, "razorpay_test");
  assert.equal(checkoutPolicy({...prod, online: "true", cash: "false"}).cash, false);
});
test("owner build follows branch COD setting and fails closed when missing", () => {
  const rules = checkoutPolicy({...prod, online:"true", cash:"branch"});
  assert.equal(rules.paymentMode, "razorpay_live");
  for (const methods of [undefined, null, "cash", [], ["upi","card"]])
    assert.equal(permitsMethod("cash", rules, methods), false);
  assert.equal(permitsMethod("cash", rules, ["upi","cash"]), true);
  assert.equal(permitsMethod("card", rules), true);
  assert.equal(permitsMethod("cash", checkoutPolicy({...prod, online:"false", cash:"branch"}), ["cash"]), false);
});
