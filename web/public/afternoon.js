/* Afternoon Package Loader
 * Browser-native ES module loader. No Node.js runtime is required.
 */
(function (global) {
  "use strict";

  const VERSION = "0.3.0";
  const DEFAULT_REGISTRY = "https://afternoon.devs.surf/api";
  const REQUEST_TIMEOUT = 15000;
  const METADATA_TTL = 30000;
  const CACHE_PREFIX = "__afternoon_package_cache_v1__:";
  const SIGNATURE_KEY_ID = "afternoon-rsa-2026-12";
  const RSA_MODULUS = BigInt("0xb4498957e5fb8e48edef00124501e86199f998267602307f5d58d07f249d1a229407aa1de5dee9e65fc551b7b524a19f0c4bbc2570e4edcdf0113a4056554fdb2d9b567957b549bb9ad0acb36f8d685f316e255c1c90e6ce51d01bdb6d7252604a69bc4e546168ed66f12870d333e818d187d2f8acee0574ef968310b145497362671f1f2a99fb57f84719e3eca7e6264b4895bcd1128f5695adc02ae3ce733983976e27c868468566ac8b6e7209aa7fe3dcb5b7a68cce7d6061d3c6fb246a253840d9ec1fb3b0ae0e38cee973af3f19e7841c4778a448847a327d9685c61f5d883d311c3393b37c88da6cfba9ce15ce98e1889a695df45d12319bf27267e01b");
  const RSA_EXPONENT = 65537n;

  let registry = DEFAULT_REGISTRY;
  const metadataCache = new Map();
  const moduleCache = new Map();
  const scriptCache = new Map();
  let executionSequence = 0;

  const loaderScript = global.document && global.document.currentScript;
  const loaderNonce = loaderScript
    ? (loaderScript.nonce || loaderScript.getAttribute("nonce") || "")
    : "";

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
    const latest = data.latest_version || versions[0];
    const selected = parsed.version && parsed.version !== "latest"
      ? versions.find((item) => item && item.version === parsed.version)
      : latest;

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
      owner: parsed.owner,
      name: parsed.name,
      package: data.package,
      version: selected,
      latestVersion: latest && latest.version,
      entryURL: entry.toString(),
      registry
    };
  }


  // Blocking classic-script runtime.
  // This intentionally uses synchronous XHR so load() does not return before
  // the package's global registrations have executed.
  function requestSync(url, accept, readBytes) {
    if (typeof global.XMLHttpRequest !== "function") {
      fail("Synchronous package loading requires XMLHttpRequest.", "ERR_SYNC_XHR_UNAVAILABLE");
    }

    const request = new global.XMLHttpRequest();

    try {
      request.open("GET", url, false);
      request.withCredentials = false;
      request.setRequestHeader("Accept", accept || "*/*");
      request.setRequestHeader("Cache-Control", "no-cache, no-store");
      request.setRequestHeader("Pragma", "no-cache");

      if (readBytes) {
        request.overrideMimeType("text/plain; charset=x-user-defined");
      }

      request.send(null);
    } catch (error) {
      fail(
        "The blocking request could not complete. The browser may restrict synchronous XHR in this context.",
        "ERR_SYNC_REQUEST",
        undefined
      );
    }

    if (request.status < 200 || request.status >= 300) {
      let message = "Request failed with HTTP " + request.status + ".";
      if (!readBytes) {
        try {
          const data = JSON.parse(request.responseText);
          if (data && typeof data.error === "string") message = data.error;
        } catch {
          // Keep the HTTP status message.
        }
      }
      fail(message, "ERR_SYNC_RESPONSE", request.status);
    }

    if (!readBytes) return request.responseText;

    const raw = request.responseText || "";
    const bytes = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index += 1) {
      bytes[index] = raw.charCodeAt(index) & 0xff;
    }

    return bytes;
  }

  function resolveBlocking(identifier, options) {
    const settings = options && typeof options === "object" ? options : {};
    const parsed = parseIdentifier(identifier, settings.version);
    const key = registry + "/" + parsed.owner + "/" + parsed.name;
    const endpoint = registry + "/v1/packages/" +
      encodeURIComponent(parsed.owner) + "/" + encodeURIComponent(parsed.name);

    let data;
    try {
      data = JSON.parse(requestSync(endpoint, "application/json", false));
    } catch (error) {
      if (error instanceof AfternoonLoaderError) throw error;
      fail("Registry returned invalid JSON.", "ERR_INVALID_RESPONSE");
    }

    if (!data || !data.package || !Array.isArray(data.versions)) {
      fail("Registry returned incomplete package metadata.", "ERR_INVALID_RESPONSE");
    }

    const latest = data.latest_version || data.versions[0];
    const selected = parsed.version && parsed.version !== "latest"
      ? data.versions.find((item) => item && item.version === parsed.version)
      : latest;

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
      owner: parsed.owner,
      name: parsed.name,
      package: data.package,
      version: selected,
      latestVersion: latest && latest.version,
      entryURL: entry.toString(),
      registry
    };
  }

  const SHA256_CONSTANTS = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
    0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
    0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
    0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
    0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function rotateRight(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }

  function sha256(bytes) {
    const bitLength = bytes.length * 8;
    const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLength);
    padded.set(bytes);
    padded[bytes.length] = 0x80;

    const view = new DataView(padded.buffer);
    view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
    view.setUint32(paddedLength - 4, bitLength >>> 0);

    const state = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ]);
    const words = new Uint32Array(64);

    for (let offset = 0; offset < paddedLength; offset += 64) {
      for (let index = 0; index < 16; index += 1) {
        words[index] = view.getUint32(offset + index * 4);
      }

      for (let index = 16; index < 64; index += 1) {
        const x = words[index - 15];
        const y = words[index - 2];
        const sigma0 = rotateRight(x, 7) ^ rotateRight(x, 18) ^ (x >>> 3);
        const sigma1 = rotateRight(y, 17) ^ rotateRight(y, 19) ^ (y >>> 10);
        words[index] = (words[index - 16] + sigma0 + words[index - 7] + sigma1) >>> 0;
      }

      let a = state[0];
      let b = state[1];
      let c = state[2];
      let d = state[3];
      let e = state[4];
      let f = state[5];
      let g = state[6];
      let h = state[7];

      for (let index = 0; index < 64; index += 1) {
        const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
        const choose = (e & f) ^ (~e & g);
        const temp1 = (h + sum1 + choose + SHA256_CONSTANTS[index] + words[index]) >>> 0;
        const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
        const majority = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (sum0 + majority) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      state[0] = (state[0] + a) >>> 0;
      state[1] = (state[1] + b) >>> 0;
      state[2] = (state[2] + c) >>> 0;
      state[3] = (state[3] + d) >>> 0;
      state[4] = (state[4] + e) >>> 0;
      state[5] = (state[5] + f) >>> 0;
      state[6] = (state[6] + g) >>> 0;
      state[7] = (state[7] + h) >>> 0;
    }

    const digest = new Uint8Array(32);
    const digestView = new DataView(digest.buffer);
    for (let index = 0; index < state.length; index += 1) {
      digestView.setUint32(index * 4, state[index]);
    }
    return digest;
  }

  function bytesToBase64(bytes) {
    let binary = "";
    for (let index = 0; index < bytes.length; index += 1) {
      binary += String.fromCharCode(bytes[index]);
    }
    return global.btoa(binary);
  }

  function verifyBlockingIntegrity(bytes, integrity) {
    if (!integrity) return;

    const match = String(integrity).match(/^sha(256|384|512)-([A-Za-z0-9+/]+={0,2})$/);
    if (!match) {
      fail("The package contains an invalid Subresource Integrity value.", "ERR_INVALID_INTEGRITY");
    }

    if (match[1] !== "256") {
      fail(
        "Blocking load currently supports SHA-256 integrity. Use loadModule() for SHA-384 or SHA-512 packages.",
        "ERR_BLOCKING_INTEGRITY_UNSUPPORTED"
      );
    }

    const actual = bytesToBase64(sha256(bytes));
    if (actual !== match[2]) {
      fail("Package integrity verification failed.", "ERR_INTEGRITY_MISMATCH");
    }
  }

  function executeClassicScript(source, identifier) {
    const document = global.document;
    if (!document || typeof document.createElement !== "function") {
      fail("Blocking package execution requires a browser document.", "ERR_DOCUMENT_UNAVAILABLE");
    }

    const marker = "__afternoon_execution_" + (++executionSequence);
    const state = { executed: false, error: null };
    global[marker] = state;

    const script = document.createElement("script");
    if (loaderNonce) script.nonce = loaderNonce;

    script.textContent =
      "try {\n" +
      source +
      "\n;globalThis[" + JSON.stringify(marker) + "].executed = true;\n" +
      "} catch (error) {\n" +
      "  globalThis[" + JSON.stringify(marker) + "].error = error && error.message ? error.message : String(error);\n" +
      "}";

    const parent = document.head || document.documentElement;
    if (!parent) {
      delete global[marker];
      fail("The document has no script insertion point.", "ERR_DOCUMENT_UNAVAILABLE");
    }

    try {
      parent.appendChild(script);
    } catch (error) {
      delete global[marker];
      fail(
        "The package script could not execute. Check the page CSP and Trusted Types policy.",
        "ERR_SCRIPT_EXECUTION"
      );
    } finally {
      if (script.parentNode) script.parentNode.removeChild(script);
    }

    const result = global[marker];
    delete global[marker];

    if (!result || !result.executed) {
      fail(
        result && result.error
          ? "Package execution failed: " + result.error
          : "Package execution was blocked or the entry is not a valid classic script.",
        "ERR_SCRIPT_EXECUTION"
      );
    }

    return {
      identifier,
      executed: true,
      format: "classic"
    };
  }

  function base64UrlToBytes(value) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
      fail("The package signature is malformed.", "ERR_INVALID_SIGNATURE");
    }
    let normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    while (normalized.length % 4) normalized += "=";
    let binary;
    try {
      binary = global.atob(normalized);
    } catch {
      fail("The package signature is malformed.", "ERR_INVALID_SIGNATURE");
    }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }

  function bytesToBigInt(bytes) {
    let value = 0n;
    for (const byte of bytes) value = (value << 8n) | BigInt(byte);
    return value;
  }

  function bigIntToBytes(value, length) {
    const bytes = new Uint8Array(length);
    for (let index = length - 1; index >= 0; index -= 1) {
      bytes[index] = Number(value & 0xffn);
      value >>= 8n;
    }
    if (value !== 0n) fail("The package signature is out of range.", "ERR_INVALID_SIGNATURE");
    return bytes;
  }

  function modularPower(base, exponent, modulus) {
    let result = 1n;
    let factor = base % modulus;
    let power = exponent;
    while (power > 0n) {
      if (power & 1n) result = (result * factor) % modulus;
      factor = (factor * factor) % modulus;
      power >>= 1n;
    }
    return result;
  }

  function bytesEqual(left, right) {
    if (left.length !== right.length) return false;
    let difference = 0;
    for (let index = 0; index < left.length; index += 1) {
      difference |= left[index] ^ right[index];
    }
    return difference === 0;
  }

  function verifyRsaSha256(payload, signature) {
    const encodedSignature = base64UrlToBytes(signature);
    const keyLength = 256;
    if (encodedSignature.length !== keyLength) return false;

    const signatureInteger = bytesToBigInt(encodedSignature);
    if (signatureInteger >= RSA_MODULUS) return false;
    const encodedMessage = bigIntToBytes(
      modularPower(signatureInteger, RSA_EXPONENT, RSA_MODULUS),
      keyLength
    );

    const digest = sha256(new global.TextEncoder().encode(payload));
    const digestInfoPrefix = new Uint8Array([
      0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48,
      0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20
    ]);
    const digestInfo = new Uint8Array(digestInfoPrefix.length + digest.length);
    digestInfo.set(digestInfoPrefix);
    digestInfo.set(digest, digestInfoPrefix.length);

    const separator = keyLength - digestInfo.length - 1;
    if (encodedMessage[0] !== 0x00 || encodedMessage[1] !== 0x01 || separator < 10) {
      return false;
    }
    for (let index = 2; index < separator; index += 1) {
      if (encodedMessage[index] !== 0xff) return false;
    }
    if (encodedMessage[separator] !== 0x00) return false;
    return bytesEqual(encodedMessage.slice(separator + 1), digestInfo);
  }

  function signaturePayload(owner, name, metadata) {
    return JSON.stringify([
      "afternoon-package-v1",
      owner,
      name,
      metadata.version,
      metadata.entry_url,
      metadata.integrity,
      metadata.license || "",
      metadata.source_commit || ""
    ]);
  }

  function verifyPackageSignature(owner, name, metadata) {
    if (!metadata || metadata.signature_key_id !== SIGNATURE_KEY_ID) {
      fail("This package does not have a trusted Afternoon signature.", "ERR_SIGNATURE_MISSING");
    }
    if (typeof metadata.signature !== "string" || !metadata.signature.startsWith("RS256.")) {
      fail("The Afternoon package signature is missing or unsupported.", "ERR_INVALID_SIGNATURE");
    }
    const valid = verifyRsaSha256(
      signaturePayload(owner, name, metadata),
      metadata.signature.slice("RS256.".length)
    );
    if (!valid) fail("Afternoon package signature verification failed.", "ERR_SIGNATURE_INVALID");
  }

  function persistentCachePrefix() {
    return CACHE_PREFIX + encodeURIComponent(registry) + ":";
  }

  function versionCacheKey(owner, name, version) {
    return persistentCachePrefix() + "v:" +
      encodeURIComponent(owner) + ":" + encodeURIComponent(name) + ":" +
      encodeURIComponent(version);
  }

  function latestCacheKey(owner, name) {
    return persistentCachePrefix() + "latest:" +
      encodeURIComponent(owner) + ":" + encodeURIComponent(name);
  }

  function getLocalStorage() {
    try {
      return global.localStorage || null;
    } catch {
      return null;
    }
  }

  function cacheRecordMatches(record, owner, name, version) {
    return Boolean(record &&
      record.registry === registry &&
      record.owner === owner &&
      record.name === name &&
      (version === null || record.version === version) &&
      typeof record.source === "string" &&
      typeof record.entry_url === "string");
  }

  function readCachedPackage(parsed, selectedVersion) {
    const storage = getLocalStorage();
    if (!storage) return null;
    const exactVersion = selectedVersion ||
      (parsed.version && parsed.version !== "latest" ? parsed.version : null);
    let key;
    if (exactVersion) {
      key = versionCacheKey(parsed.owner, parsed.name, exactVersion);
    } else {
      try {
        key = storage.getItem(latestCacheKey(parsed.owner, parsed.name));
      } catch {
        return null;
      }
    }
    if (!key) return null;
    try {
      const raw = storage.getItem(key);
      if (!raw) return null;
      const record = JSON.parse(raw);
      return cacheRecordMatches(record, parsed.owner, parsed.name, exactVersion)
        ? record
        : null;
    } catch {
      return null;
    }
  }

  function evictOldestCacheRecord(storage, exceptKey) {
    const prefix = persistentCachePrefix() + "v:";
    let oldestKey = null;
    let oldestTime = Infinity;
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key || key === exceptKey || !key.startsWith(prefix)) continue;
      try {
        const record = JSON.parse(storage.getItem(key) || "null");
        const cachedAt = Number(record && record.cachedAt) || 0;
        if (cachedAt < oldestTime) {
          oldestTime = cachedAt;
          oldestKey = key;
        }
      } catch {
        oldestKey = key;
        break;
      }
    }
    if (!oldestKey) return false;
    storage.removeItem(oldestKey);
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (!key || !key.startsWith(persistentCachePrefix() + "latest:")) continue;
      if (storage.getItem(key) === oldestKey) storage.removeItem(key);
    }
    return true;
  }

  function writeCachedPackage(record, isLatest) {
    const storage = getLocalStorage();
    if (!storage) return false;
    const key = versionCacheKey(record.owner, record.name, record.version);
    const latestKey = latestCacheKey(record.owner, record.name);
    const serialized = JSON.stringify(record);
    try {
      storage.setItem(key, serialized);
      if (isLatest) storage.setItem(latestKey, key);
      return true;
    } catch {
      while (evictOldestCacheRecord(storage, key)) {
        try {
          storage.setItem(key, serialized);
          if (isLatest) storage.setItem(latestKey, key);
          return true;
        } catch {
          // Evict older package copies until the storage quota is available.
        }
      }
      return false;
    }
  }

  function clearPersistentCache() {
    const storage = getLocalStorage();
    if (!storage) return;
    const prefix = persistentCachePrefix();
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (key && key.startsWith(prefix)) storage.removeItem(key);
    }
  }

  function decodeCachedBytes(record) {
    let binary;
    try {
      binary = global.atob(record.source);
    } catch {
      fail("The cached package data is malformed.", "ERR_CACHE_CORRUPT");
    }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }

  function isNetworkFailure(error) {
    if (!error) return false;
    return error.code === "ERR_SYNC_REQUEST" ||
      error.code === "ERR_TIMEOUT" ||
      (error.code === "ERR_SYNC_RESPONSE" &&
        (error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500));
  }

  function executePackageBytes(bytes, metadata, owner, name, identifier) {
    verifyBlockingIntegrity(bytes, metadata.integrity);
    verifyPackageSignature(owner, name, metadata);

    let source;
    try {
      source = new global.TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      fail("The package entry is not valid UTF-8 JavaScript.", "ERR_INVALID_SOURCE_ENCODING");
    }
    return executeClassicScript(source, identifier);
  }

  function executeCachedPackage(record, parsed, startedAt, networkError) {
    if (!cacheRecordMatches(record, parsed.owner, parsed.name, parsed.version && parsed.version !== "latest" ? parsed.version : null)) {
      fail("No matching cached package version is available.", "ERR_CACHE_MISS");
    }
    const metadata = {
      version: record.version,
      entry_url: record.entry_url,
      integrity: record.integrity,
      signature: record.signature,
      signature_key_id: record.signature_key_id,
      license: record.license,
      source_commit: record.source_commit
    };
    const bytes = decodeCachedBytes(record);
    const runtime = executePackageBytes(bytes, metadata, parsed.owner, parsed.name, parsed.owner + "/" + parsed.name);
    const finishedAt = global.performance && typeof global.performance.now === "function"
      ? global.performance.now()
      : Date.now();
    return Object.freeze({
      ...runtime,
      version: record.version,
      entryURL: record.entry_url,
      source: "cache",
      networkError: networkError && networkError.code,
      duration: Math.max(0, finishedAt - startedAt)
    });
  }

  function load(identifier, options) {
    const settings = options && typeof options === "object" ? options : {};
    const parsed = parseIdentifier(identifier, settings.version);
    const startedAt = global.performance && typeof global.performance.now === "function"
      ? global.performance.now()
      : Date.now();

    let resolved;
    try {
      resolved = resolveBlocking(identifier, { ...settings, refresh: true });
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
      const cached = readCachedPackage(parsed, null);
      if (!cached) throw error;
      return executeCachedPackage(cached, parsed, startedAt, error);
    }

    const metadata = {
      version: resolved.version.version,
      entry_url: resolved.entryURL,
      integrity: resolved.version.integrity,
      signature: resolved.version.signature,
      signature_key_id: resolved.version.signature_key_id,
      license: resolved.version.license,
      source_commit: resolved.version.source_commit
    };
    const cached = readCachedPackage(parsed, resolved.version.version);

    let bytes;
    try {
      bytes = requestSync(
        resolved.entryURL,
        "text/javascript, application/javascript, */*;q=0.8",
        true
      );
    } catch (error) {
      if (!isNetworkFailure(error) && !(error.code === "ERR_SYNC_RESPONSE" && error.status >= 400)) {
        throw error;
      }
      if (!cached) throw error;
      return executeCachedPackage(cached, parsed, startedAt, error);
    }

    const runtime = executePackageBytes(
      bytes,
      metadata,
      resolved.owner,
      resolved.name,
      resolved.identifier
    );

    const record = {
      schema: 1,
      registry,
      owner: resolved.owner,
      name: resolved.name,
      version: resolved.version.version,
      entry_url: resolved.entryURL,
      integrity: metadata.integrity,
      signature: metadata.signature,
      signature_key_id: metadata.signature_key_id,
      license: metadata.license || "",
      source_commit: metadata.source_commit || "",
      source: bytesToBase64(bytes),
      cachedAt: Date.now()
    };
    writeCachedPackage(record, resolved.latestVersion === resolved.version.version);

    const finishedAt = global.performance && typeof global.performance.now === "function"
      ? global.performance.now()
      : Date.now();

    return Object.freeze({
      ...runtime,
      version: resolved.version.version,
      entryURL: resolved.entryURL,
      source: "network",
      duration: Math.max(0, finishedAt - startedAt)
    });
  }

  function toBase64(bytes) {
    let binary = "";
    for (let index = 0; index < bytes.length; index += 1) {
      binary += String.fromCharCode(bytes[index]);
    }
    return global.btoa(binary);
  }

  async function importWithIntegrity(entryURL, integrity, metadata, owner, name) {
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
    verifyPackageSignature(owner, name, metadata);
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
    if (typeof integrity !== "string" || !integrity) {
      fail("The published package has no verifiable integrity value.", "ERR_INVALID_INTEGRITY");
    }
    return importWithIntegrity(
      resolved.entryURL,
      integrity,
      resolved.version,
      resolved.owner,
      resolved.name
    );
  }

  async function loadModule(identifier, options) {
    const settings = options && typeof options === "object" ? options : {};
    const resolved = await resolve(identifier, settings);
    return importPackage(resolved);
  }

  function configure(options) {
    if (!options || typeof options !== "object") {
      fail("configure() expects an options object.", "ERR_INVALID_OPTIONS");
    }

    if (options.registry !== undefined) {
      registry = normalizeRegistry(options.registry);
      metadataCache.clear();
      moduleCache.clear();
      scriptCache.clear();
    }

    return api;
  }

  function clearCache() {
    metadataCache.clear();
    moduleCache.clear();
    scriptCache.clear();
    clearPersistentCache();
  }

  const api = Object.freeze({
    version: VERSION,
    load,
    loadModule,
    resolve,
    configure,
    clearCache
  });

  global.afternoon = api;
})(typeof window !== "undefined" ? window : globalThis);
