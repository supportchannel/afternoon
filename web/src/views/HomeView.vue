<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";

const query = ref("");
const router = useRouter();

function search() {
  router.push({ path: "/packages", query: query.value.trim() ? { q: query.value.trim() } : {} });
}
</script>

<template>
  <div class="page-header">
    <h1>Afternoon <small>JavaScript package registry</small></h1>
  </div>

  <div class="row-fluid">
    <section class="span8">
      <h2>Find a package</h2>
      <p>Afternoon indexes externally hosted JavaScript packages and resolves their entry files. Package files remain on the host selected by their publisher.</p>
      <form class="form-search" @submit.prevent="search">
        <div class="input-append">
          <input v-model="query" class="span7 search-query" type="search" placeholder="Package or publisher" aria-label="Search packages">
          <button class="btn" type="submit">Search</button>
        </div>
      </form>
      <p class="help-block">Package IDs use the <code>publisher/package</code> format.</p>

      <h3>Package model</h3>
      <dl>
        <dt>Discover</dt>
        <dd>Search package metadata, versions, and publisher information.</dd>
        <dt>Reference</dt>
        <dd>Package records point to JavaScript files hosted outside Afternoon.</dd>
        <dt>Resolve</dt>
        <dd>The browser loader resolves a package ID to its registered entry file.</dd>
      </dl>
    </section>

    <aside class="span4">
      <h3>Registry status</h3>
      <table class="table table-condensed">
        <tbody>
          <tr><th>Web application</th><td>In development</td></tr>
          <tr><th>Registry API</th><td>Not connected</td></tr>
          <tr><th>Package loader</th><td>Not published</td></tr>
        </tbody>
      </table>
      <p><RouterLink to="/docs">Read the documentation</RouterLink></p>
    </aside>
  </div>
</template>
