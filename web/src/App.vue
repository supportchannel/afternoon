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

  </div>

  <footer class="footer" aria-label="Afternoon footer">
    <div class="container footer-container">
      <div class="row-fluid footer-grid">
        <div class="span4 footer-brand-column">
          <div class="footer-brand-group">
            <RouterLink class="footer-brand" to="/" aria-label="Afternoon home">
              <img
                class="footer-wordmark"
                src="https://raw.githubusercontent.com/supportchannel/afternoon/main/resource/wordmark.png"
                alt="Afternoon"
                width="105"
              >
            </RouterLink>

            <nav class="footer-accounts" aria-label="Social accounts">
              <a
                class="footer-social-link"
                href="https://x.com/afternoonjs"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Afternoon on X"
              >
                <svg class="footer-social-icon footer-twitter-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M23.953 4.57a10.07 10.07 0 0 1-2.825.775 4.932 4.932 0 0 0 2.163-2.723 9.99 9.99 0 0 1-3.127 1.195 4.92 4.92 0 0 0-8.384 4.482A13.98 13.98 0 0 1 1.64 2.162a4.822 4.822 0 0 0-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 0 1-2.228-.616v.06a4.924 4.924 0 0 0 3.946 4.827 4.996 4.996 0 0 1-2.224.084 4.936 4.936 0 0 0 4.604 3.42A9.89 9.89 0 0 1 0 18.54a13.94 13.94 0 0 0 7.548 2.212c9.057 0 14.01-7.503 14.01-14.01 0-.213-.005-.425-.014-.636a10.012 10.012 0 0 0 2.46-2.548l-.047-.02z"/>
                </svg>
              </a>
              <a
                class="footer-social-link"
                href="https://www.youtube.com/@afternoonjs"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Latest Afternoon videos on YouTube"
              >
                <svg class="footer-social-icon footer-youtube-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.51 3.55 12 3.55 12 3.55s-7.51 0-9.38.51A3.02 3.02 0 0 0 .5 6.2 31.7 31.7 0 0 0 0 12a31.7 31.7 0 0 0 .5 5.8 3.02 3.02 0 0 0 2.12 2.14c1.87.51 9.38.51 9.38.51s7.51 0 9.38-.51a3.02 3.02 0 0 0 2.12-2.14A31.7 31.7 0 0 0 24 12a31.7 31.7 0 0 0-.5-5.8ZM9.55 15.56V8.44L15.82 12l-6.27 3.56Z"/>
                </svg>
              </a>
            </nav>
          </div>
        </div>

        <div class="span4 footer-link-column">
          <h4 class="footer-nav-heading">Explore</h4>
          <ul class="unstyled footer-nav-list">
            <li><RouterLink to="/">Home</RouterLink></li>
            <li><RouterLink to="/packages">Packages</RouterLink></li>
            <li><RouterLink to="/publish">Publish</RouterLink></li>
          </ul>
        </div>

        <div class="span4 footer-link-column">
          <h4 class="footer-nav-heading">Resources</h4>
          <ul class="unstyled footer-nav-list">
            <li><RouterLink to="/docs">Documentation</RouterLink></li>
            <li><RouterLink to="/account">Account</RouterLink></li>
            <li><a href="https://github.com/supportchannel/afternoon" target="_blank" rel="noopener noreferrer">GitHub</a></li>
          </ul>
        </div>
      </div>

      <div class="footer-bottom">
        <span class="footer-copyright">© {{ new Date().getFullYear() }} Afternoon</span>
        <nav class="footer-meta-links" aria-label="Legal and source links">
          <a href="https://github.com/supportchannel/afternoon" target="_blank" rel="noopener noreferrer">Source code</a>
          <a href="https://github.com/supportchannel/afternoon/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">Apache License 2.0</a>
        </nav>
      </div>
    </div>
  </footer>
</template>