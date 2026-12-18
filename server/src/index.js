const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept"
};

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
      return json({
        service: "afternoon-server",
        status: "ok",
        database: env.pm ? "bound" : "not-bound"
      });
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
                   p.reviewed_at, p.verified_at, p.repository_url,
                   (SELECT v.version FROM versions v
                    WHERE v.package_id = p.id
                    ORDER BY v.published_at DESC LIMIT 1) AS latest_version
            FROM packages p
            WHERE p.visibility = 'public'
              AND (p.name LIKE ? ESCAPE '\\' OR p.owner LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\')
            ORDER BY p.name ASC
            LIMIT ?
          `).bind(search, search, search, limit)
        : env.pm.prepare(`
            SELECT p.id, p.owner, p.name, p.description, p.visibility,
                   p.reviewed_at, p.verified_at, p.repository_url,
                   (SELECT v.version FROM versions v
                    WHERE v.package_id = p.id
                    ORDER BY v.published_at DESC LIMIT 1) AS latest_version
            FROM packages p
            WHERE p.visibility = 'public'
            ORDER BY p.name ASC
            LIMIT ?
          `).bind(limit);

      const result = await statement.all();
      return json({ packages: result.results || [] });
    }

    const match = url.pathname.match(/^\/v1\/packages\/([^/]+)\/([^/]+)$/);
    if (match) {
      const owner = decodeURIComponent(match[1]);
      const name = decodeURIComponent(match[2]);

      const pkg = await env.pm.prepare(`
        SELECT id, owner, name, description, visibility, repository_url,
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

      return json({
        package: pkg,
        versions: versions.results || [],
        latest_version: (versions.results || [])[0] || null
      });
    }

    return notFound();
  }
};
