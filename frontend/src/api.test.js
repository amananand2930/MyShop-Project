import assert from "node:assert/strict";
import test from "node:test";
import { normalizeApiBaseUrl } from "./api.js";

test("API base defaults to the deployed backend", () => {
  assert.equal(normalizeApiBaseUrl(""), "https://myshop-project-kxm3.onrender.com/api");
  assert.equal(normalizeApiBaseUrl(undefined), "https://myshop-project-kxm3.onrender.com/api");
});

test("API base appends /api to a backend origin only once", () => {
  assert.equal(normalizeApiBaseUrl("https://api.example.com"), "https://api.example.com/api");
  assert.equal(normalizeApiBaseUrl("https://api.example.com/api/"), "https://api.example.com/api");
  assert.equal(normalizeApiBaseUrl("https://api.example.com/API"), "https://api.example.com/API");
});
