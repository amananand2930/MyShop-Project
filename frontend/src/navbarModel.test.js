import assert from "node:assert/strict";
import test from "node:test";
import { CUSTOMER_TOKEN_KEY, hasCustomerSession } from "./customerSession.js";
import { getNavbarModel } from "./navbarModel.js";

const labels = (items) => items.map((item) => item.label);

test("logged-out navbar shows only customer sign-in links and separate admin login", () => {
  const model = getNavbarModel(false);
  assert.deepEqual(labels(model.mainLinks), ["Home", "Shop", "Bag", "Checkout"]);
  assert.deepEqual(labels(model.accountLinks), ["Sign In", "Sign Up", "Admin"]);
});

test("logged-in navbar shows store, orders, and sign-out without admin or guest links", () => {
  const model = getNavbarModel(true);
  assert.deepEqual(labels(model.mainLinks), ["Home", "Shop", "Bag", "Checkout"]);
  assert.deepEqual(labels(model.accountLinks), ["My Orders", "Sign Out"]);
  assert.equal(model.accountLinks.find((item) => item.kind === "sign-out").to, "/");
});

test("navbar mode is restored from the customer token after a page refresh", () => {
  const values = new Map([[CUSTOMER_TOKEN_KEY, "persisted-customer-token"]]);
  const storage = { getItem: (key) => values.get(key) ?? null };
  assert.deepEqual(labels(getNavbarModel(hasCustomerSession(storage)).accountLinks), ["My Orders", "Sign Out"]);
  values.delete(CUSTOMER_TOKEN_KEY);
  assert.deepEqual(labels(getNavbarModel(hasCustomerSession(storage)).accountLinks), ["Sign In", "Sign Up", "Admin"]);
});
