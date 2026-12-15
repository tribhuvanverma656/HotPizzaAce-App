import test from "node:test";
import assert from "node:assert/strict";
import {
  barraMenu,
  branchMenu,
  reviewCart,
  servesPin,
  directionsUrl, pickupLocation,
  photoUrl,
  menuMatches,
  firstSelection,
  unitPrice,
} from "../src/ordering.mjs";
const product = {
  id: "pizza",
  categoryId: "pizza",
  available: true,
  price: 8000,
  sizes: [{ id: "m", price: 12000 }],
  crusts: [{ id: "thin", price: 0 }],
  toppings: [{ id: "corn", price: 2000, sizePrices: { m: 2500 } }],
};
const settings = { acceptingOrders: true, deliveryEnabled: true };
test("Barra stays selected even if another branch is first", () => {
  const result = barraMenu({
    branches: [
      { id: "other", settings },
      { id: "barra", settings },
    ],
    categories: [],
    products: [product, { ...product, archived: true }],
  });
  assert.equal(result.branch.id, "barra");
  assert.equal(result.products.length, 1);
  assert.ok(result.open);
  assert.throws(() => barraMenu({ branches: [] }));
});
test("closed Barra cannot accept a cart", () => {
  assert.equal(
    barraMenu({
      branches: [
        { id: "barra", settings: { ...settings, temporarilyClosed: true } },
      ],
      categories: [],
      products: [],
    }).open,
    false,
  );
});
test("cart prices reflect the chosen size and toppings", () => {
  const selection = { ...firstSelection(product), toppingIds: ["corn"] };
  assert.equal(unitPrice(product, selection), 14500);
});
test("directions use an encoded destination without API key", () => {
  const address = "Barra 2 & Block A, Kanpur";
  const url = new URL(directionsUrl(address));
  assert.equal(url.searchParams.has("origin"), false);
  for (const [platform, start, end] of [["android", "origin", "destination"], ["ios", "saddr", "daddr"]]) {
    const route = new URL(directionsUrl(address, platform, "ME 346 & Barra"));
    assert.equal(route.searchParams.get(start), "ME 346 & Barra");
    assert.equal(route.searchParams.get(end), address);
  }
  assert.equal(
    new URL(directionsUrl(address, "ios")).searchParams.get("daddr"),
    address,
  );
  assert.equal(url.searchParams.get("destination"), address);
  assert.equal(url.searchParams.has("key"), false);
});

test("menu shows website photos from both catalog URLs and local paths", () => {
  const origin = "https://menu.example";
  assert.equal(
    photoUrl("https://b.zmtcdn.com/pizza.jpg", origin),
    "https://b.zmtcdn.com/pizza.jpg",
  );
  assert.equal(
    photoUrl("/images/pizza.jpg", origin),
    origin + "/images/pizza.jpg",
  );
  for (const invalid of [
    "//invalid.example/photo",
    "http://invalid.example/photo",
    "file:///photo",
    "",
    null,
  ])
    assert.equal(photoUrl(invalid, origin), null);
});
test("menu category and description search combine, archived items stay hidden", () => {
  const catalog = {
    branches: [{ id: "barra", settings }],
    categories: [
      { id: "pizza", sortOrder: 2 },
      { id: "sides", sortOrder: 1 },
      { id: "gone", archived: true },
    ],
    products: [
      { ...product, name: "Classic", description: "Corn and basil" },
      {
        ...product,
        name: "Unavailable",
        available: false,
        categoryId: "sides",
      },
      { ...product, name: "Old", categoryId: "gone" },
    ],
  };
  const menu = barraMenu(catalog);
  assert.deepEqual(
    menu.categories.map((c) => c.id),
    ["sides", "pizza"],
  );
  assert.deepEqual(
    menuMatches(menu.products, "pizza", "  BASIL ").map((p) => p.name),
    ["Classic"],
  );
  assert.deepEqual(
    menuMatches(menu.products, "sides", "").map((p) => p.name),
    ["Unavailable"],
  );
});

test("branch menu keeps the shared catalog intact and respects local options", () => {
  const local = { ...product, sizes: [{ id: "m", price: 15500 }] };
  const branch = {
    id: "second",
    settings: { ...settings, servicePostalCodes: ["208001"] },
    products: [local, { ...product, id: "sold", available: false }],
  };
  const catalog = {
    branches: [{ id: "barra", settings }, branch],
    categories: [],
    products: [product],
  };
  const menu = branchMenu(catalog, "second");
  assert.equal(menu.products[1].available, false);
  assert.equal(unitPrice(menu.products[0], { ...firstSelection(local), toppingIds: ["corn"] }), 18000);
  assert.equal(barraMenu(catalog).products[0].sizes[0].price, 12000);
  assert.equal(servesPin(branch, "208001"), true);
  assert.equal(servesPin(branch, "208027"), false);
  assert.equal(servesPin(branch, "20800"), false);
  assert.throws(() => branchMenu(catalog, "missing"));
  branch.products = [];
  assert.deepEqual(branchMenu(catalog, "second").products, []);
});

test("checkout flags price and topping changes while preserving separate pizza lines", () => {
  const plain = { ...firstSelection(product), id: "one" };
  const corn = { ...plain, id: "two", toppingIds: ["corn"] };
  const lines = [plain, corn].map(selection => ({
    selection, name: "Pizza", unit: unitPrice(product, selection),
  }));
  const updated = [{ ...product, name: "Pizza", sizes: [{ id: "m", price: 13000 }], toppings: [] }];
  const result = reviewCart(lines, updated);
  assert.equal(result[0].unit, 13000);
  assert.ok(result[0].notice);
  assert.ok(result[1].issue);
  assert.deepEqual(result[1].selection, corn);
  assert.equal(reviewCart(result, updated)[0].notice, "");
  assert.ok(reviewCart(lines, [])[0].issue);
});

test("Barra directions identify the restaurant instead of the nearby landmark", () => {
  assert.equal(pickupLocation("ME 346, near Ram Janki Mandir, Barra, Kanpur"), "Hot Pizza Ace Barra Kanpur");
  assert.equal(pickupLocation("Other branch, Barra, Kanpur"), "Other branch, Barra, Kanpur");
});
