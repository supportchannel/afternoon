<script setup>
import { onMounted, ref } from "vue";
import { useRoute, RouterLink } from "vue-router";
import { getPackages, hasRegistryEndpoint, RegistryUnavailableError } from "../services/registry";

const route = useRoute();
const query = ref(typeof route.query.q === "string" ? route.query.q : "");
const packages = ref([]);
const state = ref(hasRegistryEndpoint() ? "loading" : "unconfigured");
const error = ref("");

async function search() {
  error.value = "";
  state.value = "loading";
  try {
    packages.value = await getPackages({ query: query.value });
    state.value = "ready";
  } catch (cause) {
    state.value = cause instanceof RegistryUnavailableError ? "unconfigured" : "error";
    error.value = cause.message;
  }
}

onMounted(() => {
  if (hasRegistryEndpoint()) search();
});
</script>

<template>
  <section class="page-heading">
    <p class="eyebrow">Registry</p>
    <h1>Packages</h1>
    <p>Browse packages registered with Afternoon.</p>
  </section>

  <form class="explorer-search" @submit.prevent="search">
    <input v-model="query" class="search-input" type="search" placeholder="Search package name or publisher" aria-label="Search package name or publisher">
    <button class="btn btn-primary" type="submit">Search</button>
  </form>

  <div v-if="state === 'unconfigured'" class="empty-state">
    <span class="empty-symbol">—</span>
    <h2>Registry API is not connected.</h2>
    <p>The package explorer is ready to use, but it has no registry endpoint configured yet. No sample packages are shown as real registry data.</p>
    <RouterLink to="/docs">Read the API setup notes →</RouterLink>
  </div>

  <div v-else-if="state === 'loading'" class="empty-state"><h2>Loading packages…</h2></div>
  <div v-else-if="state === 'error'" class="empty-state error-state"><h2>Could not load packages.</h2><p>{{ error }}</p><button class="btn" @click="search">Try again</button></div>
  <div v-else-if="packages.length === 0" class="empty-state"><h2>No packages found.</h2><p>Try a different search term.</p></div>

  <div v-else class="package-list">
    <article v-for="item in packages" :key="item.id || item.owner + '/' + item.name" class="package-row">
      <div class="package-main">
        <RouterLink class="package-name" :to="`/packages/${item.owner}/${item.name}`">{{ item.owner }}/{{ item.name }}</RouterLink>
        <p>{{ item.description || "No description provided." }}</p>
        <div class="tag-list">
          <span v-if="item.visibility === 'public'" class="package-tag tag-public">Public</span>
          <span v-if="item.reviewed_at" class="package-tag">Reviewed</span>
          <span v-if="item.verified_at" class="package-tag">Verified</span>
        </div>
      </div>
      <span class="package-version">{{ item.latest_version || "—" }}</span>
    </article>
  </div>
</template>
