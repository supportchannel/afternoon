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
  <section class="registry-intro">
    <p class="eyebrow">JavaScript package registry</p>
    <h1>Find the package.<br>Keep control of the files.</h1>
    <p class="lead-copy">Afternoon indexes externally hosted JavaScript packages and resolves their entry files. Your package files stay on the host you choose.</p>
    <form class="registry-search" @submit.prevent="search">
      <label class="sr-only" for="home-search">Search packages</label>
      <input id="home-search" v-model="query" class="search-input" type="search" placeholder="Search packages, publishers, or keywords">
      <button class="btn btn-primary search-button" type="submit">Search packages</button>
    </form>
    <div class="search-footnote">Package IDs use the <code>publisher/package</code> format.</div>
  </section>

  <section class="home-columns">
    <div class="home-column">
      <div class="section-title-row">
        <h2>Registry model</h2>
        <span class="small-label">How it works</span>
      </div>
      <div class="model-list">
        <article class="model-row">
          <span class="model-index">01</span>
          <div><h3>Discover</h3><p>Search a central index of package metadata, versions, and publisher information.</p></div>
        </article>
        <article class="model-row">
          <span class="model-index">02</span>
          <div><h3>Reference</h3><p>Package records point to JavaScript files hosted outside the Afternoon registry.</p></div>
        </article>
        <article class="model-row">
          <span class="model-index">03</span>
          <div><h3>Resolve</h3><p>The browser loader resolves a package ID to its registered entry file.</p></div>
        </article>
      </div>
    </div>

    <aside class="registry-panel">
      <div class="panel-heading"><h2>Registry status</h2><span class="status-dot status-pending"></span></div>
      <p class="panel-status">Under development</p>
      <dl class="status-list">
        <div><dt>Web application</dt><dd>In development</dd></div>
        <div><dt>Registry API</dt><dd>Not connected</dd></div>
        <div><dt>Package loader</dt><dd>Not published</dd></div>
      </dl>
      <RouterLink class="panel-link" to="/docs">Read the project documentation →</RouterLink>
    </aside>
  </section>

  <section class="callout-line">
    <div><h2>Packages are references, not uploads.</h2><p>Afternoon stores package metadata and external file locations. It is not intended to mirror package files.</p></div>
    <RouterLink to="/docs">Understand the model <span aria-hidden="true">→</span></RouterLink>
  </section>
</template>
