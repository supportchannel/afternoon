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
      <p>Load the browser runtime once. <code>afternoon.load()</code> is the experimental blocking loader: it resolves the package, downloads its entry, verifies supported integrity metadata, executes a classic browser script, and returns only after script execution finishes.</p>
      <pre><code>&lt;script src="https://afternoon.devs.surf/afternoon.js"&gt;&lt;/script&gt;
&lt;script&gt;
  afternoon.load("critical-dummy/testpackage1@1.0.1");
  greet("Afternoon");
&lt;/script&gt;</code></pre>
      <h3>Blocking and module loading</h3>
      <table class="table table-striped table-bordered">
        <tbody>
          <tr><th><code>afternoon.load(id, options?)</code></th><td>Blocking classic-script load. Uses synchronous XHR in the document context and returns after the script has executed. The package must explicitly register its public APIs on <code>globalThis</code>.</td></tr>
          <tr><th><code>afternoon.loadModule(id, options?)</code></th><td>Asynchronous ES module loader retained for existing packages. Returns a Promise for the module namespace.</td></tr>
          <tr><th><code>afternoon.resolve(id, options?)</code></th><td>Return package metadata, the selected version, and its HTTPS entry URL without importing it.</td></tr>
          <tr><th><code>afternoon.configure({ registry })</code></th><td>Change the Registry API base URL.</td></tr>
          <tr><th><code>afternoon.clearCache()</code></th><td>Clear metadata, module, and classic-script caches.</td></tr>
        </tbody>
      </table>
      <h3>Classic package requirements</h3>
      <p>The entry URL used by <code>load()</code> must point to a browser-compatible classic JavaScript build, not an ES module. The package provides its exposed API in the namespace assigned by the package loader.</p>
      <pre><code>(function (global) {
  function greet(name) {
    return "Hello, " + name + "!";
  }

  global.greet = greet;
})(globalThis);</code></pre>
      <ul>
        <li>The package entry must be hosted over HTTPS and permit cross-origin XHR. Afternoon retrieves the file during publication; redirects are not accepted.</li>
        <li>Each published version receives an Afternoon-generated SHA-256 integrity value and RSA digital signature. Package authors do not provide signatures or hashes.</li>
        <li>The loader downloads the entry again on each load. It uses a locally cached copy only when the Registry or entry download is unavailable, after verifying the cached file's integrity and Afternoon signature.</li>
        <li>Blocking <code>load()</code> uses synchronous XHR. It freezes the page's main thread during registry and artifact requests. Browsers deprecate this API, and document-context synchronous XHR cannot use request timeout or abort controls.</li>
        <li>Blocking integrity verification currently supports SHA-256. Use <code>loadModule()</code> for SHA-384 or SHA-512 integrity and normal ES module imports.</li>
        <li>Strict CSP and Trusted Types policies may prevent execution of downloaded source. The loader copies the nonce from its own script element when one is present, but the page's policy must still permit the operation.</li>
        <li>Global names can collide. Package authors should coordinate exported global names or expose a package-specific namespace.</li>
        <li>Loading a package executes its code in the page's JavaScript context. Only load packages and versions you trust.</li>
      </ul>
      <h3>Asynchronous ES module example</h3>
      <pre><code>const { default: greet } = await afternoon.loadModule(
  "critical-dummy/testpackage1@1.0.0"
);
console.log(greet("Afternoon"));</code></pre>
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
        <li>Choose <strong>New package</strong> to register a package and publish its initial version.</li>
        <li>For an existing package, choose <strong>Publish new version</strong>, select that package, and publish a new version entry.</li>
      </ol>
      <h3>Package registration and version updates</h3>
      <p>These are separate operations. Registering a package creates its package record and first version through <code>POST /v1/packages</code>. Publishing a later version inserts another version record through <code>POST /v1/packages/:owner/:name/versions</code>; it does not replace the package or overwrite an earlier version.</p>
      <p>A GitHub push or release webhook updates repository activity metadata only. It does not automatically publish a new Afternoon package version. A version must be explicitly published from the Publish page.</p>
      <p>The package namespace is derived from the GitHub username connected to the Afternoon account. For example, a package named <code>library</code> becomes <code>publisher/library</code>.</p>
      <p>Afternoon stores the metadata and external entry URL. It does not upload, host, or modify the package's JavaScript file or GitHub repository. The Publisher App has read-only repository permissions.</p>
      <p>Afternoon calculates the SHA-256 integrity value and signs the published version when it is published. Package authors do not need to calculate or submit integrity metadata.</p>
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
