export const CUSTOMER_AUTH_CHANGED_EVENT = "myshop:customer-auth-changed";
export const CUSTOMER_TOKEN_KEY = "customerToken";
export const CUSTOMER_USER_KEY = "customerUser";

const notifyCustomerAuthChanged = () => {
  window.dispatchEvent(new Event(CUSTOMER_AUTH_CHANGED_EVENT));
};

export function hasCustomerSession(storage = window.localStorage) {
  return Boolean(storage.getItem(CUSTOMER_TOKEN_KEY));
}

export function isValidCustomerSessionResponse(data) {
  return data?.user?.role === "user";
}

export function saveCustomerSession(user, token, storage = window.localStorage, notify = notifyCustomerAuthChanged) {
  storage.setItem(CUSTOMER_TOKEN_KEY, token);
  storage.setItem(CUSTOMER_USER_KEY, JSON.stringify(user));
  notify();
}

export function clearCustomerSession(storage = window.localStorage, notify = notifyCustomerAuthChanged) {
  storage.removeItem(CUSTOMER_TOKEN_KEY);
  storage.removeItem(CUSTOMER_USER_KEY);
  notify();
}
