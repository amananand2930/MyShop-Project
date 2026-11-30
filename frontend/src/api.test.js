import assert from "node:assert/strict";
import test from "node:test";
import { normalizeApiBaseUrl } from "./api.js";

test("API base defaults to the local Vite proxy path", () => {
  assert.equal(normalizeApiBaseUrl(""), "/api");
  assert.equal(normalizeApiBaseUrl(undefined), "/api");
});

test("API base appends /api to a backend origin only once", () => {
  assert.equal(normalizeApiBaseUrl("https://api.example.com"), "https://api.example.com/api");
  assert.equal(normalizeApiBaseUrl("https://api.example.com/api/"), "https://api.example.com/api");
  assert.equal(normalizeApiBaseUrl("https://api.example.com/API"), "https://api.example.com/API");
});
