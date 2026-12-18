const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept"
};

const knownTags = ["Public", "Reviewed", "Verified"];

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders,
      ...extraHeaders
    }
  });
}

function notFound() {
  return json({ error: "Not found." }, 404);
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

async function checkDatabase(db) {
  if (!db) return "not-bound";
  try {
    await db.prepare("SELECT tags FROM packages LIMIT 0").all();
    return "ready";
  } catch {
    return "schema-missing";
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== "GET") {
      return json({ error: "Method not allowed." }, 405, { Allow: "GET, OPTIONS" });
    }

    if (url.pathname === "/health") {
      const database = await checkDatabase(env.pm);
      return json({
        service: "afternoon-server",
        status: database === "ready" ? "ok" : "degraded",
        database
      }, database === "ready" ? 200 : 503);
    }

    if (!url.pathname.startsWith("/v1/")) return notFound();

    if (!env.pm) {
      return json({ error: "Registry database is not configured." }, 503);
    }

    if (url.pathname === "/v1/packages") {
      const query = (url.searchParams.get("q") || "").trim().slice(0, 120);
      const rawLimit = Number.parseInt(url.searchParams.get("limit") || "30", 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 30;
      const search = `%${query.replace(/[\\%_]/g, "\\$&")}%`;

      const statement = query
        ? env.pm.prepare(`
            SELECT p.id, p.owner, p.name, p.description, p.visibility,
                   p.tags, p.reviewed_at, p.verified_at, p.repository_url,
                   (SELECT v.version FROM versions v
                    WHERE v.package_id = p.id
                    ORDER BY v.published_at DESC LIMIT 1) AS latest_version
            FROM packages p
            WHERE p.visibility = 'public'
              AND (p.name LIKE ? ESCAPE '\\' OR p.owner LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\')
            ORDER BY CASE
              WHEN p.tags = '[]' AND p.reviewed_at IS NULL AND p.verified_at IS NULL THEN 1
              ELSE 0
            END, p.name ASC
            LIMIT ?
          `).bind(search, search, search, limit)
        : env.pm.prepare(`
            SELECT p.id, p.owner, p.name, p.description, p.visibility,
                   p.tags, p.reviewed_at, p.verified_at, p.repository_url,
                   (SELECT v.version FROM versions v
                    WHERE v.package_id = p.id
                    ORDER BY v.published_at DESC LIMIT 1) AS latest_version
            FROM packages p
            WHERE p.visibility = 'public'
            ORDER BY CASE
              WHEN p.tags = '[]' AND p.reviewed_at IS NULL AND p.verified_at IS NULL THEN 1
              ELSE 0
            END, p.name ASC
            LIMIT ?
          `).bind(limit);

      const result = await statement.all();
      return json({ packages: (result.results || []).map(packageRecord) });
    }

    const match = url.pathname.match(/^\/v1\/packages\/([^/]+)\/([^/]+)$/);
    if (match) {
      let owner;
      let name;
      try {
        owner = decodeURIComponent(match[1]);
        name = decodeURIComponent(match[2]);
      } catch {
        return json({ error: "Invalid package identifier." }, 400);
      }

      const pkg = await env.pm.prepare(`
        SELECT id, owner, name, description, visibility, tags, repository_url,
               reviewed_at, verified_at, created_at, updated_at
        FROM packages
        WHERE owner = ? AND name = ? AND visibility = 'public'
        LIMIT 1
      `).bind(owner, name).first();

      if (!pkg) return notFound();

      const versions = await env.pm.prepare(`
        SELECT version, entry_url, integrity, license, published_at
        FROM versions
        WHERE package_id = ?
        ORDER BY published_at DESC
      `).bind(pkg.id).all();

      const versionRows = versions.results || [];
      return json({
        package: packageRecord(pkg),
        versions: versionRows,
        latest_version: versionRows[0] || null
      });
    }

    return notFound();
  }
};
