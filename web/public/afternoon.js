/* Afternoon Package Loader
 * Browser-native ES module loader. No Node.js runtime is required.
 */
(function (global) {
  "use strict";

  const VERSION = "0.1.0";
  const DEFAULT_REGISTRY = "https://afternoon.devs.surf/api";
  const REQUEST_TIMEOUT = 15000;
  const METADATA_TTL = 30000;

  let registry = DEFAULT_REGISTRY;
  const metadataCache = new Map();
  const moduleCache = new Map();

  class AfternoonLoaderError extends Error {
    constructor(message, code, status) {
      super(message);
      this.name = "AfternoonLoaderError";
      this.code = code || "ERR_AFTERNOON";
      if (status !== undefined) this.status = status;
    }
  }

  function fail(message, code, status) {
    throw new AfternoonLoaderError(message, code, status);
  }

  function normalizeRegistry(value) {
    if (typeof value !== "string" || !value.trim()) {
      fail("Registry URL must be a non-empty HTTPS URL.", "ERR_INVALID_REGISTRY");
    }

    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      fail("Registry URL is invalid.", "ERR_INVALID_REGISTRY");
    }

    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash
    ) {
      fail("Registry URL must use HTTPS and cannot contain credentials, a query, or a fragment.", "ERR_INVALID_REGISTRY");
    }

    return parsed.toString().replace(/\/+$/, "");
  }

  function parseIdentifier(identifier, requestedVersion) {
    if (typeof identifier !== "string") {
      fail("Package identifier must be a string in publisher/package format.", "ERR_INVALID_IDENTIFIER");
    }

    const value = identifier.trim();
    const match = value.match(/^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}[A-Za-z0-9])?)\/([a-z0-9][a-z0-9._-]{0,99})(?:@([^/]+))?$/);

    if (!match) {
      fail("Invalid package identifier. Use publisher/package or publisher/package@version.", "ERR_INVALID_IDENTIFIER");
    }

    const embeddedVersion = match[3] || "";
    const version = requestedVersion === undefined || requestedVersion === null
      ? embeddedVersion
      : requestedVersion;

    if (typeof version !== "string") {
      fail("Package version must be a string.", "ERR_INVALID_VERSION");
    }

    return {
      owner: match[1],
      name: match[2],
      version: version.trim()
    };
  }

  async function fetchJson(url) {
    const controller = new AbortController();
    const timeout = global.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

    try {
      const response = await global.fetch(url, {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: controller.signal
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const message = data && typeof data.error === "string"
          ? data.error
          : "Registry request failed with HTTP " + response.status + ".";
        fail(message, "ERR_REGISTRY_RESPONSE", response.status);
      }

      if (!data || typeof data !== "object") {
        fail("Registry returned an invalid package response.", "ERR_INVALID_RESPONSE");
      }

      return data;
    } catch (error) {
      if (error instanceof AfternoonLoaderError) throw error;
      if (error && error.name === "AbortError") {
        fail("Registry request timed out.", "ERR_TIMEOUT");
      }
      fail("Could not reach the Afternoon Registry. Check the network and registry CORS access.", "ERR_NETWORK");
    } finally {
      global.clearTimeout(timeout);
    }
  }

  async function resolve(identifier, options) {
    const settings = options && typeof options === "object" ? options : {};
    const parsed = parseIdentifier(identifier, settings.version);
    const key = registry + "/" + parsed.owner + "/" + parsed.name;
    const now = Date.now();
    let metadata = metadataCache.get(key);

    if (settings.refresh === true || !metadata || metadata.expiresAt <= now) {
      const endpoint = registry + "/v1/packages/" +
        encodeURIComponent(parsed.owner) + "/" + encodeURIComponent(parsed.name);
      const result = await fetchJson(endpoint);

      if (!result.package || !Array.isArray(result.versions)) {
        fail("Registry returned incomplete package metadata.", "ERR_INVALID_RESPONSE");
      }

      metadata = {
        data: result,
        expiresAt: now + METADATA_TTL
      };
      metadataCache.set(key, metadata);
    }

    const data = metadata.data;
    const versions = data.versions;
    const selected = parsed.version
      ? versions.find((item) => item && item.version === parsed.version)
      : (data.latest_version || versions[0]);

    if (!selected) {
      fail(
        parsed.version
          ? "Version " + parsed.version + " was not found for " + parsed.owner + "/" + parsed.name + "."
          : "This package has no published versions.",
        "ERR_VERSION_NOT_FOUND",
        404
      );
    }

    if (typeof selected.entry_url !== "string") {
      fail("The selected package version has no entry URL.", "ERR_INVALID_ENTRY");
    }

    let entry;
    try {
      entry = new URL(selected.entry_url);
    } catch {
      fail("The selected package entry URL is invalid.", "ERR_INVALID_ENTRY");
    }

    if (entry.protocol !== "https:" || entry.username || entry.password) {
      fail("Package entry files must use a valid HTTPS URL.", "ERR_INVALID_ENTRY");
    }

    return {
      identifier: parsed.owner + "/" + parsed.name,
      package: data.package,
      version: selected,
      entryURL: entry.toString(),
      registry
    };
  }

  function toBase64(bytes) {
    let binary = "";
    for (let index = 0; index < bytes.length; index += 1) {
      binary += String.fromCharCode(bytes[index]);
    }
    return global.btoa(binary);
  }

  async function importWithIntegrity(entryURL, integrity) {
    const match = integrity.match(/^sha(256|384|512)-([A-Za-z0-9+/]+={0,2})$/);
    if (!match) {
      fail("The package contains an unsupported Subresource Integrity value.", "ERR_INVALID_INTEGRITY");
    }

    if (!global.crypto || !global.crypto.subtle || typeof global.Blob !== "function") {
      fail("This browser cannot verify package integrity.", "ERR_INTEGRITY_UNAVAILABLE");
    }

    let response;
    try {
      response = await global.fetch(entryURL, {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        cache: "no-store"
      });
    } catch {
      fail("Could not download the package entry file for integrity verification.", "ERR_ENTRY_NETWORK");
    }

    if (!response.ok) {
      fail("Package entry request failed with HTTP " + response.status + ".", "ERR_ENTRY_RESPONSE", response.status);
    }

    const source = await response.arrayBuffer();
    const algorithm = "SHA-" + match[1];
    const digest = new Uint8Array(await global.crypto.subtle.digest(algorithm, source));
    const actual = toBase64(digest);

    if (actual !== match[2]) {
      fail("Package integrity verification failed. The downloaded file does not match its published hash.", "ERR_INTEGRITY_MISMATCH");
    }

    const blobURL = global.URL.createObjectURL(
      new global.Blob([source], { type: "text/javascript" })
    );

    try {
      return await import(blobURL);
    } catch (error) {
      fail(
        "The integrity-verified package could not be imported. Integrity-protected packages must be self-contained ES modules.",
        "ERR_MODULE_IMPORT"
      );
    } finally {
      global.URL.revokeObjectURL(blobURL);
    }
  }

  async function importPackage(resolved) {
    const integrity = resolved.version.integrity;

    if (typeof integrity === "string" && integrity) {
      return importWithIntegrity(resolved.entryURL, integrity);
    }

    try {
      return await import(resolved.entryURL);
    } catch (error) {
      const message = error && error.message
        ? " " + error.message
        : "";
      fail("Could not import " + resolved.entryURL + "." + message, "ERR_MODULE_IMPORT");
    }
  }

  async function load(identifier, options) {
    const settings = options && typeof options === "object" ? options : {};
    const resolved = await resolve(identifier, settings);
    const key = resolved.registry + "/" + resolved.identifier + "@" +
      resolved.version.version + "|" + resolved.entryURL + "|" +
      (resolved.version.integrity || "");

    if (settings.reload !== true && moduleCache.has(key)) {
      return moduleCache.get(key);
    }

    const task = importPackage(resolved);
    if (settings.reload !== true) moduleCache.set(key, task);

    try {
      return await task;
    } catch (error) {
      moduleCache.delete(key);
      throw error;
    }
  }

  function configure(options) {
    if (!options || typeof options !== "object") {
      fail("configure() expects an options object.", "ERR_INVALID_OPTIONS");
    }

    if (options.registry !== undefined) {
      registry = normalizeRegistry(options.registry);
      metadataCache.clear();
      moduleCache.clear();
    }

    return api;
  }

  function clearCache() {
    metadataCache.clear();
    moduleCache.clear();
  }

  const api = Object.freeze({
    version: VERSION,
    load,
    resolve,
    configure,
    clearCache
  });

  global.afternoon = api;
})(typeof window !== "undefined" ? window : globalThis);
