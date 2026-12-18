const WORKER_ORIGIN = "https://afternoon-server.supportchannel.workers.dev";

export async function onRequest(context) {
  const incoming = new URL(context.request.url);
  const upstream = new URL(WORKER_ORIGIN);
  upstream.pathname = incoming.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
  upstream.search = incoming.search;

  const forwardedRequest = new Request(upstream.toString(), context.request);
  return fetch(forwardedRequest, { redirect: "manual" });
}
