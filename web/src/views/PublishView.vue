<template>
  <section class="page-heading">
    <p class="eyebrow">Publisher</p>
    <h1>Publish a package</h1>
    <p>Register a package by linking an externally hosted JavaScript entry file.</p>
  </section>
  <section class="publish-layout">
    <div class="publish-card">
      <span class="step-index">01 / Authentication</span>
      <h2>Connect GitHub</h2>
      <p>Afternoon will use GitHub authorization to verify that a publisher has write access to the repository containing the package.</p>
      <button class="btn btn-primary" type="button" disabled>GitHub App not configured</button>
    </div>
    <div class="publish-card">
      <span class="step-index">02 / Package metadata</span>
      <h2>Register package details</h2>
      <p>The registry will record the package ID, external entry URL, version, license, and source repository. Publishing is not enabled until the API and GitHub App are ready.</p>
      <span class="muted-copy">Publisher workflow in development</span>
    </div>
  </section>
</template>
