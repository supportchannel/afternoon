<script setup>
import { onMounted, ref, watch } from "vue";
import { useRoute, RouterLink } from "vue-router";
import { getPackage, hasRegistryEndpoint, RegistryUnavailableError } from "../services/registry";

const route = useRoute();
const result = ref(null);
const state = ref(hasRegistryEndpoint() ? "loading" : "unconfigured");
const error = ref("");

async function load() {
  result.value = null;
  error.value = "";
  if (!hasRegistryEndpoint()) {
    state.value = "unconfigured";
    return;
  }
  state.value = "loading";
  try {
    result.value = await getPackage(route.params.owner, route.params.name);
    state.value = "ready";
  } catch (cause) {
    state.value = cause instanceof RegistryUnavailableError ? "unconfigured" : "error";
    error.value = cause.message;
  }
}

onMounted(load);
watch(() => [route.params.owner, route.params.name], load);
</script>

<template>
  <div class="breadcrumb-line"><RouterLink to="/packages">Packages</RouterLink><span>/</span>{{ route.params.owner }}/{{ route.params.name }}</div>
  <div v-if="state === 'unconfigured'" class="empty-state"><h2>Registry API is not connected.</h2><p>Package details will appear here when the Afternoon API is configured.</p></div>
  <div v-else-if="state === 'loading'" class="empty-state"><h2>Loading package…</h2></div>
  <div v-else-if="state === 'error'" class="empty-state error-state"><h2>Package unavailable.</h2><p>{{ error }}</p></div>
  <template v-else-if="result">
    <section class="package-header">
      <p class="eyebrow">Package</p>
      <h1>{{ result.package.owner }}/{{ result.package.name }}</h1>
      <p class="lead-copy">{{ result.package.description || "No description provided." }}</p>
      <div class="tag-list">
        <span v-if="result.package.visibility === 'public'" class="package-tag tag-public">Public</span>
        <span v-if="result.package.reviewed_at" class="package-tag">Reviewed</span>
        <span v-if="result.package.verified_at" class="package-tag">Verified</span>
      </div>
    </section>
    <section class="detail-grid">
      <div class="detail-main"><h2>Versions</h2><div v-if="!result.versions?.length" class="muted-copy">No published versions.</div><div v-for="version in result.versions || []" :key="version.version" class="version-row"><strong>{{ version.version }}</strong><span>{{ version.license || "License not specified" }}</span></div></div>
      <aside class="detail-side"><h2>Package information</h2><dl class="status-list"><div><dt>Publisher</dt><dd>{{ result.package.owner }}</dd></div><div><dt>License</dt><dd>{{ result.latest_version?.license || "Not specified" }}</dd></div><div><dt>Repository</dt><dd><a v-if="result.package.repository_url" :href="result.package.repository_url" target="_blank" rel="noreferrer">Open ↗</a><span v-else>Not provided</span></dd></div></dl></aside>
    </section>
  </template>
</template>
