<script setup>
import { computed } from "vue";
import { useRoute } from "vue-router";

const route = useRoute();
const active = computed(() => route.params.section || "overview");
</script>

<template>
  <div class="page-header">
    <h1>Documentation <small>Afternoon registry</small></h1>
  </div>

  <article class="docs-content">
    <template v-if="active === 'browser'">
      <h2>Planned browser usage</h2>
      <p>The intended API is a small browser loader. The loader is not published yet, so this is an interface proposal rather than runnable code.</p>
      <pre><code>&lt;script src="https://afternoon-e9j.pages.dev/afternoon.js"&gt;&lt;/script&gt;
&lt;script&gt;
  afternoon.load("publisher/package");
&lt;/script&gt;</code></pre>
    </template>

    <template v-else-if="active === 'packages'">
      <h2>Package model</h2>
      <p>Package identifiers use <code>publisher/package</code>. Afternoon stores package metadata and references to external JavaScript files; it does not host package source files itself.</p>
      <h3>Visibility and tags</h3>
      <table class="table table-striped table-bordered">
        <tbody>
          <tr><th>Visibility</th><td>Controls whether the package is public in the registry. Visibility does not automatically create a tag.</td></tr>
          <tr><th>Public</th><td>An explicit tag. A public package can remain untagged until a tag is assigned.</td></tr>
          <tr><th>Reviewed</th><td>Indicates that an operator review record exists.</td></tr>
          <tr><th>Verified</th><td>Indicates that the publisher currently has write permission to the linked GitHub repository.</td></tr>
        </tbody>
      </table>
      <h3>Status lights</h3>
      <table class="table table-condensed">
        <tbody>
          <tr><th>Green</th><td>At least one tag is present.</td></tr>
          <tr><th>Orange</th><td>No tags have been assigned. The package is not necessarily erroneous.</td></tr>
          <tr><th>Red</th><td>An error state.</td></tr>
        </tbody>
      </table>
    </template>

    <template v-else-if="active === 'deployment'">
      <h2>Monorepo deployment</h2>
      <p>The web application and Worker API live in separate root directories.</p>
      <pre><code>/
├── web/      # Cloudflare Pages root
└── server/   # Cloudflare Worker root</code></pre>
      <p>For Pages, set the root directory to <code>web</code>, build command to <code>npm run build</code>, and output directory to <code>dist</code>. Deploy the Worker from <code>server</code> with Wrangler.</p>
      <p>Apply pending D1 migrations with <code>npm run db:migrate:remote</code> from the <code>server/</code> directory before deploying a Worker version that expects the new schema.</p>
    </template>

    <template v-else>
      <h2>About Afternoon</h2>
      <p>Afternoon is a JavaScript-only package manager, but not dependent on Node.js at runtime. It is designed around a registry that discovers and resolves externally hosted JavaScript packages.</p>
      <h3>Current implementation</h3>
      <p>The web interface, Worker API, and database schema are being developed independently. Package publishing and the browser loader are not available yet.</p>
      <h3>Package identifiers</h3>
      <p>Every package uses the <code>publisher/package</code> format.</p>
    </template>
  </article>
</template>
