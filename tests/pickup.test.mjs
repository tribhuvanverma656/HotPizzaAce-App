import { test } from "node:test";
import assert from "node:assert/strict";
import { pickupArgs } from "../src/pickup.mjs";
test("only fresh, bounded, accurate pickup positions", () => {
  const coords = { latitude: 26, longitude: 80, accuracy: 15 };
  const make = (patch = {}, timestamp = 100000) =>
    pickupArgs("order", { coords: { ...coords, ...patch }, timestamp }, 100000);
  assert.equal(make().p_lat, 26);
  for (const patch of [
    { latitude: NaN },
    { longitude: 181 },
    { latitude: -91 },
    { accuracy: null },
    { accuracy: 201 },
    { accuracy: -1 },
  ])
    assert.throws(() => make(patch));
  for (const t of [0, 69999, 130001, NaN]) assert.throws(() => make({}, t));
});
