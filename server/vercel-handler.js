import { createRuntime } from "./runtime.js";
import { appVersion } from "../shared/release.js";

// The explicit rewrite parameter also works when the platform passes its
// destination URL instead of the original URL to a Node function.
export function restoreApiPath(req) {
  const url = new URL(req.url, "http://function.internal");
  const ownQuery = Object.getOwnPropertyDescriptor(req, "query");
  const parsedQuery = ownQuery ? req.query : null;
  const path =
    url.searchParams.get("__fleetPath") ??
    (typeof parsedQuery?.__fleetPath === "string"
      ? parsedQuery.__fleetPath
      : null);
  if (path !== null && !/^[a-zA-Z0-9/_-]*$/.test(path)) return false;
  url.searchParams.delete("__fleetPath");
  if (url.pathname === "/api/index" && path !== null) {
    url.pathname = `/api/${path.replace(/^\/+/, "")}`;
  }
  // Older Vercel rewrites also append their named catch-all capture as `path`.
  // Remove only a single capture matching our explicit routing marker; other
  // query keys/duplicates still reach the API's normal filter validation.
  const legacyPaths = url.searchParams.getAll("path");
  if (path !== null && legacyPaths.length === 1 && legacyPaths[0] === path)
    url.searchParams.delete("path");
  req.url = `${url.pathname}${url.search}`;

  // Vercel's Node helper can have parsed the old URL into an own/lazy query
  // property already. Updating req.url alone does not refresh that property.
  if (parsedQuery && typeof parsedQuery === "object") {
    const query = { ...parsedQuery };
    delete query.__fleetPath;
    if (path !== null && query.path === path) delete query.path;
    if (ownQuery.configurable) {
      Object.defineProperty(req, "query", {
        value: query,
        configurable: true,
        enumerable: ownQuery.enumerable,
        writable: true,
      });
    } else if (ownQuery.writable) req.query = query;
    else {
      // Keep compatibility with read-only getters returning a mutable object.
      const internalKeys = [
        "__fleetPath",
        ...(path !== null && parsedQuery.path === path ? ["path"] : []),
      ];
      for (const key of internalKeys)
        if (
          Object.hasOwn(parsedQuery, key) &&
          !Reflect.deleteProperty(parsedQuery, key)
        )
          return false;
    }
  }
  return true;
}

export function createVercelHandler({
  env = process.env,
  runtimeFactory = createRuntime,
} = {}) {
  let runtime;
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    const origin = req.headers.origin;
    if (["https://localhost", "capacitor://localhost"].includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization",
      );
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      if (req.method === "OPTIONS") {
        res.statusCode = 204;
        return res.end();
      }
    }
    try {
      if (!restoreApiPath(req)) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify({ error: "invalidRequest" }));
      }
      runtime ||= runtimeFactory({ env, serverless: true });
      await runtime.store.initialize();
      await new Promise((resolve, reject) => {
        const done = () => {
          res.removeListener("finish", done);
          res.removeListener("close", done);
          resolve();
        };
        res.once("finish", done);
        res.once("close", done);
        try {
          runtime.app(req, res);
        } catch (error) {
          res.removeListener("finish", done);
          res.removeListener("close", done);
          reject(error);
        }
      });
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          ok: false,
          error:
            error.code === "databaseNotConfigured"
              ? "databaseNotConfigured"
              : "databaseUnavailable",
          version: appVersion,
        }),
      );
    }
  };
}
