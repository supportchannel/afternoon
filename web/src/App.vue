<script setup>
import { RouterLink, RouterView, useRoute } from "vue-router";
import { computed } from "vue";

const route = useRoute();
const activeSection = computed(() => {
  if (route.path.startsWith("/packages")) return "packages";
  if (route.path.startsWith("/publish")) return "publish";
  if (route.path.startsWith("/docs")) return "docs";
  return "home";
});
</script>

<template>
  <div class="navbar navbar-inverse navbar-fixed-top" role="navigation" aria-label="Main navigation">
    <div class="navbar-inner">
      <div class="container">
        <RouterLink class="brand" to="/">Afternoon</RouterLink>
        <ul class="nav">
          <li :class="{ active: activeSection === 'home' }"><RouterLink to="/">Home</RouterLink></li>
          <li :class="{ active: activeSection === 'packages' }"><RouterLink to="/packages">Packages</RouterLink></li>
          <li :class="{ active: activeSection === 'publish' }"><RouterLink to="/publish">Publish</RouterLink></li>
          <li :class="{ active: activeSection === 'docs' }"><RouterLink to="/docs">Documentation</RouterLink></li>
          <li><a href="https://github.com/supportchannel/afternoon" target="_blank" rel="noreferrer">GitHub</a></li>
        </ul>
      </div>
    </div>
  </div>

  <div class="container afternoon-app">
    <main class="row-fluid">
      <div class="span12">
        <RouterView />
      </div>
    </main>

    <hr>
    <footer class="footer">
      <p>Afternoon · A JavaScript-only package manager, but not dependent on Node.js.</p>
      <p><a href="https://github.com/supportchannel/afternoon" target="_blank" rel="noreferrer">Source code</a> · Apache License 2.0</p>
    </footer>
  </div>
</template>
