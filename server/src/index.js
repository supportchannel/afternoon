const SESSION_COOKIE = "__Host-afternoon_session";
const OAUTH_COOKIE = "__Host-afternoon_oauth";
const SESSION_TTL = 60 * 60 * 24 * 30;
const OAUTH_TTL = 60 * 10;
const GITHUB_API_VERSION = "2022-11-28";

const knownTags = ["Public", "Reviewed", "Verified"];

function appOrigin(env) {
  try {
    return new URL(env.APP_ORIGIN || "https://afternoon.devs.surf").origin;
  } catch {
    return "https://afternoon.devs.surf";
  }
}

function publicPackageRead(request) {
  if (request.method !== "GET") return false;
  const pathname = new URL(request.url).pathname;
  return /^\/v1\/packages(?:\/|$)/.test(pathname);
}

function corsHeaders(request, env) {
  const headers = {};
  const origin = request.headers.get("Origin");

  // Public package metadata is intentionally readable by browser applications
  // on other origins. These endpoints never use account credentials.
  if (publicPackageRead(request)) {
    headers["Access-Control-Allow-Origin"] = "*";
    return headers;
  }

  if (origin && origin === appOrigin(env)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
    headers.Vary = "Origin";
  }
  return headers;
}

function json(data, status = 200, request = null, env = null, extraHeaders = {}) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...(request && env ? corsHeaders(request, env) : {}),
    ...extraHeaders
  };
  return new Response(JSON.stringify(data, null, 2), { status, headers });
}

function notFound(request, env) {
  return json({ error: "Not found." }, 404, request, env);
}

function redirectToAccount(env, error = null, success = null, cookies = []) {
  const target = new URL("/account", appOrigin(env));
  if (error) target.searchParams.set("error", error);
  if (success) target.searchParams.set("status", success);

  const headers = new Headers({
    Location: target.toString(),
    "Cache-Control": "no-store"
  });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

function cookieValue(request, name) {
  const header = request.headers.get("Cookie") || "";
  const item = header.split(";").map((part) => part.trim()).find((part) => part.startsWith(name + "="));
  return item ? item.slice(name.length + 1) : null;
}

function cookie(name, value, maxAge) {
  return name + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + maxAge;
}

function randomToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function pkceChallenge(verifier) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

async function githubClientSecret(env) {
  const binding = env.GITHUB_CLIENT_SECRET;
  if (binding && typeof binding.get === "function") {
    try {
      return await binding.get();
    } catch {
      return null;
    }
  }
  return typeof binding === "string" ? binding : null;
}

function safeAvatarUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

async function checkDatabase(db) {
  if (!db) return "not-bound";
  try {
    await db.prepare("SELECT tags FROM packages LIMIT 0").all();
    await db.prepare("SELECT id FROM users LIMIT 0").all();
    await db.prepare("SELECT id FROM auth_identities LIMIT 0").all();
    await db.prepare("SELECT id FROM sessions LIMIT 0").all();
    await db.prepare("SELECT state_hash FROM oauth_transactions LIMIT 0").all();
    return "ready";
  } catch {
    return "schema-missing";
  }
}

async function checkPublisherDatabase(db) {
  if (!db) return "not-bound";
  try {
    await db.prepare("SELECT installation_id FROM publisher_installations LIMIT 0").all();
    await db.prepare("SELECT state_hash FROM publisher_installation_states LIMIT 0").all();
    await db.prepare("SELECT repository_id FROM publisher_repositories LIMIT 0").all();
    await db.prepare("SELECT delivery_id FROM publisher_webhook_deliveries LIMIT 0").all();
    await db.prepare("SELECT signature, signature_key_id FROM versions LIMIT 0").all();
    return "ready";
  } catch {
    return "schema-missing";
  }
}

function packageRecord(row) {
  let storedTags = [];
  try {
    const parsed = JSON.parse(row.tags || "[]");
    if (Array.isArray(parsed)) storedTags = parsed;
  } catch {
    storedTags = [];
  }

  const tags = new Set(storedTags.filter((tag) => knownTags.includes(tag)));
  if (row.reviewed_at) tags.add("Reviewed");
  if (row.verified_at) tags.add("Verified");

  const orderedTags = knownTags.filter((tag) => tags.has(tag));
  return {
    ...row,
    tags: orderedTags,
    status_light: orderedTags.length ? "green" : "orange"
  };
}

async function findGithubUser(db, githubUserId) {
  return db.prepare(
    "SELECT u.id, u.display_name, u.avatar_url, u.created_at, u.updated_at, " +
    "i.id AS identity_id, i.provider_username AS github_login " +
    "FROM auth_identities i INNER JOIN users u ON u.id = i.user_id " +
    "WHERE i.provider = 'github' AND i.provider_user_id = ? LIMIT 1"
  ).bind(githubUserId).first();
}

async function upsertGithubUser(db, profile) {
  const now = Math.floor(Date.now() / 1000);
  const displayName = profile.name || profile.login;
  const avatarUrl = safeAvatarUrl(profile.avatar_url);
  let user = await findGithubUser(db, profile.id);

  if (user) {
    await db.batch([
      db.prepare(
        "UPDATE users SET display_name = ?, avatar_url = ?, updated_at = ? WHERE id = ?"
      ).bind(displayName, avatarUrl, now, user.id),
      db.prepare(
        "UPDATE auth_identities SET provider_username = ?, provider_avatar_url = ?, updated_at = ? WHERE id = ?"
      ).bind(profile.login, avatarUrl, now, user.identity_id)
    ]);
    return findGithubUser(db, profile.id);
  }

  const userId = "af_" + randomToken(18);
  const identityId = "gh_" + randomToken(12);

  try {
    await db.batch([
      db.prepare(
        "INSERT INTO users (id, display_name, avatar_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(userId, displayName, avatarUrl, now, now),
      db.prepare(
        "INSERT INTO auth_identities (id, user_id, provider, provider_user_id, provider_username, provider_avatar_url, created_at, updated_at) " +
        "VALUES (?, ?, 'github', ?, ?, ?, ?, ?)"
      ).bind(identityId, userId, profile.id, profile.login, avatarUrl, now, now)
    ]);
  } catch (error) {
    // A concurrent first login may have created this GitHub identity already.
    user = await findGithubUser(db, profile.id);
    if (!user) throw error;
    await db.batch([
      db.prepare(
        "UPDATE users SET display_name = ?, avatar_url = ?, updated_at = ? WHERE id = ?"
      ).bind(displayName, avatarUrl, now, user.id),
      db.prepare(
        "UPDATE auth_identities SET provider_username = ?, provider_avatar_url = ?, updated_at = ? WHERE id = ?"
      ).bind(profile.login, avatarUrl, now, user.identity_id)
    ]);
  }

  return findGithubUser(db, profile.id);
}

function publicUser(row) {
  return {
    id: row.id,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    github_login: row.github_login,
    created_at: row.created_at
  };
}

async function currentSession(request, db) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token) return null;

  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await db.prepare(
    "SELECT s.id AS session_id, u.id, u.display_name, u.avatar_url, u.created_at, " +
    "i.provider_username AS github_login, i.provider_user_id AS github_user_id " +
    "FROM sessions s " +
    "INNER JOIN users u ON u.id = s.user_id " +
    "INNER JOIN auth_identities i ON i.user_id = u.id AND i.provider = 'github' " +
    "WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1"
  ).bind(tokenHash, now).first();

  if (!row) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  return row;
}

async function startGithubLogin(env) {
  const clientId = env.GITHUB_CLIENT_ID;
  const clientSecret = await githubClientSecret(env);
  if (!clientId || !clientSecret) return redirectToAccount(env, "github_not_configured");
  if (!env.pm || await checkDatabase(env.pm) !== "ready") {
    return redirectToAccount(env, "account_schema_missing");
  }

  const state = randomToken(32);
  const browserNonce = randomToken(32);
  const verifier = randomToken(48);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + OAUTH_TTL;

  await env.pm.prepare("DELETE FROM oauth_transactions WHERE expires_at <= ?").bind(now).run();
  await env.pm.prepare(
    "INSERT INTO oauth_transactions (state_hash, browser_nonce_hash, code_verifier, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(await sha256(state), await sha256(browserNonce), verifier, expiresAt, now).run();

  const callbackUrl = appOrigin(env) + "/api/auth/github/callback";
  const authorizationUrl = new URL("https://github.com/login/oauth/authorize");
  authorizationUrl.searchParams.set("client_id", clientId);
  authorizationUrl.searchParams.set("redirect_uri", callbackUrl);
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set("code_challenge", await pkceChallenge(verifier));
  authorizationUrl.searchParams.set("code_challenge_method", "S256");

  return new Response(null, {
    status: 302,
    headers: {
      Location: authorizationUrl.toString(),
      "Cache-Control": "no-store",
      "Set-Cookie": cookie(OAUTH_COOKIE, browserNonce, OAUTH_TTL)
    }
  });
}

async function githubCallback(request, env, url) {
  const oauthCookie = cookieValue(request, OAUTH_COOKIE);
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const clearOauthCookie = cookie(OAUTH_COOKIE, "", 0);

  if (url.searchParams.has("error")) {
    if (state && env.pm) {
      await env.pm.prepare("DELETE FROM oauth_transactions WHERE state_hash = ?")
        .bind(await sha256(state)).run();
    }
    return redirectToAccount(env, "github_authorization_denied", null, [clearOauthCookie]);
  }

  if (!state || !code || !oauthCookie || !env.pm) {
    return redirectToAccount(env, "oauth_invalid", null, [clearOauthCookie]);
  }

  const stateHash = await sha256(state);
  const now = Math.floor(Date.now() / 1000);
  const transaction = await env.pm.prepare(
    "DELETE FROM oauth_transactions WHERE state_hash = ? AND expires_at > ? " +
    "RETURNING browser_nonce_hash, code_verifier"
  ).bind(stateHash, now).first();

  const nonceHash = await sha256(oauthCookie);
  if (!transaction || !constantTimeEqual(transaction.browser_nonce_hash, nonceHash)) {
    return redirectToAccount(env, "oauth_invalid", null, [clearOauthCookie]);
  }

  const clientId = env.GITHUB_CLIENT_ID;
  const clientSecret = await githubClientSecret(env);
  if (!clientId || !clientSecret) {
    return redirectToAccount(env, "github_not_configured", null, [clearOauthCookie]);
  }

  const callbackUrl = appOrigin(env) + "/api/auth/github/callback";
  const tokenBody = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: callbackUrl,
    code_verifier: transaction.code_verifier
  });

  let tokenData;
  try {
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: tokenBody.toString()
    });
    tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) {
      return redirectToAccount(env, "github_token_exchange_failed", null, [clearOauthCookie]);
    }
  } catch {
    return redirectToAccount(env, "github_unavailable", null, [clearOauthCookie]);
  }

  let profile;
  try {
    const profileResponse = await fetch("https://api.github.com/user", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + tokenData.access_token,
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
        "User-Agent": "Afternoon"
      }
    });
    profile = await profileResponse.json();
    if (!profileResponse.ok || !Number.isSafeInteger(profile.id) || !profile.login) {
      return redirectToAccount(env, "github_profile_failed", null, [clearOauthCookie]);
    }
  } catch {
    return redirectToAccount(env, "github_unavailable", null, [clearOauthCookie]);
  }

  let user;
  try {
    user = await upsertGithubUser(env.pm, {
      id: String(profile.id),
      login: String(profile.login),
      name: typeof profile.name === "string" ? profile.name.trim() : "",
      avatar_url: profile.avatar_url
    });

    const sessionToken = randomToken(32);
    const sessionId = "ses_" + randomToken(12);
    const sessionNow = Math.floor(Date.now() / 1000);
    await env.pm.prepare(
      "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(
      sessionId,
      user.id,
      await sha256(sessionToken),
      sessionNow + SESSION_TTL,
      sessionNow
    ).run();

    return redirectToAccount(
      env,
      null,
      "signed_in",
      [
        cookie(SESSION_COOKIE, sessionToken, SESSION_TTL),
        clearOauthCookie
      ]
    );
  } catch {
    return redirectToAccount(env, "account_setup_required", null, [clearOauthCookie]);
  }
}


function encodeDerLength(length) {
  if (length < 0x80) return [length];
  const bytes = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining >>>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}

function concatBytes(...parts) {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function publisherPrivateKeyDer(pem) {
  const match = String(pem || "").trim().match(
    /-----BEGIN (PRIVATE KEY|RSA PRIVATE KEY)-----([\s\S]+?)-----END \1-----/
  );
  if (!match) throw new Error("Invalid GitHub App private key PEM.");

  const binary = atob(match[2].replace(/\s/g, ""));
  const der = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (match[1] === "PRIVATE KEY") return der;

  // GitHub App downloads commonly use PKCS#1; WebCrypto imports PKCS#8.
  const version = Uint8Array.from([0x02, 0x01, 0x00]);
  const algorithm = Uint8Array.from([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86,
    0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00
  ]);
  const privateKeyOctets = concatBytes(
    Uint8Array.from([0x04, ...encodeDerLength(der.length)]),
    der
  );
  const body = concatBytes(version, algorithm, privateKeyOctets);
  return concatBytes(
    Uint8Array.from([0x30, ...encodeDerLength(body.length)]),
    body
  );
}

async function publisherAppJwt(env) {
  const appId = String(env.GITHUB_PUBLISHER_APP_ID || "").trim();
  const privateKeyBinding = env.GITHUB_PUBLISHER_PRIVATE_KEY;
  const privateKeyPem = privateKeyBinding && typeof privateKeyBinding.get === "function"
    ? await privateKeyBinding.get()
    : privateKeyBinding;

  if (!/^\d+$/.test(appId) || !privateKeyPem) {
    throw new Error("GitHub Publisher App credentials are not configured.");
  }

  const key = await crypto.subtle.importKey(
    "pkcs8",
    publisherPrivateKeyDer(privateKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const payload = base64Url(new TextEncoder().encode(JSON.stringify({
    iat: now - 60,
    exp: now + 9 * 60,
    iss: appId
  })));
  const unsigned = header + "." + payload;
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned)
  );
  return unsigned + "." + base64Url(new Uint8Array(signature));
}

async function publisherGithubApi(path, token, method = "GET", body = null) {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + token,
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
    "User-Agent": "Afternoon-Publisher"
  };
  const options = { method, headers };
  if (body !== null) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  const response = await fetch("https://api.github.com" + path, options);
  const raw = await response.text();
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error("GitHub returned an invalid API response.");
    }
  }
  if (!response.ok) {
    throw new Error("GitHub API request failed with status " + response.status + ".");
  }
  return data;
}

function publisherPositiveId(value) {
  if (value === null || value === undefined || value === "") return null;
  const numeric = Number(value);
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : null;
}

async function publisherInstallationStatement(db, installation, now, userId = null, linkUser = false) {
  if (!installation || !publisherPositiveId(installation.id) ||
      !installation.account || !publisherPositiveId(installation.account.id) ||
      !installation.account.login) return null;

  const suspendedAt = installation.suspended_at
    ? Math.floor(new Date(installation.suspended_at).getTime() / 1000) || now
    : null;
  const sql = linkUser
    ? "INSERT INTO publisher_installations " +
      "(installation_id, user_id, github_account_id, account_login, account_type, repository_selection, permissions_json, suspended_at, created_at, updated_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(installation_id) DO UPDATE SET user_id = excluded.user_id, " +
      "github_account_id = excluded.github_account_id, account_login = excluded.account_login, " +
      "account_type = excluded.account_type, repository_selection = excluded.repository_selection, " +
      "permissions_json = excluded.permissions_json, suspended_at = excluded.suspended_at, updated_at = excluded.updated_at"
    : "INSERT INTO publisher_installations " +
      "(installation_id, user_id, github_account_id, account_login, account_type, repository_selection, permissions_json, suspended_at, created_at, updated_at) " +
      "VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(installation_id) DO UPDATE SET github_account_id = excluded.github_account_id, " +
      "account_login = excluded.account_login, account_type = excluded.account_type, " +
      "repository_selection = excluded.repository_selection, permissions_json = excluded.permissions_json, " +
      "suspended_at = excluded.suspended_at, updated_at = excluded.updated_at";

  const values = linkUser
    ? [
        Number(installation.id), userId, Number(installation.account.id),
        String(installation.account.login), String(installation.account.type || "User"),
        String(installation.repository_selection || "selected"),
        JSON.stringify(installation.permissions || {}), suspendedAt, now, now
      ]
    : [
        Number(installation.id), Number(installation.account.id),
        String(installation.account.login), String(installation.account.type || "User"),
        String(installation.repository_selection || "selected"),
        JSON.stringify(installation.permissions || {}), suspendedAt, now, now
      ];
  return db.prepare(sql).bind(...values);
}

function publisherRepositoryStatement(db, installationId, repository, now) {
  if (!repository || !publisherPositiveId(repository.id) || !repository.full_name) return null;
  const sql =
    "INSERT INTO publisher_repositories " +
    "(repository_id, installation_id, owner_login, full_name, is_private, default_branch, is_archived, pushed_at, created_at, updated_at) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT(repository_id) DO UPDATE SET installation_id = excluded.installation_id, " +
    "owner_login = excluded.owner_login, full_name = excluded.full_name, " +
    "is_private = excluded.is_private, default_branch = excluded.default_branch, " +
    "is_archived = excluded.is_archived, pushed_at = excluded.pushed_at, updated_at = excluded.updated_at";
  return db.prepare(sql).bind(
    Number(repository.id),
    Number(installationId),
    String(repository.owner && repository.owner.login || repository.full_name.split("/")[0]),
    String(repository.full_name),
    repository.private ? 1 : 0,
    repository.default_branch || null,
    repository.archived ? 1 : 0,
    repository.pushed_at || null,
    now,
    now
  );
}

async function publisherGithubInstall(request, env) {
  if (!env.pm || await checkPublisherDatabase(env.pm) !== "ready") {
    return json({ error: "Publisher database migration is not applied." }, 503, request, env);
  }

  let session;
  try {
    session = await currentSession(request, env.pm);
  } catch {
    return json({ error: "Afternoon account session could not be verified." }, 503, request, env);
  }
  if (!session) {
    return json({ error: "Sign in to Afternoon before installing GitHub Publisher." }, 401, request, env);
  }

  const slug = String(env.GITHUB_PUBLISHER_APP_SLUG || "").trim();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(slug)) {
    return json({ error: "GitHub Publisher App slug is not configured." }, 503, request, env);
  }

  const state = randomToken(32);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + OAUTH_TTL;
  await env.pm.prepare(
    "DELETE FROM publisher_installation_states WHERE expires_at <= ?"
  ).bind(now).run();
  await env.pm.prepare(
    "INSERT INTO publisher_installation_states (state_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).bind(await sha256(state), session.id, expiresAt, now).run();

  const installUrl = new URL("https://github.com/apps/" + slug + "/installations/new");
  installUrl.searchParams.set("state", state);
  return new Response(null, {
    status: 302,
    headers: { Location: installUrl.toString(), "Cache-Control": "no-store" }
  });
}

async function publisherGithubSetup(request, env, url) {
  if (!env.pm || await checkPublisherDatabase(env.pm) !== "ready") {
    return json({ error: "Publisher database migration is not applied." }, 503, request, env);
  }

  const installationId = publisherPositiveId(url.searchParams.get("installation_id"));
  if (!installationId) {
    return json({ error: "A valid GitHub installation_id is required." }, 400, request, env);
  }

  let session;
  try {
    session = await currentSession(request, env.pm);
  } catch {
    return json({ error: "Afternoon account session could not be verified." }, 503, request, env);
  }
  if (!session) {
    return json({
      error: "Sign in to Afternoon before connecting a GitHub installation.",
      installation_id: installationId
    }, 401, request, env);
  }

  const state = url.searchParams.get("state") || "";
  if (state.length < 32 || state.length > 256) {
    return json({ error: "A valid installation state is required. Start the installation from Afternoon." }, 403, request, env);
  }
  const now = Math.floor(Date.now() / 1000);
  const pendingSetup = await env.pm.prepare(
    "DELETE FROM publisher_installation_states WHERE state_hash = ? AND expires_at > ? RETURNING user_id"
  ).bind(await sha256(state), now).first();
  if (!pendingSetup || pendingSetup.user_id !== session.id) {
    return json({ error: "Installation state is invalid, expired, or belongs to another Afternoon account." }, 403, request, env);
  }

  try {
    const appJwt = await publisherAppJwt(env);
    const installation = await publisherGithubApi(
      "/app/installations/" + installationId,
      appJwt
    );
    if (!installation || Number(installation.id) !== installationId) {
      return json({ error: "GitHub installation could not be verified." }, 404, request, env);
    }

    const tokenData = await publisherGithubApi(
      "/app/installations/" + installationId + "/access_tokens",
      appJwt,
      "POST",
      {}
    );
    if (!tokenData || !tokenData.token) {
      return json({ error: "GitHub did not issue an installation access token." }, 502, request, env);
    }

    const repositories = [];
    for (let page = 1; page <= 100; page += 1) {
      const data = await publisherGithubApi(
        "/installation/repositories?per_page=100&page=" + page,
        tokenData.token
      );
      const pageRepositories = Array.isArray(data && data.repositories) ? data.repositories : [];
      repositories.push(...pageRepositories);
      if (pageRepositories.length < 100) break;
      if (page === 100) throw new Error("Repository list exceeded the supported pagination limit.");
    }

    const now = Math.floor(Date.now() / 1000);
    const installStatement = await publisherInstallationStatement(
      env.pm,
      installation,
      now,
      session.id,
      true
    );
    if (!installStatement) {
      return json({ error: "GitHub returned incomplete installation metadata." }, 502, request, env);
    }
    await installStatement.run();

    const repositoryIds = new Set();
    const statements = repositories
      .map((repository) => {
        if (!Number.isSafeInteger(Number(repository.id))) return null;
        repositoryIds.add(Number(repository.id));
        return publisherRepositoryStatement(env.pm, installationId, repository, now);
      })
      .filter(Boolean);

    for (let index = 0; index < statements.length; index += 80) {
      await env.pm.batch(statements.slice(index, index + 80));
    }

    const existing = await env.pm.prepare(
      "SELECT repository_id FROM publisher_repositories WHERE installation_id = ?"
    ).bind(installationId).all();
    const staleIds = (existing.results || [])
      .map((row) => Number(row.repository_id))
      .filter((id) => !repositoryIds.has(id));
    for (let index = 0; index < staleIds.length; index += 80) {
      const removals = staleIds.slice(index, index + 80).map((id) =>
        env.pm.prepare(
          "DELETE FROM publisher_repositories WHERE installation_id = ? AND repository_id = ?"
        ).bind(installationId, id)
      );
      await env.pm.batch(removals);
    }

    const target = new URL("/account", appOrigin(env));
    target.searchParams.set("publisher", "connected");
    target.searchParams.set("installation", String(installationId));
    return new Response(null, {
      status: 302,
      headers: { Location: target.toString(), "Cache-Control": "no-store" }
    });
  } catch {
    return json({
      error: "Afternoon could not finish connecting this GitHub installation. Check the Publisher App credentials and permissions."
    }, 502, request, env);
  }
}

async function publisherWebhookSignature(secret, rawBody) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(rawBody)
  );
  return "sha256=" + Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function publisherGithubWebhook(request, env) {
  const secretBinding = env.GITHUB_PUBLISHER_WEBHOOK_SECRET;
  const webhookSecret = secretBinding && typeof secretBinding.get === "function"
    ? await secretBinding.get()
    : secretBinding;
  if (!webhookSecret) {
    return json({ error: "Publisher webhook secret is not configured." }, 503, request, env);
  }

  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > 25 * 1024 * 1024) {
    return json({ error: "Webhook payload is too large." }, 413, request, env);
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).length > 25 * 1024 * 1024) {
    return json({ error: "Webhook payload is too large." }, 413, request, env);
  }

  const suppliedSignature = request.headers.get("X-Hub-Signature-256") || "";
  const expectedSignature = await publisherWebhookSignature(webhookSecret, rawBody);
  if (!constantTimeEqual(suppliedSignature, expectedSignature)) {
    return json({ error: "Invalid webhook signature." }, 401, request, env);
  }

  const event = request.headers.get("X-GitHub-Event") || "";
  const deliveryId = request.headers.get("X-GitHub-Delivery") || "";
  if (!event || !deliveryId) {
    return json({ error: "Missing GitHub webhook headers." }, 400, request, env);
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid webhook JSON." }, 400, request, env);
  }

  if (!env.pm || await checkPublisherDatabase(env.pm) !== "ready") {
    return json({ error: "Publisher database migration is not applied." }, 503, request, env);
  }

  const duplicate = await env.pm.prepare(
    "SELECT delivery_id FROM publisher_webhook_deliveries WHERE delivery_id = ? LIMIT 1"
  ).bind(deliveryId).first();
  if (duplicate) return json({ accepted: true, duplicate: true }, 202, request, env);

  const now = Math.floor(Date.now() / 1000);
  const action = typeof payload.action === "string" ? payload.action : null;
  const installationId = publisherPositiveId(payload.installation && payload.installation.id);
  const repositoryId = publisherPositiveId(payload.repository && payload.repository.id);

  const statements = [
    env.pm.prepare(
      "INSERT OR IGNORE INTO publisher_webhook_deliveries " +
      "(delivery_id, event, action, installation_id, repository_id, received_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(deliveryId, event, action, installationId, repositoryId, now)
  ];

  if (event === "installation" && payload.installation) {
    if (action === "deleted") {
      statements.push(env.pm.prepare(
        "DELETE FROM publisher_installations WHERE installation_id = ?"
      ).bind(installationId));
    } else {
      const installationStatement = await publisherInstallationStatement(
        env.pm,
        payload.installation,
        now
      );
      if (installationStatement) statements.push(installationStatement);
      if (action === "suspend" && installationId) {
        statements.push(env.pm.prepare(
          "UPDATE publisher_installations SET suspended_at = ?, updated_at = ? WHERE installation_id = ?"
        ).bind(now, now, installationId));
      }
      if (action === "unsuspend" && installationId) {
        statements.push(env.pm.prepare(
          "UPDATE publisher_installations SET suspended_at = NULL, updated_at = ? WHERE installation_id = ?"
        ).bind(now, installationId));
      }
    }
  }

  if (event === "installation_repositories" && installationId) {
    const installationStatement = await publisherInstallationStatement(
      env.pm,
      payload.installation,
      now
    );
    if (installationStatement) statements.push(installationStatement);

    for (const repository of Array.isArray(payload.repositories_added) ? payload.repositories_added : []) {
      const statement = publisherRepositoryStatement(env.pm, installationId, repository, now);
      if (statement) statements.push(statement);
    }
    for (const repository of Array.isArray(payload.repositories_removed) ? payload.repositories_removed : []) {
      if (publisherPositiveId(repository.id)) {
        statements.push(env.pm.prepare(
          "DELETE FROM publisher_repositories WHERE installation_id = ? AND repository_id = ?"
        ).bind(installationId, Number(repository.id)));
      }
    }
  }

  if (event === "repository" && installationId && payload.repository) {
    if (action === "deleted") {
      statements.push(env.pm.prepare(
        "DELETE FROM publisher_repositories WHERE installation_id = ? AND repository_id = ?"
      ).bind(installationId, repositoryId));
    } else {
      const statement = publisherRepositoryStatement(
        env.pm,
        installationId,
        payload.repository,
        now
      );
      if (statement) statements.push(statement);
    }
  }

  if (event === "push" && installationId && repositoryId) {
    statements.push(env.pm.prepare(
      "UPDATE publisher_repositories SET last_event_at = ?, last_event_type = 'push', " +
      "pushed_at = COALESCE(?, pushed_at), updated_at = ? " +
      "WHERE installation_id = ? AND repository_id = ?"
    ).bind(
      now,
      payload.head_commit && payload.head_commit.timestamp || null,
      now,
      installationId,
      repositoryId
    ));
  }

  if (event === "release" && installationId && repositoryId) {
    statements.push(env.pm.prepare(
      "UPDATE publisher_repositories SET last_event_at = ?, last_event_type = 'release', " +
      "latest_release_tag = CASE WHEN ? = 'published' THEN ? ELSE latest_release_tag END, " +
      "updated_at = ? WHERE installation_id = ? AND repository_id = ?"
    ).bind(
      now,
      action,
      payload.release && payload.release.tag_name || null,
      now,
      installationId,
      repositoryId
    ));
  }

  await env.pm.batch(statements);
  return json({ accepted: true }, 202, request, env);
}


function publisherPackageName(value) {
  return typeof value === "string" &&
    /^[a-z0-9][a-z0-9._-]{0,99}$/.test(value);
}

function publisherSemver(value) {
  return typeof value === "string" &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.test(value);
}

function publisherEntryUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLowerCase();
    if (
      parsed.protocol !== "https:" ||
      !hostname ||
      parsed.username ||
      parsed.password ||
      !hostname.includes(".") ||
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      hostname.endsWith(".test") ||
      hostname.endsWith(".invalid") ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) ||
      hostname.startsWith("[")
    ) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function publisherLicense(value) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 120 &&
    /^[A-Za-z0-9.+() -]+$/.test(value.trim());
}

async function publisherSignPackageVersion(env, details) {
  const binding = env.AFTERNOON_PACKAGE_SIGNING_KEY;
  let pem = null;
  try {
    pem = binding && typeof binding.get === "function"
      ? await binding.get()
      : (typeof binding === "string" ? binding : null);
  } catch {
    pem = null;
  }
  if (typeof pem !== "string" || !pem.includes("BEGIN PRIVATE KEY")) {
    return {
      error: "Afternoon package signing is not configured. Add AFTERNOON_PACKAGE_SIGNING_KEY to the Worker Secret Store.",
      status: 503
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  let response;
  try {
    response = await fetch(details.entryUrl, {
      method: "GET",
      // "manual" is supported by all Workers compatibility dates. Redirects
      // are rejected below without ever requesting the redirect destination.
      redirect: "manual",
      cache: "no-store",
      headers: { Accept: "text/javascript, application/javascript, */*;q=0.8" },
      signal: controller.signal
    });
  } catch (error) {
    const entryHost = (() => {
      try {
        return new URL(details.entryUrl).hostname;
      } catch {
        return "invalid-url";
      }
    })();
    const cause = error && typeof error === "object" ? error.cause : null;
    const diagnostic = [
      error && error.name,
      error && error.message,
      cause && cause.name,
      cause && cause.message,
      cause && cause.code
    ].filter((value) => typeof value === "string" && value.length > 0).join(": ");
    console.error("Afternoon package entry fetch failed.", {
      host: entryHost,
      diagnostic: diagnostic || "Unknown fetch error"
    });
    return {
      error: "Afternoon could not fetch the package entry file from " + entryHost +
        (diagnostic ? ". " + diagnostic : ". Check Worker outbound connectivity, redirects, and timeout."),
      status: 422
    };
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    return {
      error: "The package entry server returned HTTP " + response.status + ".",
      status: 422
    };
  }

  const declaredLength = Number(response.headers.get("Content-Length") || 0);
  if (declaredLength > 2 * 1024 * 1024) {
    return { error: "Package entry files must be 2 MiB or smaller.", status: 413 };
  }

  let bytes;
  try {
    const reader = response.body && response.body.getReader
      ? response.body.getReader()
      : null;
    if (reader) {
      const chunks = [];
      let total = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > 2 * 1024 * 1024) {
          await reader.cancel();
          return { error: "Package entry files must be 2 MiB or smaller.", status: 413 };
        }
        chunks.push(part.value);
      }
      bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    } else {
      bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > 2 * 1024 * 1024) {
        return { error: "Package entry files must be 2 MiB or smaller.", status: 413 };
      }
    }
  } catch {
    return { error: "Afternoon could not read the package entry file.", status: 422 };
  }

  if (!bytes.byteLength) {
    return { error: "The package entry file is empty.", status: 422 };
  }
  try {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (source.includes("\u0000")) {
      return { error: "The package entry must be UTF-8 JavaScript text.", status: 422 };
    }
  } catch {
    return { error: "The package entry must be valid UTF-8 JavaScript text.", status: 422 };
  }

  const pemBody = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  let privateKey;
  try {
    const binary = atob(pemBody);
    const keyBytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      keyBytes[index] = binary.charCodeAt(index);
    }
    privateKey = await crypto.subtle.importKey(
      "pkcs8",
      keyBytes,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"]
    );
  } catch {
    return { error: "AFTERNOON_PACKAGE_SIGNING_KEY is not a valid PKCS#8 RSA private key.", status: 503 };
  }

  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  let digestBinary = "";
  for (const byte of digest) digestBinary += String.fromCharCode(byte);
  const integrity = "sha256-" + btoa(digestBinary);
  const payload = JSON.stringify([
    "afternoon-package-v1",
    details.owner,
    details.name,
    details.version,
    details.entryUrl,
    integrity,
    details.license || "",
    details.sourceCommit || ""
  ]);
  const signatureBytes = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    new TextEncoder().encode(payload)
  ));
  return {
    integrity,
    signature: "RS256." + base64Url(signatureBytes),
    signature_key_id: "afternoon-rsa-2026-12-rotation-1"
  };
}

function publisherRepositoryName(value) {
  if (typeof value !== "string" || value.length > 300) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== "github.com" ||
        parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length !== 2) return null;
    const owner = parts[0];
    const repository = parts[1].replace(/\.git$/i, "");
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38}[A-Za-z0-9])?$/.test(owner) ||
        !/^[A-Za-z0-9_.-]{1,100}$/.test(repository) ||
        repository === "." || repository === "..") return null;
    return owner + "/" + repository;
  } catch {
    return null;
  }
}

async function publisherReadJson(request) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { error: "Send the package details as application/json." };
  }
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > 16384) return { error: "The publishing request is too large." };
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > 16384) {
    return { error: "The publishing request is too large." };
  }
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { error: "The publishing request must be a JSON object." };
    }
    return { value };
  } catch {
    return { error: "The publishing request contains invalid JSON." };
  }
}

async function publisherAuthenticatedSession(request, env) {
  if (!env.pm || await checkDatabase(env.pm) !== "ready") {
    return { response: json({ error: "The Afternoon account database is not ready." }, 503, request, env) };
  }
  try {
    const session = await currentSession(request, env.pm);
    if (!session) {
      return { response: json({ error: "Sign in to Afternoon before publishing." }, 401, request, env) };
    }
    return { session };
  } catch {
    return { response: json({ error: "The Afternoon account session could not be verified." }, 503, request, env) };
  }
}

async function publisherFindRepository(db, userId, fullName) {
  return db.prepare(
    "SELECT r.repository_id, r.installation_id, r.full_name, r.owner_login, " +
    "r.default_branch, r.is_private, r.is_archived, i.account_login, i.account_type " +
    "FROM publisher_repositories r " +
    "INNER JOIN publisher_installations i ON i.installation_id = r.installation_id " +
    "WHERE i.user_id = ? AND i.suspended_at IS NULL AND lower(r.full_name) = lower(?) " +
    "ORDER BY i.updated_at DESC LIMIT 1"
  ).bind(userId, fullName).first();
}

async function publisherVerifyRepository(env, linkedRepository) {
  if (!linkedRepository || linkedRepository.is_archived) {
    return { error: "The selected repository is not available for publishing.", status: 403 };
  }
  const parts = linkedRepository.full_name.split("/");
  if (parts.length !== 2) {
    return { error: "The linked GitHub repository has an invalid identifier.", status: 409 };
  }

  try {
    const appJwt = await publisherAppJwt(env);
    const tokenData = await publisherGithubApi(
      "/app/installations/" + Number(linkedRepository.installation_id) + "/access_tokens",
      appJwt,
      "POST",
      { repositories: [parts[1]] }
    );
    if (!tokenData || !tokenData.token) {
      return { error: "GitHub did not issue a repository access token.", status: 502 };
    }

    const repository = await publisherGithubApi(
      "/repos/" + encodeURIComponent(parts[0]) + "/" + encodeURIComponent(parts[1]),
      tokenData.token
    );
    if (!repository || Number(repository.id) !== Number(linkedRepository.repository_id) ||
        String(repository.full_name).toLowerCase() !== linkedRepository.full_name.toLowerCase() ||
        repository.archived) {
      return { error: "GitHub could not confirm access to the linked repository.", status: 403 };
    }

    const branch = typeof repository.default_branch === "string" && repository.default_branch
      ? repository.default_branch
      : null;
    if (!branch) {
      return { error: "GitHub did not return a default branch for this repository.", status: 409 };
    }

    const commit = await publisherGithubApi(
      "/repos/" + encodeURIComponent(parts[0]) + "/" + encodeURIComponent(parts[1]) +
        "/commits/" + encodeURIComponent(branch),
      tokenData.token
    );
    if (!commit || !/^[0-9a-f]{40}$/i.test(String(commit.sha || ""))) {
      return { error: "GitHub could not verify the repository's latest commit.", status: 502 };
    }
    return { repository, branch, sourceCommit: commit.sha };
  } catch {
    return {
      error: "Afternoon could not verify this repository through GitHub Publisher. Check the installation and its repository access.",
      status: 502
    };
  }
}

async function publisherGithubStatus(request, env) {
  if (!env.pm || await checkPublisherDatabase(env.pm) !== "ready") {
    return json({ error: "The Publisher database migration is not applied." }, 503, request, env);
  }
  const auth = await publisherAuthenticatedSession(request, env);
  if (auth.response) return auth.response;

  const result = await env.pm.prepare(
    "SELECT i.installation_id, i.account_login, i.account_type, i.repository_selection, " +
    "i.suspended_at, r.repository_id, r.full_name, r.owner_login, r.is_private, " +
    "r.default_branch, r.is_archived " +
    "FROM publisher_installations i " +
    "LEFT JOIN publisher_repositories r ON r.installation_id = i.installation_id " +
    "WHERE i.user_id = ? ORDER BY i.account_login COLLATE NOCASE, r.full_name COLLATE NOCASE"
  ).bind(auth.session.id).all();

  const installations = new Map();
  for (const row of result.results || []) {
    const key = String(row.installation_id);
    if (!installations.has(key)) {
      installations.set(key, {
        id: Number(row.installation_id),
        account: row.account_login,
        account_type: row.account_type,
        suspended: Boolean(row.suspended_at),
        repository_selection: row.repository_selection,
        repositories: []
      });
    }
    if (row.repository_id !== null && row.repository_id !== undefined) {
      installations.get(key).repositories.push({
        id: Number(row.repository_id),
        full_name: row.full_name,
        owner: row.owner_login,
        private: Boolean(row.is_private),
        default_branch: row.default_branch,
        archived: Boolean(row.is_archived)
      });
    }
  }

  const values = Array.from(installations.values());
  return json({
    authenticated: true,
    publisher_app: "afternoon-publisher",
    connected: values.some((item) => !item.suspended),
    installations: values
  }, 200, request, env);
}

async function publisherMyPackages(request, env) {
  const auth = await publisherAuthenticatedSession(request, env);
  if (auth.response) return auth.response;

  const result = await env.pm.prepare(
    "SELECT p.id, p.owner, p.name, p.description, p.visibility, p.tags, " +
    "p.repository_url, p.reviewed_at, p.verified_at, p.created_at, p.updated_at, " +
    "(SELECT v.version FROM versions v WHERE v.package_id = p.id " +
    "ORDER BY v.published_at DESC LIMIT 1) AS latest_version " +
    "FROM packages p WHERE lower(p.owner) = lower(?) " +
    "ORDER BY p.name COLLATE NOCASE"
  ).bind(auth.session.github_login).all();
  return json({
    packages: (result.results || []).map(packageRecord)
  }, 200, request, env);
}

function publisherPublishFields(body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const version = typeof body.version === "string" ? body.version.trim() : "";
  const entryUrl = publisherEntryUrl(body.entry_url);
  const license = typeof body.license === "string" ? body.license.trim() : "";
  if (!publisherPackageName(name)) return { error: "Package name must use lowercase letters, numbers, dots, underscores, or hyphens." };
  if (description.length > 280) return { error: "Package description must be 280 characters or fewer." };
  if (!publisherSemver(version)) return { error: "Enter a valid semantic version such as 1.0.0." };
  if (!entryUrl) return { error: "Entry file must be a valid HTTPS URL." };
  if (!publisherLicense(license)) return { error: "Enter a valid license identifier such as MIT or Apache-2.0." };
  return { name, description, version, entryUrl, license };
}

async function publisherCreatePackage(request, env) {
  if (request.headers.get("Origin") !== appOrigin(env)) {
    return json({ error: "Invalid request origin." }, 403, request, env);
  }
  if (!env.pm || await checkPublisherDatabase(env.pm) !== "ready") {
    return json({ error: "The Publisher database migration is not applied." }, 503, request, env);
  }
  const auth = await publisherAuthenticatedSession(request, env);
  if (auth.response) return auth.response;
  const parsed = await publisherReadJson(request);
  if (parsed.error) return json({ error: parsed.error }, 400, request, env);

  const fields = publisherPublishFields(parsed.value);
  if (fields.error) return json({ error: fields.error }, 400, request, env);
  const repositoryName = publisherRepositoryName(parsed.value.repository_url);
  if (!repositoryName) {
    return json({ error: "Select a valid GitHub repository URL." }, 400, request, env);
  }
  const linked = await publisherFindRepository(env.pm, auth.session.id, repositoryName);
  if (!linked) {
    return json({ error: "Connect this repository to Afternoon Publisher before publishing." }, 403, request, env);
  }
  const verified = await publisherVerifyRepository(env, linked);
  if (verified.error) return json({ error: verified.error }, verified.status, request, env);

  const owner = String(auth.session.github_login || "");
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38}[A-Za-z0-9])?$/.test(owner)) {
    return json({ error: "The connected GitHub account cannot be used as a package namespace." }, 409, request, env);
  }

  const signed = await publisherSignPackageVersion(env, {
    owner,
    name: fields.name,
    version: fields.version,
    entryUrl: fields.entryUrl,
    license: fields.license,
    sourceCommit: verified.sourceCommit
  });
  if (signed.error) return json({ error: signed.error }, signed.status, request, env);

  const now = new Date().toISOString();
  const packageId = "pkg_" + randomToken(12);
  const versionId = "ver_" + randomToken(12);
  const repositoryUrl = "https://github.com/" + linked.full_name;
  try {
    await env.pm.batch([
      env.pm.prepare(
        "INSERT INTO packages " +
        "(id, owner, name, description, visibility, repository_url, repository_ref, tags, verified_at, verified_github_user_id) " +
        "VALUES (?, ?, ?, ?, 'public', ?, ?, '[]', ?, ?)"
      ).bind(
        packageId, owner, fields.name, fields.description, repositoryUrl,
        verified.branch, now, auth.session.github_user_id
      ),
      env.pm.prepare(
        "INSERT INTO versions (id, package_id, version, entry_url, integrity, license, source_commit, signature, signature_key_id) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(
        versionId, packageId, fields.version, fields.entryUrl, signed.integrity,
        fields.license, verified.sourceCommit, signed.signature, signed.signature_key_id
      )
    ]);
  } catch {
    return json({
      error: "This package or version already exists in your namespace."
    }, 409, request, env);
  }

  return json({
    published: true,
    package: {
      id: packageId,
      owner,
      name: fields.name,
      description: fields.description,
      repository_url: repositoryUrl,
      repository_ref: verified.branch,
      verified_at: now
    },
    version: {
      id: versionId,
      version: fields.version,
      entry_url: fields.entryUrl,
      integrity: signed.integrity,
      signature: signed.signature,
      signature_key_id: signed.signature_key_id,
      license: fields.license,
      source_commit: verified.sourceCommit
    }
  }, 201, request, env);
}

async function publisherPublishVersion(request, env, owner, name) {
  if (request.headers.get("Origin") !== appOrigin(env)) {
    return json({ error: "Invalid request origin." }, 403, request, env);
  }
  if (!env.pm || await checkPublisherDatabase(env.pm) !== "ready") {
    return json({ error: "The Publisher database migration is not applied." }, 503, request, env);
  }
  const auth = await publisherAuthenticatedSession(request, env);
  if (auth.response) return auth.response;
  if (String(owner).toLowerCase() !== String(auth.session.github_login || "").toLowerCase()) {
    return json({ error: "You can only publish versions in your own namespace." }, 403, request, env);
  }
  let packageName;
  try {
    packageName = decodeURIComponent(name);
  } catch {
    return json({ error: "Invalid package identifier." }, 400, request, env);
  }
  const parsed = await publisherReadJson(request);
  if (parsed.error) return json({ error: parsed.error }, 400, request, env);

  const version = typeof parsed.value.version === "string" ? parsed.value.version.trim() : "";
  const entryUrl = publisherEntryUrl(parsed.value.entry_url);
  const license = typeof parsed.value.license === "string" ? parsed.value.license.trim() : "";
  if (!publisherSemver(version)) return json({ error: "Enter a valid semantic version such as 1.0.0." }, 400, request, env);
  if (!entryUrl) return json({ error: "Entry file must be a valid HTTPS URL." }, 400, request, env);
  if (!publisherLicense(license)) return json({ error: "Enter a valid license identifier such as MIT or Apache-2.0." }, 400, request, env);

  const pkg = await env.pm.prepare(
    "SELECT id, owner, name, repository_url FROM packages " +
    "WHERE lower(owner) = lower(?) AND lower(name) = lower(?) LIMIT 1"
  ).bind(auth.session.github_login, packageName).first();
  if (!pkg) return json({ error: "Package not found in your namespace." }, 404, request, env);

  const repositoryName = publisherRepositoryName(pkg.repository_url);
  if (!repositoryName) {
    return json({ error: "The package does not have a valid linked GitHub repository." }, 409, request, env);
  }
  const linked = await publisherFindRepository(env.pm, auth.session.id, repositoryName);
  if (!linked) {
    return json({ error: "The package repository is no longer connected to your Afternoon account." }, 403, request, env);
  }
  const verified = await publisherVerifyRepository(env, linked);
  if (verified.error) return json({ error: verified.error }, verified.status, request, env);

  const signed = await publisherSignPackageVersion(env, {
    owner: pkg.owner,
    name: pkg.name,
    version,
    entryUrl,
    license,
    sourceCommit: verified.sourceCommit
  });
  if (signed.error) return json({ error: signed.error }, signed.status, request, env);

  const now = new Date().toISOString();
  const versionId = "ver_" + randomToken(12);
  try {
    await env.pm.batch([
      env.pm.prepare(
        "INSERT INTO versions (id, package_id, version, entry_url, integrity, license, source_commit, signature, signature_key_id) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(
        versionId, pkg.id, version, entryUrl, signed.integrity, license,
        verified.sourceCommit, signed.signature, signed.signature_key_id
      ),
      env.pm.prepare(
        "UPDATE packages SET repository_ref = ?, verified_at = ?, verified_github_user_id = ?, " +
        "updated_at = CURRENT_TIMESTAMP WHERE id = ?"
      ).bind(verified.branch, now, auth.session.github_user_id, pkg.id)
    ]);
  } catch {
    return json({ error: "This version has already been published for this package." }, 409, request, env);
  }

  return json({
    published: true,
    package: { owner: pkg.owner, name: pkg.name, repository_url: pkg.repository_url },
    version: {
      id: versionId,
      version,
      entry_url: entryUrl,
      integrity: signed.integrity,
      signature: signed.signature,
      signature_key_id: signed.signature_key_id,
      license,
      source_commit: verified.sourceCommit
    }
  }, 201, request, env);
}

async function publisherDeletePackage(request, env, owner, name) {
  if (request.headers.get("Origin") !== appOrigin(env)) {
    return json({ error: "Invalid request origin." }, 403, request, env);
  }
  if (!env.pm || await checkPublisherDatabase(env.pm) !== "ready") {
    return json({ error: "The Publisher database migration is not applied." }, 503, request, env);
  }
  const auth = await publisherAuthenticatedSession(request, env);
  if (auth.response) return auth.response;
  if (String(owner).toLowerCase() !== String(auth.session.github_login || "").toLowerCase()) {
    return json({ error: "You can only delete packages in your own namespace." }, 403, request, env);
  }

  let packageName;
  try {
    packageName = decodeURIComponent(name);
  } catch {
    return json({ error: "Invalid package identifier." }, 400, request, env);
  }

  const pkg = await env.pm.prepare(
    "SELECT id, owner, name FROM packages " +
    "WHERE lower(owner) = lower(?) AND lower(name) = lower(?) LIMIT 1"
  ).bind(auth.session.github_login, packageName).first();
  if (!pkg) return json({ error: "Package not found in your namespace." }, 404, request, env);

  const deletion = await env.pm.prepare(
    "DELETE FROM packages WHERE id = ? AND NOT EXISTS (" +
    "SELECT 1 FROM dependencies d INNER JOIN versions v ON v.id = d.version_id " +
    "WHERE d.dependency_package_id = packages.id AND v.package_id <> packages.id)"
  ).bind(pkg.id).run();

  if (Number(deletion.meta?.changes || 0) === 0) {
    return json({
      error: "This package is used by other packages. Remove those dependency references before deleting it."
    }, 409, request, env);
  }

  return json({
    deleted: true,
    package: { owner: pkg.owner, name: pkg.name }
  }, 200, request, env);
}

async function publisherDeleteVersion(request, env, owner, name, version) {
  if (request.headers.get("Origin") !== appOrigin(env)) {
    return json({ error: "Invalid request origin." }, 403, request, env);
  }
  if (!env.pm || await checkPublisherDatabase(env.pm) !== "ready") {
    return json({ error: "The Publisher database migration is not applied." }, 503, request, env);
  }
  const auth = await publisherAuthenticatedSession(request, env);
  if (auth.response) return auth.response;
  if (String(owner).toLowerCase() !== String(auth.session.github_login || "").toLowerCase()) {
    return json({ error: "You can only delete versions in your own namespace." }, 403, request, env);
  }

  let packageName;
  let versionName;
  try {
    packageName = decodeURIComponent(name);
    versionName = decodeURIComponent(version);
  } catch {
    return json({ error: "Invalid package or version identifier." }, 400, request, env);
  }

  const pkg = await env.pm.prepare(
    "SELECT id, owner, name FROM packages " +
    "WHERE lower(owner) = lower(?) AND lower(name) = lower(?) LIMIT 1"
  ).bind(auth.session.github_login, packageName).first();
  if (!pkg) return json({ error: "Package not found in your namespace." }, 404, request, env);

  const target = await env.pm.prepare(
    "SELECT id, version FROM versions WHERE package_id = ? AND version = ? LIMIT 1"
  ).bind(pkg.id, versionName).first();
  if (!target) return json({ error: "Package version not found." }, 404, request, env);

  const deletion = await env.pm.prepare(
    "DELETE FROM versions WHERE id = ? AND package_id = ? " +
    "AND (SELECT COUNT(*) FROM versions WHERE package_id = ?) > 1"
  ).bind(target.id, pkg.id, pkg.id).run();

  if (Number(deletion.meta?.changes || 0) === 0) {
    return json({
      error: "A package must keep at least one published version. Delete the package to remove its final version."
    }, 409, request, env);
  }

  return json({
    deleted: true,
    package: { owner: pkg.owner, name: pkg.name },
    version: target.version
  }, 200, request, env);
}

async function authMe(request, env) {
  if (!env.pm) return json({ error: "Account database is not configured." }, 503, request, env);
  try {
    const session = await currentSession(request, env.pm);
    return json({
      authenticated: Boolean(session),
      user: session ? publicUser(session) : null
    }, 200, request, env);
  } catch {
    return json({ error: "Account schema is not ready." }, 503, request, env);
  }
}

async function logout(request, env) {
  const origin = request.headers.get("Origin");
  if (origin !== appOrigin(env)) {
    return json({ error: "Invalid request origin." }, 403, request, env);
  }

  const token = cookieValue(request, SESSION_COOKIE);
  if (token && env.pm) {
    await env.pm.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await sha256(token)).run();
  }

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...corsHeaders(request, env),
    "Set-Cookie": cookie(SESSION_COOKIE, "", 0)
  });
  return new Response(JSON.stringify({ authenticated: false, user: null }), {
    status: 200,
    headers
  });
}

async function handleAuth(request, env, url) {
  if (url.pathname === "/auth/github" && request.method === "GET") {
    return startGithubLogin(env);
  }
  if (url.pathname === "/auth/github/callback" && request.method === "GET") {
    return githubCallback(request, env, url);
  }
  if (url.pathname === "/auth/me" && request.method === "GET") {
    return authMe(request, env);
  }
  if (url.pathname === "/auth/logout" && request.method === "POST") {
    return logout(request, env);
  }
  return json({ error: "Method not allowed." }, 405, request, env, {
    Allow: "GET, POST, OPTIONS"
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      const origin = request.headers.get("Origin");
      const requestedMethod = (request.headers.get("Access-Control-Request-Method") || "").toUpperCase();

      if (/^\/v1\/packages(?:\/|$)/.test(url.pathname) && requestedMethod === "GET") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Allow-Headers": "Accept",
            "Access-Control-Max-Age": "86400"
          }
        });
      }

      if (origin !== appOrigin(env)) {
        return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
      }
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(request, env),
          "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Accept, Content-Type",
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    if (url.pathname === "/publisher/github/install") {
      if (request.method !== "GET") return json({ error: "Method not allowed." }, 405, request, env, { Allow: "GET" });
      return publisherGithubInstall(request, env);
    }

    if (url.pathname === "/publisher/github/status") {
      if (request.method !== "GET") return json({ error: "Method not allowed." }, 405, request, env, { Allow: "GET" });
      return publisherGithubStatus(request, env);
    }

    if (url.pathname === "/publisher/github/setup") {
      if (request.method !== "GET") return json({ error: "Method not allowed." }, 405, request, env, { Allow: "GET" });
      return publisherGithubSetup(request, env, url);
    }

    if (url.pathname === "/webhooks/github/publisher") {
      if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, request, env, { Allow: "POST" });
      return publisherGithubWebhook(request, env);
    }

    if (url.pathname.startsWith("/auth/")) {
      return handleAuth(request, env, url);
    }

    if (url.pathname === "/health" && request.method === "GET") {
      const database = await checkDatabase(env.pm);
      const publisherDatabase = await checkPublisherDatabase(env.pm);
      return json({
        service: "afternoon-server",
        status: database === "ready" ? "ok" : "degraded",
        database,
        publisher_database: publisherDatabase
      }, database === "ready" ? 200 : 503, request, env);
    }

    if (url.pathname === "/v1/my/packages") {
      if (request.method !== "GET") return json({ error: "Method not allowed." }, 405, request, env, { Allow: "GET" });
      return publisherMyPackages(request, env);
    }

    if (url.pathname === "/v1/packages" && request.method === "POST") {
      return publisherCreatePackage(request, env);
    }

    const publisherVersionMatch = url.pathname.match(/^\/v1\/packages\/([^/]+)\/([^/]+)\/versions$/);
    if (publisherVersionMatch && request.method === "POST") {
      let publisherOwner;
      let publisherName;
      try {
        publisherOwner = decodeURIComponent(publisherVersionMatch[1]);
        publisherName = publisherVersionMatch[2];
      } catch {
        return json({ error: "Invalid package identifier." }, 400, request, env);
      }
      return publisherPublishVersion(request, env, publisherOwner, publisherName);
    }

    const publisherVersionDeleteMatch = url.pathname.match(/^\/v1\/packages\/([^/]+)\/([^/]+)\/versions\/([^/]+)$/);
    if (publisherVersionDeleteMatch && request.method === "DELETE") {
      let publisherOwner;
      try {
        publisherOwner = decodeURIComponent(publisherVersionDeleteMatch[1]);
      } catch {
        return json({ error: "Invalid package identifier." }, 400, request, env);
      }
      return publisherDeleteVersion(
        request,
        env,
        publisherOwner,
        publisherVersionDeleteMatch[2],
        publisherVersionDeleteMatch[3]
      );
    }

    const publisherPackageDeleteMatch = url.pathname.match(/^\/v1\/packages\/([^/]+)\/([^/]+)$/);
    if (publisherPackageDeleteMatch && request.method === "DELETE") {
      let publisherOwner;
      try {
        publisherOwner = decodeURIComponent(publisherPackageDeleteMatch[1]);
      } catch {
        return json({ error: "Invalid package identifier." }, 400, request, env);
      }
      return publisherDeletePackage(
        request,
        env,
        publisherOwner,
        publisherPackageDeleteMatch[2]
      );
    }

    if (!url.pathname.startsWith("/v1/")) return notFound(request, env);
    if (request.method !== "GET") {
      return json({ error: "Method not allowed." }, 405, request, env, {
        Allow: "GET, OPTIONS"
      });
    }

    if (!env.pm) {
      return json({ error: "Registry database is not configured." }, 503, request, env);
    }

    if (url.pathname === "/v1/packages") {
      const query = (url.searchParams.get("q") || "").trim().slice(0, 120);
      const rawLimit = Number.parseInt(url.searchParams.get("limit") || "30", 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 30;
      const search = "%" + query.replace(/[\\%_]/g, "\\$&") + "%";

      const statement = query
        ? env.pm.prepare(
            "SELECT p.id, p.owner, p.name, p.description, p.visibility, " +
            "p.tags, p.reviewed_at, p.verified_at, p.repository_url, " +
            "(SELECT v.version FROM versions v WHERE v.package_id = p.id " +
            "ORDER BY v.published_at DESC LIMIT 1) AS latest_version " +
            "FROM packages p WHERE p.visibility = 'public' " +
            "AND (p.name LIKE ? ESCAPE '\\' OR p.owner LIKE ? ESCAPE '\\' " +
            "OR p.description LIKE ? ESCAPE '\\') " +
            "ORDER BY CASE WHEN p.tags = '[]' AND p.reviewed_at IS NULL " +
            "AND p.verified_at IS NULL THEN 1 ELSE 0 END, p.name ASC LIMIT ?"
          ).bind(search, search, search, limit)
        : env.pm.prepare(
            "SELECT p.id, p.owner, p.name, p.description, p.visibility, " +
            "p.tags, p.reviewed_at, p.verified_at, p.repository_url, " +
            "(SELECT v.version FROM versions v WHERE v.package_id = p.id " +
            "ORDER BY v.published_at DESC LIMIT 1) AS latest_version " +
            "FROM packages p WHERE p.visibility = 'public' " +
            "ORDER BY CASE WHEN p.tags = '[]' AND p.reviewed_at IS NULL " +
            "AND p.verified_at IS NULL THEN 1 ELSE 0 END, p.name ASC LIMIT ?"
          ).bind(limit);

      const result = await statement.all();
      return json({ packages: (result.results || []).map(packageRecord) }, 200, request, env);
    }

    const match = url.pathname.match(/^\/v1\/packages\/([^/]+)\/([^/]+)$/);
    if (match) {
      let owner;
      let name;
      try {
        owner = decodeURIComponent(match[1]);
        name = decodeURIComponent(match[2]);
      } catch {
        return json({ error: "Invalid package identifier." }, 400, request, env);
      }

      const pkg = await env.pm.prepare(
        "SELECT id, owner, name, description, visibility, tags, repository_url, " +
        "reviewed_at, verified_at, created_at, updated_at FROM packages " +
        "WHERE owner = ? AND name = ? AND visibility = 'public' LIMIT 1"
      ).bind(owner, name).first();

      if (!pkg) return notFound(request, env);

      const versions = await env.pm.prepare(
        "SELECT version, entry_url, integrity, license, source_commit, signature, signature_key_id, published_at FROM versions " +
        "WHERE package_id = ? ORDER BY published_at DESC"
      ).bind(pkg.id).all();

      const versionRows = versions.results || [];
      return json({
        package: packageRecord(pkg),
        versions: versionRows,
        latest_version: versionRows[0] || null
      }, 200, request, env);
    }

    return notFound(request, env);
  }
};
