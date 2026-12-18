<template>
  <div class="page-header">
    <h1>Publish a package <small>Publisher access</small></h1>
  </div>

  <div class="row-fluid">
    <section class="span6">
      <h2>Connect GitHub</h2>
      <p>Afternoon uses GitHub authorization to check whether a publisher has write access to the repository containing the package.</p>
      <button class="btn" type="button" disabled>GitHub App not configured</button>
    </section>
    <section class="span6">
      <h2>Package metadata</h2>
      <p>A package registration records its ID, external entry URL, version, license, and source repository.</p>
      <p class="muted">Publishing is unavailable until the Registry API and GitHub App are configured.</p>
    </section>
  </div>
</template>
