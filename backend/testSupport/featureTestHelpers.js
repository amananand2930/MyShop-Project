const path = require("node:path");
const { createRequire } = require("node:module");

const backendRoot = path.resolve(__dirname, "..");
const resolveBackend = (relativePath, ownerPath) => {
  if (!relativePath.startsWith(".") && !relativePath.includes("/")) return createRequire(path.join(backendRoot, "package.json")).resolve(relativePath);
  const base = relativePath.startsWith(".") ? path.resolve(backendRoot, path.dirname(ownerPath)) : backendRoot;
  return require.resolve(path.resolve(base, relativePath));
};

const withModuleMocks = async (modulePath, mocks, callback) => {
  const saved = new Map();
  for (const [relativePath, exports] of Object.entries(mocks)) {
    const id = resolveBackend(relativePath, modulePath);
    saved.set(id, require.cache[id]);
    require.cache[id] = { id, filename: id, loaded: true, exports };
  }
  const id = resolveBackend(modulePath, "");
  saved.set(id, require.cache[id]);
  delete require.cache[id];
  try {
    return await callback(require(id));
  } finally {
    for (const [cachedId, prior] of saved) {
      delete require.cache[cachedId];
      if (prior) require.cache[cachedId] = prior;
    }
  }
};

const response = () => ({
  statusCode: 200,
  body: undefined,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

module.exports = { resolveBackend, withModuleMocks, response };
