import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";
import HomeView from "./views/HomeView.vue";
import PackagesView from "./views/PackagesView.vue";
import PackageView from "./views/PackageView.vue";
import PublishView from "./views/PublishView.vue";
import DocsView from "./views/DocsView.vue";
import AccountView from "./views/AccountView.vue";
import "./style.css";

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior(to, from, savedPosition) {
    if (to.hash) return { el: to.hash };
    if (savedPosition) return savedPosition;
    return { top: 0 };
  },
  routes: [
    { path: "/", component: HomeView },
    { path: "/packages", component: PackagesView },
    { path: "/packages/:owner/:name", component: PackageView },
    { path: "/publish", component: PublishView },
    { path: "/docs/:section?/:page?/:subsection?/:article?", component: DocsView },
    { path: "/account", component: AccountView }
  ]
});

router.beforeEach((to) => {
  const { section, page, subsection, article } = to.params;
  const isLegacyDevelopPath =
    section === "packages" &&
    ["classic", "ecmascript"].includes(page) &&
    ["develop", "developascript"].includes(subsection);

  if (isLegacyDevelopPath) {
    const target = article && article !== "overview"
      ? `/docs/develop/${page}/${article}`
      : `/docs/develop/${page}`;
    return target;
  }
});

createApp(App).use(router).mount("#app");
