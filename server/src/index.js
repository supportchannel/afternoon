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

function corsHeaders(request, env) {
  const headers = {};
  const origin = request.headers.get("Origin");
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
    "i.provider_username AS github_login " +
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
      if (origin !== appOrigin(env)) {
        return new Response(null, { status: 403, headers: { "Cache-Control": "no-store" } });
      }
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(request, env),
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Accept, Content-Type",
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    if (url.pathname.startsWith("/auth/")) {
      return handleAuth(request, env, url);
    }

    if (url.pathname === "/health" && request.method === "GET") {
      const database = await checkDatabase(env.pm);
      return json({
        service: "afternoon-server",
        status: database === "ready" ? "ok" : "degraded",
        database
      }, database === "ready" ? 200 : 503, request, env);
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
        "SELECT version, entry_url, integrity, license, published_at FROM versions " +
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
