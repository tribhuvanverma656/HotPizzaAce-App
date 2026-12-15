import test from "node:test";
import assert from "node:assert/strict";
import { opensMenu, offersPartnerLogin } from "../src/customer-navigation.mjs";

const customer = { id: "test" };

test("login goes to menu and a restored session skips the entry screen", () => {
  assert.equal(opensMenu("entry", customer, true), true);
  assert.equal(opensMenu("entry", customer, false), true);
  assert.equal(opensMenu("login", customer, true), true);
  assert.equal(opensMenu("login", customer, false), false);
  assert.equal(opensMenu("entry", null, false), false);
});

test("sign-in keeps checkout and order history in place", () => {
  for (const screen of ["checkout", "orders", "track"]) {
    assert.equal(opensMenu(screen, customer, true), false);
    assert.equal(offersPartnerLogin(screen, null), false);
  }
});

test("partner login only appears at signed-out login screens", () => {
  for (const screen of ["entry", "login"]) {
    assert.equal(offersPartnerLogin(screen, customer), false);
    assert.equal(offersPartnerLogin(screen, null), true);
  }
});
