<script setup>
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";

const route = useRoute();
const active = computed(() => route.params.section || "overview");
</script>

<template>
  <div class="page-header">
    <h1>Documentation</h1>
  </div>

  <div class="row-fluid">
    <aside class="span3 bs-docs-sidebar" aria-label="Documentation navigation">
      <ul class="nav nav-list bs-docs-sidenav">
        <li :class="{ active: active === 'overview' }">
          <RouterLink to="/docs"><i class="icon-chevron-right"></i>Overview</RouterLink>
        </li>
        <li :class="{ active: active === 'browser' }">
          <RouterLink to="/docs/browser"><i class="icon-chevron-right"></i>Browser usage</RouterLink>
        </li>
        <li :class="{ active: active === 'packages' }">
          <RouterLink to="/docs/packages"><i class="icon-chevron-right"></i>Package model</RouterLink>
        </li>
        <li :class="{ active: active === 'deployment' }">
          <RouterLink to="/docs/deployment"><i class="icon-chevron-right"></i>Deployment</RouterLink>
        </li>
      </ul>
    </aside>

    <article class="span9">
      <template v-if="active === 'browser'">
        <h2>Planned browser usage</h2>
        <p>The intended API is a small browser loader. The loader is not published yet, so this is an interface proposal rather than runnable code.</p>
        <pre><code>&lt;script src="https://afternoonjs.pages.dev/afternoon.js"&gt;&lt;/script&gt;
&lt;script&gt;
  afternoon.load("publisher/package");
&lt;/script&gt;</code></pre>
      </template>
      <template v-else-if="active === 'packages'">
        <h2>Package model</h2>
        <p>Package identifiers use <code>publisher/package</code>. Afternoon stores package metadata and references to external JavaScript files; it does not host package source files itself.</p>
        <h3>Trust and visibility</h3>
        <p><strong>Public</strong> describes visibility. <strong>Reviewed</strong> records an operator review. <strong>Verified</strong> reflects the publisher's current GitHub repository write permission. These are separate properties.</p>
      </template>
      <template v-else-if="active === 'deployment'">
        <h2>Monorepo deployment</h2>
        <p>The web application and Worker API live in separate root directories.</p>
        <pre><code>/
├── web/      # Cloudflare Pages root
└── server/   # Cloudflare Worker root</code></pre>
        <p>For Pages, set the root directory to <code>web</code>, build command to <code>npm run build</code>, and output directory to <code>dist</code>. Deploy the Worker from <code>server</code> with Wrangler.</p>
      </template>
      <template v-else>
        <h2>About Afternoon</h2>
        <p>Afternoon is a JavaScript-only package manager, but not dependent on Node.js. It is designed around a registry that discovers and resolves externally hosted JavaScript packages.</p>
        <h3>Project status</h3>
        <p>The frontend, Worker API, and database schema are being developed independently. The current site does not imply that package publishing or loading is already available.</p>
      </template>
    </article>
  </div>
</template>
