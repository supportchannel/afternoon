const apiBase = (import.meta.env.VITE_API_BASE_URL || "https://afternoon-server.supportchannel.workers.dev").replace(/\/+$/, "");

export class RegistryUnavailableError extends Error {
  constructor(message = "The Afternoon Registry API is not configured.") {
    super(message);
    this.name = "RegistryUnavailableError";
  }
}

async function request(path) {
  if (!apiBase) throw new RegistryUnavailableError();

  const response = await fetch(`${apiBase}${path}`, {
    headers: { Accept: "application/json" },
    cache: "no-store"
  });

  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    const error = new Error(detail.error || `Registry request failed (${response.status}).`);
    error.status = response.status;
    error.details = detail;
    throw error;
  }
  return response.json();
}

export async function getHealth() {
  return request("/health");
}

export async function getPackages({ query = "", limit = 30 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (query.trim()) params.set("q", query.trim());
  const data = await request(`/v1/packages?${params.toString()}`);
  return Array.isArray(data.packages) ? data.packages : [];
}

export async function getPackage(owner, name) {
  return request(`/v1/packages/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
}

export function hasRegistryEndpoint() {
  return Boolean(apiBase);
}
