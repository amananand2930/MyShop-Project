export const CART_STORAGE_KEY = "cart";
export const CART_UPDATED_EVENT = "myshop:cart-updated";

export function readCart(storage = window.localStorage) {
  try {
    const cart = JSON.parse(storage.getItem(CART_STORAGE_KEY) || "[]");
    return Array.isArray(cart) ? cart : [];
  } catch {
    return [];
  }
}

export function saveCart(cart, storage = window.localStorage, notify = () => {
  window.dispatchEvent(new Event(CART_UPDATED_EVENT));
}) {
  storage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  notify();
}

export function isConfirmedOrder(paymentMethod, order) {
  if (!order?._id) return false;
  if (paymentMethod === "COD") {
    return order.paymentMethod === "COD" && ["PENDING", "PAID"].includes(order.paymentStatus);
  }
  if (paymentMethod === "RAZORPAY" || paymentMethod === "UPI_QR") {
    return order.paymentMethod === "RAZORPAY" && order.paymentStatus === "PAID";
  }
  return false;
}

export function clearCartAfterConfirmedOrder({ paymentMethod, order, storage = window.localStorage, updateCart = () => {}, notify = () => {
  window.dispatchEvent(new Event(CART_UPDATED_EVENT));
} }) {
  if (!isConfirmedOrder(paymentMethod, order)) return false;
  storage.removeItem(CART_STORAGE_KEY);
  updateCart([]);
  notify();
  return true;
}
