<script setup>
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { authStatus, currentUser, refreshCurrentUser, signOut } from "../services/auth";

const route = useRoute();
const router = useRouter();
const logoutError = ref("");
const signingOut = ref(false);

const notice = computed(() => {
  if (route.query.error === "github_not_configured") {
    return "GitHub sign-in is not configured yet.";
  }
  if (route.query.error === "account_schema_missing" || route.query.error === "account_setup_required") {
    return "The account database is not ready. Apply the account migration and deploy the Worker.";
  }
  if (route.query.error === "github_authorization_denied") {
    return "GitHub authorization was cancelled.";
  }
  if (route.query.error) {
    return "GitHub sign-in could not be completed. Please try again.";
  }
  if (route.query.publisher === "connected" && authStatus.value === "authenticated") {
    return "GitHub Publisher is connected. You can select its repositories from the Publish page.";
  }
  if (route.query.status === "signed_in" && authStatus.value === "authenticated") {
    return "You are signed in to Afternoon.";
  }
  return "";
});

onMounted(() => {
  refreshCurrentUser();
});

async function handleSignOut() {
  signingOut.value = true;
  logoutError.value = "";
  try {
    await signOut();
    await router.replace("/account");
  } catch (error) {
    logoutError.value = error.message || "Could not sign out.";
  } finally {
    signingOut.value = false;
  }
}

function createdDate(timestamp) {
  if (!timestamp) return "—";
  return new Date(timestamp * 1000).toLocaleDateString();
}
</script>

<template>
  <div class="page-header">
    <h1>Account <small>Afternoon identity</small></h1>
    <p class="lead">Your account for publishing and managing packages on Afternoon.</p>
  </div>

  <div v-if="notice" class="alert alert-info">{{ notice }}</div>
  <div v-if="logoutError" class="alert alert-error">{{ logoutError }}</div>

  <div v-if="authStatus === 'loading'" class="alert">
    Checking your account session…
  </div>

  <div v-else-if="authStatus === 'unavailable'" class="alert alert-error">
    The account service is unavailable. Please try again later.
    <button class="btn btn-small" type="button" @click="refreshCurrentUser">Retry</button>
  </div>

  <section v-else-if="authStatus === 'anonymous'" class="well well-large">
    <h2>Sign in to Afternoon</h2>
    <p>Continue with GitHub to create or access your Afternoon account. Your Afternoon account has its own internal ID and is not your GitHub account.</p>
    <a class="btn btn-primary" href="/api/auth/github">Continue with GitHub</a>
  </section>

  <div v-else-if="authStatus === 'authenticated' && currentUser" class="row-fluid">
    <section class="span8">
      <div class="row-fluid">
        <div class="span2">
          <img
            v-if="currentUser.avatar_url"
            class="account-avatar"
            :src="currentUser.avatar_url"
            alt=""
            width="48"
            height="48"
          >
        </div>
        <div class="span10">
          <h2>{{ currentUser.display_name }}</h2>
          <p>
            <a :href="'https://github.com/' + encodeURIComponent(currentUser.github_login)" target="_blank" rel="noreferrer">
              @{{ currentUser.github_login }}
            </a>
          </p>
        </div>
      </div>

      <h3>Account information</h3>
      <table class="table table-bordered">
        <tbody>
          <tr><th>Afternoon ID</th><td><code>{{ currentUser.id }}</code></td></tr>
          <tr><th>Connected account</th><td>GitHub · {{ currentUser.github_login }}</td></tr>
          <tr><th>Created</th><td>{{ createdDate(currentUser.created_at) }}</td></tr>
        </tbody>
      </table>

      <button class="btn" type="button" :disabled="signingOut" @click="handleSignOut">
        {{ signingOut ? "Signing out…" : "Sign out" }}
      </button>
    </section>

    <aside class="span4">
      <h3>Publisher</h3>
      <p>Your package namespace is <code>{{ currentUser.github_login }}</code>. Connect repositories and publish packages from the Publish application.</p>
      <RouterLink class="btn" to="/publish">Open Publish</RouterLink>
    </aside>
  </div>
</template>
