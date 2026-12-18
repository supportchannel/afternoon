<script setup>
import { computed, onMounted, ref } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { getPackages, hasRegistryEndpoint, RegistryUnavailableError } from "../services/registry";

const route = useRoute();
const query = ref(typeof route.query.q === "string" ? route.query.q : "");
const packages = ref([]);
const state = ref(hasRegistryEndpoint() ? "loading" : "unconfigured");
const error = ref("");

const activeFilter = computed(() => {
  const filter = route.query.filter;
  return ["verified", "reviewed", "untagged"].includes(filter) ? filter : "all";
});

const visiblePackages = computed(() => packages.value.filter((item) => {
  if (activeFilter.value === "verified") return Boolean(item.verified_at);
  if (activeFilter.value === "reviewed") return Boolean(item.reviewed_at);
  if (activeFilter.value === "untagged") return !item.reviewed_at && !item.verified_at;
  return true;
}));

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
  <div class="page-header">
    <h1>Packages <small>Browse the public registry</small></h1>
  </div>

  <form class="form-search package-search well well-small" @submit.prevent="search">
    <div class="input-append">
      <input v-model="query" class="span8 search-query" type="search" placeholder="Package name or publisher" aria-label="Search package name or publisher">
      <button class="btn btn-primary" type="submit">Search</button>
    </div>
  </form>

  <div v-if="state === 'unconfigured'" class="alert alert-info">
    <strong>Registry API is not connected.</strong>
    <p>The package explorer has no registry endpoint configured yet. No sample packages are presented as real registry data.</p>
    <RouterLink to="/docs/deployment">Read the API setup notes</RouterLink>
  </div>
  <div v-else-if="state === 'loading'" class="alert">Loading packages…</div>
  <div v-else-if="state === 'error'" class="alert alert-error">
    <strong>Could not load packages.</strong>
    <p>{{ error }}</p>
    <button class="btn" type="button" @click="search">Try again</button>
  </div>
  <div v-else-if="visiblePackages.length === 0" class="alert alert-info">No packages found for this view.</div>

  <table v-else class="table table-striped table-hover table-bordered">
    <thead>
      <tr>
        <th>Package</th>
        <th>Description</th>
        <th>Latest version</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="item in visiblePackages" :key="item.id || item.owner + '/' + item.name">
        <td><strong><RouterLink :to="`/packages/${item.owner}/${item.name}`">{{ item.owner }}/{{ item.name }}</RouterLink></strong></td>
        <td>{{ item.description || "No description provided." }}</td>
        <td><code>{{ item.latest_version || "—" }}</code></td>
        <td>
          <span v-if="item.visibility === 'public'" class="label label-success">Public</span>
          <span v-if="item.reviewed_at" class="label">Reviewed</span>
          <span v-if="item.verified_at" class="label label-info">Verified</span>
          <span v-if="!item.reviewed_at && !item.verified_at" class="package-untagged" title="No tags assigned" aria-label="No review or verification tags">●</span>
        </td>
      </tr>
    </tbody>
  </table>
</template>
