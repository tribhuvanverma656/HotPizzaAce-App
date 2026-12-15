import test from "node:test";
import assert from "node:assert/strict";
import { addressFromLocation as parse } from "../src/location-address.mjs";
test("Indian address is editable and contains no coordinates or identity", () => {
  assert.deepEqual(
    parse({
      streetNumber: "10",
      street: "Main Road",
      name: "10 Main Road",
      district: "Barra",
      city: "Kanpur",
      postalCode: "208 027",
      latitude: 26,
    }),
    {
      address: "10 Main Road",
      locality: "Barra, Kanpur",
      postalCode: "208027",
      landmark: "",
    },
  );
});
test("partial results never invent a PIN or house", () => {
  assert.deepEqual(
    parse({ city: "Kanpur", district: "kanpur", postalCode: "208" }),
    { address: "", locality: "kanpur", postalCode: "", landmark: "" },
  );
  assert.equal(parse({}), null);
  assert.equal(parse({ isoCountryCode: "US", city: "Austin" }), null);
});
