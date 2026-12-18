import { ref } from "vue";

const API_BASE = "/api";

export const currentUser = ref(null);
export const authStatus = ref("loading");

let pendingRefresh = null;

export function refreshCurrentUser() {
  if (pendingRefresh) return pendingRefresh;

  pendingRefresh = (async () => {
    authStatus.value = "loading";
    try {
      const response = await fetch(API_BASE + "/auth/me", {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store"
      });

      if (!response.ok) {
        throw new Error("The account service is currently unavailable.");
      }

      const data = await response.json();
      currentUser.value = data.authenticated ? data.user : null;
      authStatus.value = data.authenticated ? "authenticated" : "anonymous";
      return currentUser.value;
    } catch (error) {
      currentUser.value = null;
      authStatus.value = "unavailable";
      return null;
    } finally {
      pendingRefresh = null;
    }
  })();

  return pendingRefresh;
}

export async function signOut() {
  const response = await fetch(API_BASE + "/auth/logout", {
    method: "POST",
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store"
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Could not sign out.");
  }

  currentUser.value = null;
  authStatus.value = "anonymous";
}
