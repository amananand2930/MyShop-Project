import assert from "node:assert/strict";
import test from "node:test";
import { CART_STORAGE_KEY, clearCartAfterConfirmedOrder } from "./cartStorage.js";

function fixture() {
  const values = new Map([[CART_STORAGE_KEY, JSON.stringify([{ _id: "item-1", quantity: 2 }])]]);
  return {
    storage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
    values,
  };
}

test("successful COD order clears saved cart and updates frontend state", () => {
  const { storage, values } = fixture(); let updated; let notifications = 0;
  const cleared = clearCartAfterConfirmedOrder({
    paymentMethod: "COD",
    order: { _id: "order-cod", paymentMethod: "COD", paymentStatus: "PENDING" },
    storage,
    updateCart: (cart) => { updated = cart; },
    notify: () => { notifications += 1; },
  });
  assert.equal(cleared, true); assert.equal(values.has(CART_STORAGE_KEY), false);
  assert.deepEqual(updated, []); assert.equal(notifications, 1);
});

test("successfully verified Razorpay order clears saved cart", () => {
  const { storage, values } = fixture(); let updated;
  const cleared = clearCartAfterConfirmedOrder({
    paymentMethod: "RAZORPAY",
    order: { _id: "order-online", paymentMethod: "RAZORPAY", paymentStatus: "PAID" },
    storage,
    updateCart: (cart) => { updated = cart; },
    notify: () => {},
  });
  assert.equal(cleared, true); assert.equal(values.has(CART_STORAGE_KEY), false); assert.deepEqual(updated, []);
});

test("failed or unverified payment leaves saved cart and frontend state unchanged", () => {
  const { storage, values } = fixture(); let updated = null; let notifications = 0;
  const cleared = clearCartAfterConfirmedOrder({
    paymentMethod: "RAZORPAY",
    order: { _id: "order-failed", paymentMethod: "RAZORPAY", paymentStatus: "FAILED" },
    storage,
    updateCart: (cart) => { updated = cart; },
    notify: () => { notifications += 1; },
  });
  assert.equal(cleared, false); assert.ok(values.has(CART_STORAGE_KEY)); assert.equal(updated, null); assert.equal(notifications, 0);
});

test("failed order creation without a backend order leaves cart intact", () => {
  const { storage, values } = fixture(); let updated = null;
  const cleared = clearCartAfterConfirmedOrder({
    paymentMethod: "COD", order: null, storage, updateCart: (cart) => { updated = cart; }, notify: () => {},
  });
  assert.equal(cleared, false); assert.ok(values.has(CART_STORAGE_KEY)); assert.equal(updated, null);
});
