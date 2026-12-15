import test from "node:test";
import assert from "node:assert/strict";
import { orderProgress } from "../src/order-progress.mjs";

test("pickup ends at collection; delivery continues through handoff", () => {
  const pickup = orderProgress("pickup", "picked_up");
  assert.equal(pickup.at(-1).state, "current");
  assert.ok(pickup.slice(0, -1).every(s => s.state === "done"));
  const delivery = orderProgress("delivery", "out_for_delivery");
  assert.deepEqual(delivery.slice(-2).map(s => [s.id, s.state]), [
    ["out_for_delivery", "current"], ["delivered", "upcoming"],
  ]);
  assert.equal(orderProgress("delivery", "delivered").at(-1).state, "current");
});

test("stopped and unknown orders do not show a misleading sequence", () => {
  for (const state of ["cancelled", "rejected", "unknown", "picked_up"])
    assert.deepEqual(orderProgress("delivery", state), []);
  assert.deepEqual(orderProgress("dine_in", "ready"), []);
});
