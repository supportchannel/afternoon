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
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        if (to.hash) {
          resolve({ el: to.hash });
          return;
        }

        const scrollArea = document.querySelector(".afternoon-scroll-area");
        const usesInnerScroll = scrollArea && getComputedStyle(scrollArea).position === "fixed";

        if (savedPosition) {
          if (usesInnerScroll) {
            scrollArea.scrollTo({ top: savedPosition.top, left: savedPosition.left, behavior: "auto" });
          } else {
            window.scrollTo({ top: savedPosition.top, left: savedPosition.left, behavior: "auto" });
          }
          resolve(false);
          return;
        }

        if (usesInnerScroll) {
          scrollArea.scrollTo({ top: 0, left: 0, behavior: "auto" });
        } else {
          window.scrollTo({ top: 0, left: 0, behavior: "auto" });
        }
        resolve(false);
      });
    });
  },
  routes: [
    { path: "/", component: HomeView },
    { path: "/packages", component: PackagesView },
    { path: "/packages/:owner/:name", component: PackageView },
    { path: "/publish", component: PublishView },
    { path: "/docs/:section?", component: DocsView },
    { path: "/account", component: AccountView }
  ]
});

createApp(App).use(router).mount("#app");
