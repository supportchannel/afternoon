<script setup>
import { ref } from "vue";
import { RouterLink, useRouter } from "vue-router";

const query = ref("");
const router = useRouter();

function search() {
  router.push({ path: "/packages", query: query.value.trim() ? { q: query.value.trim() } : {} });
}
</script>

<template>
  <div class="page-header" id="overview">
    <h1>Afternoon <small>JavaScript package registry</small></h1>
    <p class="lead">Discover package metadata and resolve JavaScript entry files hosted by their publishers.</p>
  </div>

  <section class="well well-large">
    <h2>Find a package</h2>
    <p>Search by package ID or publisher.</p>
    <form class="form-search package-search" @submit.prevent="search">
      <div class="input-append">
        <input v-model="query" class="span8 search-query" type="search" placeholder="publisher/package" aria-label="Search packages">
        <button class="btn btn-primary" type="submit">Search</button>
      </div>
    </form>
    <p class="help-block">Package IDs use the <code>publisher/package</code> format.</p>
  </section>

  <div class="row-fluid">
    <section class="span8" id="package-model">
      <h2>Package model</h2>
      <table class="table table-bordered table-striped">
        <tbody>
          <tr>
            <th>Package ID</th>
            <td><code>publisher/package</code></td>
          </tr>
          <tr>
            <th>Metadata</th>
            <td>Package name, publisher, versions, license, and source repository.</td>
          </tr>
          <tr>
            <th>Entry file</th>
            <td>A URL to a JavaScript file hosted outside Afternoon.</td>
          </tr>
          <tr>
            <th>Package source</th>
            <td>Remains with the publisher's chosen hosting provider.</td>
          </tr>
        </tbody>
      </table>
    </section>

    <aside class="span4">
      <h2>Registry status</h2>
      <table class="table table-condensed">
        <tbody>
          <tr><th>Web application</th><td><span class="label label-info">In development</span></td></tr>
          <tr><th>Registry API</th><td><span class="label label-success">Endpoint configured</span></td></tr>
          <tr><th>Package loader</th><td><span class="label">Not published</span></td></tr>
        </tbody>
      </table>
      <p><RouterLink to="/docs/deployment">API deployment notes</RouterLink></p>
    </aside>
  </div>

  <section id="trust-model">
    <h2>Trust and visibility</h2>
    <table class="table table-striped">
      <thead>
        <tr><th>Label</th><th>Meaning</th></tr>
      </thead>
      <tbody>
        <tr><td><span class="label label-success">Public</span></td><td>The package is publicly visible in the registry.</td></tr>
        <tr><td><span class="label">Reviewed</span></td><td>The package has an operator review record.</td></tr>
        <tr><td><span class="label label-info">Verified</span></td><td>The publisher currently has write permission to the linked GitHub repository.</td></tr>
      </tbody>
    </table>
    <p class="muted">Public visibility, operator review, and publisher verification are separate properties.</p>
  </section>
</template>
