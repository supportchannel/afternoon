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
      <h2>Browser package loader</h2>
      <p>Load the browser runtime once, then use <code>afternoon.load()</code> to resolve and import a published ES module. The loader uses the public Afternoon Registry API and does not require Node.js.</p>
      <pre><code>&lt;script src="https://afternoon.devs.surf/afternoon.js"&gt;&lt;/script&gt;
&lt;script&gt;
  (async () =&gt; {
    const module = await afternoon.load("publisher/package@1.0.0");
    console.log(module);
  })().catch(console.error);
&lt;/script&gt;</code></pre>
      <h3>Loading the test package</h3>
      <pre><code>const { default: greet } = await afternoon.load("critical-dummy/testpackage1@1.0.0");
console.log(greet("Afternoon")); // Hello, Afternoon!</code></pre>
      <h3>Loader methods</h3>
      <table class="table table-striped table-bordered">
        <tbody>
          <tr><th><code>afternoon.load(id, options?)</code></th><td>Resolve a package version and dynamically import its JavaScript module. Returns the module namespace.</td></tr>
          <tr><th><code>afternoon.resolve(id, options?)</code></th><td>Return package metadata, the selected version, and its HTTPS entry URL without importing it.</td></tr>
          <tr><th><code>afternoon.configure({ registry })</code></th><td>Change the Registry API base URL, for example when testing a separate registry deployment.</td></tr>
          <tr><th><code>afternoon.clearCache()</code></th><td>Clear the loader's metadata and module-promise caches.</td></tr>
        </tbody>
      </table>
      <p>Use <code>publisher/package</code> to load the latest published version, or append an exact version such as <code>@1.0.0</code>. You can also pass an exact version with <code>{ version: "1.0.0" }</code>.</p>
      <h3>Package requirements and trust</h3>
      <ul>
        <li>The package entry must be an HTTPS-hosted browser-compatible ES module. The host must allow cross-origin requests.</li>
        <li>Without an integrity value, the loader imports the entry URL directly. The browser resolves the module's own imports normally.</li>
        <li>When a version has a Subresource Integrity value, the loader downloads and verifies the entry bytes before importing them from a Blob URL. Integrity-protected entries must be self-contained ES modules; relative imports from that Blob URL are not supported.</li>
        <li>For reproducible releases, use a commit- or version-tag-pinned entry URL and publish an integrity value. A branch URL such as <code>@main</code> can change without publishing a new registry version.</li>
        <li>Loader v0.1 resolves one package entry at a time. Registry dependency declarations, transitive dependency resolution, and semantic-version ranges are not implemented yet.</li>
        <li>Loading a package executes its code in the page's JavaScript context. Only load packages and versions you trust.</li>
      </ul>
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
          <tr><th>Verified</th><td>Indicates that Afternoon Publisher successfully confirmed access to the package's linked GitHub repository during publication.</td></tr>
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

    <template v-else-if="active === 'publishing'">
      <h2>Publishing packages</h2>
      <p>Publish is an authenticated application. Sign in to Afternoon, connect GitHub Publisher, and select the source repositories the App should be able to read.</p>
      <ol>
        <li>Install Afternoon Publisher from the Publish page. The installation is associated with the currently signed-in Afternoon account.</li>
        <li>Select a repository that is available to that installation. Afternoon verifies the installation's access and reads the repository's default branch commit.</li>
        <li>Register a package using a lowercase package name, an HTTPS JavaScript entry URL, a semantic version, and a license identifier.</li>
        <li>Publish later versions from the same Afternoon namespace. The package's linked repository must remain connected.</li>
      </ol>
      <p>The package namespace is derived from the GitHub username connected to the Afternoon account. For example, a package named <code>library</code> becomes <code>publisher/library</code>.</p>
      <p>Afternoon stores the metadata and external entry URL. It does not upload, host, or modify the package's JavaScript file or GitHub repository. The Publisher App has read-only repository permissions.</p>
      <p>Subresource Integrity is optional. When supplied, use a valid SHA-256, SHA-384, or SHA-512 SRI value.</p>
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
      <p>The web interface, Worker API, database schema, and browser package loader are developed independently. Package publishing is available through the authenticated Publish application after GitHub Publisher is connected. The browser loader is available at https://afternoon.devs.surf/afternoon.js.</p>
      <h3>Package identifiers</h3>
      <p>Every package uses the <code>publisher/package</code> format.</p>
    </template>
  </article>
</template>
