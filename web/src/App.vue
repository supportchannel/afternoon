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
  <div class="app-frame">
    <header class="topbar">
      <div class="topbar-inner">
        <RouterLink class="brand" to="/" aria-label="Afternoon home">
          afternoon<span class="brand-period">.</span>
        </RouterLink>
        <nav class="main-nav" aria-label="Main navigation">
          <RouterLink :class="{ active: activeSection === 'packages' }" to="/packages">Packages</RouterLink>
          <RouterLink :class="{ active: activeSection === 'publish' }" to="/publish">Publish</RouterLink>
          <RouterLink :class="{ active: activeSection === 'docs' }" to="/docs">Docs</RouterLink>
          <a href="https://github.com/supportchannel/afternoon" target="_blank" rel="noreferrer">GitHub ↗</a>
        </nav>
      </div>
    </header>

    <main class="main-content">
      <RouterView />
    </main>

    <footer class="footer">
      <span>Afternoon · A JavaScript-only package manager, but not dependent on Node.js.</span>
      <span><a href="https://github.com/supportchannel/afternoon" target="_blank" rel="noreferrer">Source</a> · Apache-2.0</span>
    </footer>
  </div>
</template>
