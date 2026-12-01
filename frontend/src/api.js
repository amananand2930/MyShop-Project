export function normalizeApiBaseUrl(configuredBaseUrl) {
  const baseUrl = String(configuredBaseUrl || "").trim().replace(/\/+$/, "");
  if (!baseUrl) return "https://myshop-project-kxm3.onrender.com/api";
  return /\/api$/i.test(baseUrl) ? baseUrl : `${baseUrl}/api`;
}

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env?.VITE_API_BASE_URL);

export function apiUrl(path = "") {
  const endpoint = String(path).replace(/^\/+/, "").replace(/^api(?:\/|$)/i, "");
  return endpoint ? `${API_BASE_URL}/${endpoint}` : API_BASE_URL;
}
