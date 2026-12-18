<template>
  <div class="page-header">
    <h1>Publish a package <small>Publisher access</small></h1>
    <p class="lead">Register package metadata and link an externally hosted JavaScript entry file.</p>
  </div>

  <div class="alert alert-info">
    <strong>Publishing is not available yet.</strong>
    <p>The Registry API and GitHub App have not been configured. This page describes the registration requirements; it does not submit a package.</p>
  </div>

  <div class="row-fluid">
    <section class="span6" id="github-access">
      <h2>Repository authorization</h2>
      <p>Afternoon will verify whether the publisher can write to the repository containing the package. This is separate from signing in to an Afternoon account.</p>
      <div class="well">
        <p><span class="label label-warning">Not enabled</span> Repository access</p>
        <button class="btn" type="button" disabled>Repository authorization not enabled</button>
      </div>
    </section>

    <section class="span6" id="package-metadata">
      <h2>Package metadata</h2>
      <table class="table table-bordered">
        <tbody>
          <tr><th>Package ID</th><td><code>publisher/package</code></td></tr>
          <tr><th>Entry file</th><td>External JavaScript URL</td></tr>
          <tr><th>Version</th><td>Package release version</td></tr>
          <tr><th>License</th><td>Declared package license</td></tr>
          <tr><th>Repository</th><td>Source repository URL</td></tr>
        </tbody>
      </table>
    </section>
  </div>
</template>
