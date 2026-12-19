<script setup>
import { RouterLink, RouterView, useRoute } from "vue-router";
import { computed, onMounted } from "vue";
import { authStatus, currentUser, refreshCurrentUser } from "./services/auth";

const route = useRoute();

onMounted(() => {
  refreshCurrentUser();
});

const activeSection = computed(() => {
  if (route.path.startsWith("/packages")) return "packages";
  if (route.path.startsWith("/publish")) return "publish";
  if (route.path.startsWith("/docs")) return "docs";
  if (route.path.startsWith("/account")) return "account";
  return "home";
});

const activePackageFilter = computed(() => {
  const filter = route.query.filter;
  return ["public", "verified", "reviewed", "untagged"].includes(filter) ? filter : "all";
});

const activeDocsSection = computed(() => {
  const section = route.params.section || "overview";
  if (section === "browser") return "guides";
  if (section === "deployment") return "internals";
  return section;
});

function packageFilterLink(filter) {
  const query = { ...route.query };
  delete query.filter;
  if (filter !== "all") query.filter = filter;
  return { path: "/packages", query };
}

const secondaryItems = computed(() => {
  if (route.path === "/") {
    return [
      { label: "Overview", to: { path: "/", hash: "#overview" }, active: !route.hash || route.hash === "#overview" },
      { label: "Package model", to: { path: "/", hash: "#package-model" }, active: route.hash === "#package-model" },
      { label: "Trust model", to: { path: "/", hash: "#trust-model" }, active: route.hash === "#trust-model" }
    ];
  }

  if (route.path === "/packages") {
    return [
      { label: "All packages", to: packageFilterLink("all"), active: activePackageFilter.value === "all" },
      { label: "Public", to: packageFilterLink("public"), active: activePackageFilter.value === "public" },
      { label: "Verified", to: packageFilterLink("verified"), active: activePackageFilter.value === "verified" },
      { label: "Reviewed", to: packageFilterLink("reviewed"), active: activePackageFilter.value === "reviewed" },
      { label: "Untagged", to: packageFilterLink("untagged"), active: activePackageFilter.value === "untagged" }
    ];
  }

  if (route.path.startsWith("/packages/")) {
    return [
      { label: "Overview", to: { path: route.path, hash: "#package-overview" }, active: !route.hash || route.hash === "#package-overview" },
      { label: "Versions", to: { path: route.path, hash: "#package-versions" }, active: route.hash === "#package-versions" }
    ];
  }

  if (route.path === "/publish") {
    return [
      { label: "GitHub access", to: { path: "/publish", hash: "#github-access" }, active: !route.hash || route.hash === "#github-access" },
      { label: "Package publication", to: { path: "/publish", hash: "#package-publication" }, active: route.hash === "#package-publication" }
    ];
  }

  if (route.path.startsWith("/docs")) {
    const section = activeDocsSection.value;
    return [
      { label: "Overview", to: "/docs/overview", active: section === "overview" },
      { label: "Guides", to: "/docs/guides", active: section === "guides" },
      { label: "Packages", to: "/docs/packages", active: section === "packages" },
      { label: "Loader", to: "/docs/loader", active: section === "loader" },
      { label: "Publishing", to: "/docs/publishing", active: section === "publishing" },
      { label: "Registry / API", to: "/docs/registry", active: section === "registry" },
      { label: "Errors", to: "/docs/errors", active: section === "errors" },
      { label: "Security", to: "/docs/security", active: section === "security" },
      { label: "Internals", to: "/docs/internals", active: section === "internals" }
    ];
  }

  return [];
});
</script>

<template>
  <div class="navbar navbar-fixed-top" role="navigation" aria-label="Main navigation">
    <div class="navbar-inner">
      <div class="container">
        <RouterLink class="brand afternoon-brand" to="/" aria-label="Afternoon home">
          <img class="afternoon-brand-wordmark" src="https://raw.githubusercontent.com/supportchannel/afternoon/main/resource/wordmark.png" alt="Afternoon">
        </RouterLink>
        <ul class="nav">
          <li :class="{ active: activeSection === 'home' }"><RouterLink to="/">Home</RouterLink></li>
          <li :class="{ active: activeSection === 'packages' }"><RouterLink to="/packages">Packages</RouterLink></li>
          <li :class="{ active: activeSection === 'publish' }"><RouterLink to="/publish">Publish</RouterLink></li>
          <li :class="{ active: activeSection === 'docs' }"><RouterLink to="/docs">Documentation</RouterLink></li>
          <li><a href="https://github.com/supportchannel/afternoon" target="_blank" rel="noreferrer">GitHub</a></li>
        </ul>
        <ul class="nav pull-right">
          <li :class="{ active: activeSection === 'account' }">
            <RouterLink to="/account">
              {{ authStatus === "authenticated" && currentUser ? currentUser.github_login : "Account" }}
            </RouterLink>
          </li>
        </ul>
      </div>
    </div>
  </div>

  <div class="container afternoon-app">
    <nav v-if="secondaryItems.length" class="secondary-nav" aria-label="Section navigation">
      <ul class="nav nav-tabs">
        <li v-for="item in secondaryItems" :key="item.label" :class="{ active: item.active }">
          <RouterLink :to="item.to" :aria-current="item.active ? 'page' : null">{{ item.label }}</RouterLink>
        </li>
      </ul>
    </nav>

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
