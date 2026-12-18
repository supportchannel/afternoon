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
  return ["public", "verified", "reviewed", "untagged"].includes(filter) ? filter : "all";
});

function packageTags(item) {
  return Array.isArray(item.tags) ? item.tags : [];
}

function packageLight(item) {
  if (item.status_light === "red") return "red";
  return packageTags(item).length ? "green" : "orange";
}

function tagClass(tag) {
  if (tag === "Public") return "label-success";
  if (tag === "Verified") return "label-info";
  if (tag === "Reviewed") return "";
  return "label-afternoon";
}

const visiblePackages = computed(() => {
  const filtered = packages.value.filter((item) => {
    const tags = packageTags(item);
    if (activeFilter.value === "public") return tags.includes("Public");
    if (activeFilter.value === "verified") return tags.includes("Verified");
    if (activeFilter.value === "reviewed") return tags.includes("Reviewed");
    if (activeFilter.value === "untagged") return tags.length === 0;
    return true;
  });

  return filtered.sort((left, right) => {
    const leftTags = packageTags(left);
    const rightTags = packageTags(right);
    if (leftTags.length === 0 && rightTags.length > 0) return 1;
    if (leftTags.length > 0 && rightTags.length === 0) return -1;
    const rank = (tags) => tags.includes("Verified") ? 0 : tags.includes("Reviewed") ? 1 : tags.includes("Public") ? 2 : 3;
    return rank(leftTags) - rank(rightTags);
  });
});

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
        <th class="status-light-cell">Light</th>
        <th>Package</th>
        <th>Description</th>
        <th>Latest version</th>
        <th>Tags</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="item in visiblePackages" :key="item.id || item.owner + '/' + item.name">
        <td class="status-light-cell">
          <span class="status-light" :class="'status-light-' + packageLight(item)" :title="packageLight(item)" :aria-label="packageLight(item)"></span>
        </td>
        <td><strong><RouterLink :to="`/packages/${item.owner}/${item.name}`">{{ item.owner }}/{{ item.name }}</RouterLink></strong></td>
        <td>{{ item.description || "No description provided." }}</td>
        <td><code>{{ item.latest_version || "—" }}</code></td>
        <td class="package-tags">
          <span v-for="tag in packageTags(item)" :key="tag" class="label" :class="tagClass(tag)">{{ tag }}</span>
        </td>
      </tr>
    </tbody>
  </table>
</template>
