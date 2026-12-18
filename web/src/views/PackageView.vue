<script setup>
import { onMounted, ref, watch } from "vue";
import { useRoute, RouterLink } from "vue-router";
import { getPackage, hasRegistryEndpoint, RegistryUnavailableError } from "../services/registry";

const route = useRoute();
const result = ref(null);
const state = ref(hasRegistryEndpoint() ? "loading" : "unconfigured");
const error = ref("");

function packageLight(pkg) {
  if (pkg?.status_light === "red") return "red";
  return Array.isArray(pkg?.tags) && pkg.tags.length ? "green" : "orange";
}

function tagClass(tag) {
  if (tag === "Public") return "label-success";
  if (tag === "Verified") return "label-info";
  if (tag === "Reviewed") return "";
  return "label-afternoon";
}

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
  <ul class="breadcrumb">
    <li><RouterLink to="/packages">Packages</RouterLink> <span class="divider">/</span></li>
    <li class="active">{{ route.params.owner }}/{{ route.params.name }}</li>
  </ul>

  <div class="page-header" id="package-overview">
    <h1>
      <span class="status-light" :class="'status-light-' + packageLight(result?.package)" aria-hidden="true"></span>
      {{ route.params.owner }}/{{ route.params.name }}
    </h1>
    <p v-if="result?.package.description">{{ result.package.description }}</p>
    <p v-if="result" class="package-tags">
      <span v-for="tag in result.package.tags || []" :key="tag" class="label" :class="tagClass(tag)">{{ tag }}</span>
    </p>
  </div>

  <div v-if="state === 'unconfigured'" id="package-versions" class="alert alert-info">
    <strong>Registry API is not connected.</strong>
    <p>Package details will appear here when the Afternoon API is configured.</p>
  </div>
  <div v-else-if="state === 'loading'" id="package-versions" class="alert">Loading package…</div>
  <div v-else-if="state === 'error'" id="package-versions" class="alert alert-error">
    <strong>Package unavailable.</strong>
    <p>{{ error }}</p>
  </div>

  <template v-else-if="result">
    <div class="row-fluid">
      <section class="span8" id="package-versions">
        <h2>Versions</h2>
        <p v-if="!result.versions?.length" class="muted">No published versions.</p>
        <table v-else class="table table-striped table-bordered">
          <thead><tr><th>Version</th><th>License</th><th>Published</th></tr></thead>
          <tbody>
            <tr v-for="version in result.versions" :key="version.version">
              <td><code>{{ version.version }}</code></td>
              <td>{{ version.license || "Not specified" }}</td>
              <td>{{ version.published_at || "—" }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <aside class="span4">
        <div class="well">
          <h3>Package information</h3>
          <dl>
            <dt>Publisher</dt><dd>{{ result.package.owner }}</dd>
            <dt>License</dt><dd>{{ result.latest_version?.license || "Not specified" }}</dd>
            <dt>Repository</dt>
            <dd><a v-if="result.package.repository_url" :href="result.package.repository_url" target="_blank" rel="noreferrer">Open repository</a><span v-else>Not provided</span></dd>
          </dl>
        </div>
      </aside>
    </div>
  </template>
</template>
