const apiBase = "/api";

export class RegistryUnavailableError extends Error {
  constructor(message = "The Afternoon Registry API is not configured.") {
    super(message);
    this.name = "RegistryUnavailableError";
  }
}

async function request(path, options = {}) {
  if (!apiBase) throw new RegistryUnavailableError();

  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.headers || {})
    },
    credentials: "same-origin",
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


export async function getPublisherStatus() {
  return request("/publisher/github/status");
}

export async function getMyPackages() {
  const data = await request("/v1/my/packages");
  return Array.isArray(data.packages) ? data.packages : [];
}

export async function createPackage(payload) {
  return request("/v1/packages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

export async function publishPackageVersion(owner, name, payload) {
  const path = `/v1/packages/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/versions`;
  return request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

export async function deletePackage(owner, name) {
  const path = `/v1/packages/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  return request(path, { method: "DELETE" });
}

export async function deletePackageVersion(owner, name, version) {
  const path = `/v1/packages/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/versions/${encodeURIComponent(version)}`;
  return request(path, { method: "DELETE" });
}

export function hasRegistryEndpoint() {
  return Boolean(apiBase);
}
