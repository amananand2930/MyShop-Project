import assert from "node:assert/strict";
import test from "node:test";
import {
  CUSTOMER_TOKEN_KEY,
  CUSTOMER_USER_KEY,
  clearCustomerSession,
  hasCustomerSession,
  isValidCustomerSessionResponse,
  saveCustomerSession,
} from "./customerSession.js";

function makeStorage() {
  const values = new Map([
    ["token", "admin-token"],
    ["adminUser", "{\"role\":\"admin\"}"],
    ["cart", "[{\"_id\":\"saved-product\",\"quantity\":1}]"],
  ]);
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("customer login stores the existing customer session and notifies the navbar", () => {
  const storage = makeStorage(); let notified = 0;
  saveCustomerSession({ role: "user", name: "Customer" }, "customer-token", storage, () => { notified += 1; });
  assert.equal(hasCustomerSession(storage), true);
  assert.equal(storage.getItem(CUSTOMER_TOKEN_KEY), "customer-token");
  assert.deepEqual(JSON.parse(storage.getItem(CUSTOMER_USER_KEY)), { role: "user", name: "Customer" });
  assert.equal(notified, 1);
  assert.equal(storage.getItem("token"), "admin-token");
});

test("customer logout clears only customer session and notifies the navbar", () => {
  const storage = makeStorage(); let notified = 0;
  saveCustomerSession({ role: "user" }, "customer-token", storage, () => {});
  clearCustomerSession(storage, () => { notified += 1; });
  assert.equal(hasCustomerSession(storage), false);
  assert.equal(storage.getItem(CUSTOMER_USER_KEY), null);
  assert.equal(storage.getItem("token"), "admin-token");
  assert.equal(storage.getItem("adminUser"), "{\"role\":\"admin\"}");
  assert.equal(storage.getItem("cart"), "[{\"_id\":\"saved-product\",\"quantity\":1}]");
  assert.equal(notified, 1);
});

test("only a validated customer role counts as a valid customer session", () => {
  assert.equal(isValidCustomerSessionResponse({ user: { role: "user" } }), true);
  assert.equal(isValidCustomerSessionResponse({ user: { role: "admin" } }), false);
  assert.equal(isValidCustomerSessionResponse({}), false);
});
