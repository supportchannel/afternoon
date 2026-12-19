<script setup>
import { onMounted, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { getHealth } from "../services/registry";

const query = ref("");
const router = useRouter();
const apiHealth = ref("checking");
const databaseHealth = ref("unknown");
const publisherDatabaseHealth = ref("unknown");

function search() {
  router.push({ path: "/packages", query: query.value.trim() ? { q: query.value.trim() } : {} });
}

onMounted(async () => {
  try {
    const health = await getHealth();
    apiHealth.value = health.status === "ok" ? "online" : "degraded";
    databaseHealth.value = health.database || "unknown";
    publisherDatabaseHealth.value = health.publisher_database || "unknown";
  } catch (cause) {
    apiHealth.value = cause?.status === 503 ? "degraded" : "offline";
    databaseHealth.value = cause?.details?.database || "unavailable";
    publisherDatabaseHealth.value = cause?.details?.publisher_database || "unavailable";
  }
});
</script>

<template>
  <div class="page-header" id="overview">
    <h1>Afternoon <small>JavaScript package registry</small></h1>
    <p class="lead">Publish JavaScript packages for interfaces, animations, visual experiences, libraries, and the software you build.</p>
  </div>

  <section class="well well-large">
    <h2>Find a JavaScript package</h2>
    <p>Search the registry by package ID or publisher. Packages can provide complete interfaces, components, animation systems, visual effects, frameworks, SDKs, utilities, and more.</p>
    <form class="form-search package-search" @submit.prevent="search">
      <div class="input-append">
        <input v-model="query" class="span8 search-query" type="search" placeholder="publisher/package" aria-label="Search packages">
        <button class="btn btn-primary" type="submit">Search</button>
      </div>
    </form>
    <p class="help-block">Package IDs use the <code>publisher/package</code> format. Have a package to share? <RouterLink to="/publish">Open Publish</RouterLink>.</p>
  </section>

  <div class="row-fluid">
    <section class="span8" id="package-model">
      <h2>Package model</h2>
      <table class="table table-bordered table-striped">
        <tbody>
          <tr><th>Package ID</th><td><code>publisher/package</code></td></tr>
          <tr><th>Metadata</th><td>Package name, publisher, versions, license, and source repository.</td></tr>
          <tr><th>Entry file</th><td>A publisher-hosted JavaScript entry point for the package and runtime it targets.</td></tr>
          <tr><th>Package source</th><td>Remains with the publisher's chosen hosting provider; Afternoon stores its registry metadata and version references.</td></tr>
        </tbody>
      </table>
    </section>

    <aside class="span4">
      <h2>Registry status</h2>
      <table class="table table-condensed">
        <tbody>
          <tr><th>Web application</th><td><span class="label label-info">In development</span></td></tr>
          <tr>
            <th>Registry API</th>
            <td>
              <span class="status-light api-status-light" :class="'status-light-' + (apiHealth === 'online' ? 'green' : apiHealth === 'checking' ? 'orange' : 'red')"></span>
              <span v-if="apiHealth === 'online'" class="label label-success">Online</span>
              <span v-else-if="apiHealth === 'checking'" class="label label-warning">Checking</span>
              <span v-else-if="apiHealth === 'degraded'" class="label label-warning">Degraded</span>
              <span v-else class="label label-important">Offline</span>
            </td>
          </tr>
          <tr>
            <th>D1 database</th>
            <td>
              <span v-if="databaseHealth === 'ready'" class="label label-success">Ready</span>
              <span v-else-if="databaseHealth === 'checking' || databaseHealth === 'unknown'" class="label">Checking</span>
              <span v-else class="label label-important">{{ databaseHealth }}</span>
            </td>
          </tr>
          <tr>
            <th>Publisher schema</th>
            <td>
              <span v-if="publisherDatabaseHealth === 'ready'" class="label label-success">Ready</span>
              <span v-else-if="publisherDatabaseHealth === 'unknown' || publisherDatabaseHealth === 'checking'" class="label">Checking</span>
              <span v-else class="label label-warning">{{ publisherDatabaseHealth }}</span>
            </td>
          </tr>
          <tr><th>Package loader</th><td><span class="label">Not published</span></td></tr>
        </tbody>
      </table>
      <p><RouterLink to="/docs/deployment">API deployment notes</RouterLink></p>
    </aside>
  </div>

  <section id="trust-model">
    <h2>Trust and visibility</h2>
    <table class="table table-striped">
      <thead><tr><th>Label</th><th>Meaning</th></tr></thead>
      <tbody>
        <tr><td><span class="label label-success">Public</span></td><td>An explicit package tag. Public visibility alone does not automatically add this tag.</td></tr>
        <tr><td><span class="label">Reviewed</span></td><td>The package has an operator review record.</td></tr>
        <tr><td><span class="label label-info">Verified</span></td><td>Afternoon Publisher confirmed access to the linked GitHub repository during publication.</td></tr>
      </tbody>
    </table>
    <p class="muted">A package may be publicly visible without any tags. Such packages appear at the bottom of the package list with an orange status light.</p>
  </section>
</template>
