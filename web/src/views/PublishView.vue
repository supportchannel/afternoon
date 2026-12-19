<script setup>
import { computed, onMounted, reactive, ref, watch } from "vue";
import { authStatus, currentUser, refreshCurrentUser } from "../services/auth";
import {
  createPackage,
  deletePackage,
  deletePackageVersion,
  getMyPackages,
  getPackage,
  getPublisherStatus,
  publishPackageVersion
} from "../services/registry";

const publisher = ref(null);
const packages = ref([]);
const pageState = ref("loading");
const error = ref("");
const success = ref("");
const publishing = ref(false);
const mode = ref("new");
const selectedPackageId = ref("");
const packageVersions = ref([]);
const packageVersionsError = ref("");
const loadingVersions = ref(false);
const deletingPackage = ref(false);
const deletingVersion = ref("");


const form = reactive({
  name: "",
  description: "",
  repository_url: "",
  version: "1.0.0",
  entry_url: "",
  license: "MIT",
  integrity: ""
});

const repositories = computed(() => {
  const installations = publisher.value?.installations || [];
  return installations
    .filter((installation) => !installation.suspended)
    .flatMap((installation) =>
      (installation.repositories || [])
        .filter((repository) => !repository.archived)
        .map((repository) => ({
          ...repository,
          installation_account: installation.account
        }))
    )
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
});

const selectedPackage = computed(() =>
  packages.value.find((item) => item.id === selectedPackageId.value) || null
);

const publisherNamespace = computed(() => currentUser.value?.github_login || "");

async function loadSelectedPackageVersions() {
  const item = selectedPackage.value;
  const requestedId = selectedPackageId.value;
  packageVersions.value = [];
  packageVersionsError.value = "";
  if (!item) {
    loadingVersions.value = false;
    return;
  }

  loadingVersions.value = true;
  try {
    const detail = await getPackage(item.owner, item.name);
    if (selectedPackageId.value === requestedId) {
      packageVersions.value = Array.isArray(detail.versions) ? detail.versions : [];
    }
  } catch (cause) {
    if (selectedPackageId.value === requestedId) {
      packageVersionsError.value = cause.message || "Could not load package versions.";
    }
  } finally {
    if (selectedPackageId.value === requestedId) loadingVersions.value = false;
  }
}

watch(selectedPackageId, loadSelectedPackageVersions);

async function removeOwnedPackage() {
  const item = selectedPackage.value;
  if (!item || deletingPackage.value) return;
  const confirmed = window.confirm(
    "Delete " + item.owner + "/" + item.name +
    " from the Afternoon registry? All published versions will be removed. " +
    "The GitHub repository and its files will not be changed."
  );
  if (!confirmed) return;

  error.value = "";
  success.value = "";
  deletingPackage.value = true;
  try {
    await deletePackage(item.owner, item.name);
    packages.value = packages.value.filter((entry) => entry.id !== item.id);
    packageVersions.value = [];
    selectedPackageId.value = packages.value[0]?.id || "";
    if (!packages.value.length) mode.value = "new";
    success.value = "Deleted " + item.owner + "/" + item.name + " from Afternoon.";
  } catch (cause) {
    error.value = cause.message || "The package could not be deleted.";
  } finally {
    deletingPackage.value = false;
  }
}

async function removeOwnedVersion(item) {
  const pkg = selectedPackage.value;
  if (!pkg || packageVersions.value.length <= 1 || deletingVersion.value) return;
  const confirmed = window.confirm(
    "Delete version " + pkg.owner + "/" + pkg.name + "@" + item.version + "?"
  );
  if (!confirmed) return;

  error.value = "";
  success.value = "";
  deletingVersion.value = item.version;
  try {
    await deletePackageVersion(pkg.owner, pkg.name, item.version);
    packageVersions.value = packageVersions.value.filter(
      (version) => version.version !== item.version
    );
    const latestVersion = packageVersions.value[0]?.version || null;
    packages.value = packages.value.map((entry) =>
      entry.id === pkg.id ? { ...entry, latest_version: latestVersion } : entry
    );
    success.value = "Deleted " + pkg.owner + "/" + pkg.name + "@" + item.version + ".";
  } catch (cause) {
    error.value = cause.message || "The package version could not be deleted.";
  } finally {
    deletingVersion.value = "";
  }
}


async function loadPublisher() {
  error.value = "";
  pageState.value = "loading";
  await refreshCurrentUser();

  if (authStatus.value === "unavailable") {
    error.value = "The Afternoon account service is unavailable.";
    pageState.value = "error";
    return;
  }
  if (authStatus.value !== "authenticated") {
    pageState.value = "signed-out";
    return;
  }

  try {
    const [status, ownPackages] = await Promise.all([
      getPublisherStatus(),
      getMyPackages()
    ]);
    publisher.value = status;
    packages.value = ownPackages;
    if (!form.repository_url && repositories.value.length) {
      form.repository_url = "https://github.com/" + repositories.value[0].full_name;
    }
    if (!selectedPackageId.value && packages.value.length) {
      selectedPackageId.value = packages.value[0].id;
    }
    pageState.value = "ready";
  } catch (cause) {
    error.value = cause.message || "Could not load Publisher information.";
    pageState.value = "error";
  }
}

function connectGitHub() {
  window.location.assign("/api/publisher/github/install");
}

async function submitPublication() {
  error.value = "";
  success.value = "";

  const payload = {
    version: form.version.trim(),
    entry_url: form.entry_url.trim(),
    license: form.license.trim(),
    integrity: form.integrity.trim() || null
  };

  if (mode.value === "new") {
    payload.name = form.name.trim();
    payload.description = form.description.trim();
    payload.repository_url = form.repository_url;
  } else if (!selectedPackage.value) {
    error.value = "Select one of your packages before publishing a version.";
    return;
  }

  publishing.value = true;
  try {
    let result;
    if (mode.value === "new") {
      result = await createPackage(payload);
      packages.value = [{
        id: result.package.id,
        owner: result.package.owner,
        name: result.package.name,
        description: result.package.description,
        repository_url: result.package.repository_url,
        latest_version: result.version.version
      }, ...packages.value];
      selectedPackageId.value = result.package.id;
      mode.value = "version";
      success.value = "Published " + result.package.owner + "/" + result.package.name + "@" + result.version.version + ".";
    } else {
      result = await publishPackageVersion(
        selectedPackage.value.owner,
        selectedPackage.value.name,
        payload
      );
      success.value = "Published " + result.package.owner + "/" + result.package.name + "@" + result.version.version + ".";
    }
    if (mode.value === "version" && selectedPackage.value) {
      const packageId = selectedPackage.value.id;
      packages.value = packages.value.map((item) =>
        item.id === packageId ? { ...item, latest_version: result.version.version } : item
      );
    }
    await loadSelectedPackageVersions();
    form.version = "";
    form.entry_url = "";
    form.integrity = "";
  } catch (cause) {
    error.value = cause.message || "The package could not be published.";
  } finally {
    publishing.value = false;
  }
}

onMounted(loadPublisher);
</script>

<template>
  <div class="page-header">
    <h1>Publish a package <small>Publisher access</small></h1>
    <p class="lead">Register a package and publish versions that point to externally hosted JavaScript entry files.</p>
  </div>

  <div v-if="pageState === 'loading'" class="alert">
    Checking your Afternoon account and Publisher connection…
  </div>

  <section v-else-if="pageState === 'signed-out'" class="well well-large">
    <h2>Sign in to Afternoon</h2>
    <p>Publishing is tied to your Afternoon account. Continue with GitHub to access your publisher namespace.</p>
    <a class="btn btn-primary" href="/api/auth/github">Continue with GitHub</a>
  </section>

  <div v-else-if="pageState === 'error'" class="alert alert-error">
    <strong>Publisher information could not be loaded.</strong>
    <p>{{ error }}</p>
    <button class="btn" type="button" @click="loadPublisher">Try again</button>
  </div>

  <template v-else-if="pageState === 'ready'">
    <div v-if="error" class="alert alert-error">{{ error }}</div>
    <div v-if="success" class="alert alert-success">{{ success }}</div>

    <section id="github-access" class="well">
      <h2>GitHub repository access</h2>
      <p>
        Signed in as <strong>{{ publisherNamespace }}</strong>.
        Afternoon Publisher checks that a repository is installed and readable before accepting a publication.
      </p>

      <div v-if="!publisher?.connected || repositories.length === 0">
        <p v-if="!publisher?.connected">
          Connect the GitHub App and select the repositories that contain your packages.
        </p>
        <p v-else>
          Your GitHub App installation has no available repositories. Update its repository selection to include a package source.
        </p>
        <button class="btn btn-primary" type="button" @click="connectGitHub">
          {{ publisher?.connected ? "Update GitHub repository access" : "Connect GitHub" }}
        </button>
      </div>

      <div v-else>
        <p class="muted">
          {{ repositories.length }} available {{ repositories.length === 1 ? "repository" : "repositories" }}
          across {{ publisher.installations.filter((item) => !item.suspended).length }} active installation(s).
        </p>
      </div>
    </section>

    <section v-if="publisher?.connected && repositories.length" id="package-publication" class="row-fluid">
      <div class="span8">
        <h2>Package publication</h2>

        <form @submit.prevent="submitPublication">
          <div class="control-group">
            <label class="control-label">Publication action</label>
            <div class="controls">
              <div class="btn-group" role="group" aria-label="Choose a publication action">
                <button
                  class="btn"
                  :class="{ 'btn-primary': mode === 'new' }"
                  type="button"
                  :aria-pressed="mode === 'new'"
                  @click="mode = 'new'"
                >
                  New package
                </button>
                <button
                  class="btn"
                  :class="{ 'btn-primary': mode === 'version' }"
                  type="button"
                  :disabled="packages.length === 0"
                  :aria-pressed="mode === 'version'"
                  @click="mode = 'version'"
                >
                  Publish new version
                </button>
              </div>
              <p v-if="mode === 'new'" class="help-block">
                Register a package and publish its initial version. This creates a new package in your namespace.
              </p>
              <p v-else class="help-block">
                Add a version to an existing package. Its package identity and earlier versions remain unchanged.
              </p>
            </div>
          </div>

          <template v-if="mode === 'new'">
            <h3>New package registration</h3>
            <div class="control-group">
              <label class="control-label">Package namespace</label>
              <div class="controls">
                <p class="input-xlarge uneditable-input">{{ publisherNamespace }}/</p>
              </div>
            </div>

            <div class="control-group">
              <label class="control-label" for="package-name">Package name</label>
              <div class="controls">
                <input id="package-name" v-model="form.name" class="input-xlarge" type="text" maxlength="100" pattern="[a-z0-9][a-z0-9._-]{0,99}" placeholder="my-package" required>
                <p class="help-block">Lowercase letters, numbers, dots, underscores, and hyphens.</p>
              </div>
            </div>

            <div class="control-group">
              <label class="control-label" for="package-description">Description</label>
              <div class="controls">
                <textarea id="package-description" v-model="form.description" class="input-xlarge" rows="2" maxlength="280" placeholder="What does this package do?"></textarea>
              </div>
            </div>

            <div class="control-group">
              <label class="control-label" for="package-repository">Source repository</label>
              <div class="controls">
                <select id="package-repository" v-model="form.repository_url" class="input-xlarge" required>
                  <option v-for="repository in repositories" :key="repository.id" :value="'https://github.com/' + repository.full_name">
                    {{ repository.full_name }}{{ repository.private ? " · private" : "" }}
                  </option>
                </select>
              </div>
            </div>
          </template>

          <template v-else>
            <h3>Existing package version update</h3>
            <div class="control-group">
              <label class="control-label" for="existing-package">Package</label>
              <div class="controls">
                <select id="existing-package" v-model="selectedPackageId" class="input-xlarge" required>
                  <option v-for="item in packages" :key="item.id" :value="item.id">{{ item.owner }}/{{ item.name }}</option>
                </select>
                <p v-if="selectedPackage" class="help-block">
                  Source: {{ selectedPackage.repository_url || "No repository linked" }}
                </p>
              </div>
            </div>
          </template>

          <div class="control-group">
            <label class="control-label" for="publish-version">{{ mode === "new" ? "Initial version" : "New version" }}</label>
            <div class="controls">
              <input id="publish-version" v-model="form.version" class="input-xlarge" type="text" maxlength="128" placeholder="1.0.0" required>
              <p class="help-block">Use semantic versioning, for example 1.0.0.</p>
            </div>
          </div>

          <div class="control-group">
            <label class="control-label" for="entry-url">JavaScript entry URL</label>
            <div class="controls">
              <input id="entry-url" v-model="form.entry_url" class="input-xxlarge" type="url" placeholder="https://example.com/package.js" required>
              <p class="help-block">The entry file is hosted externally. Afternoon stores its URL, not the source file.</p>
            </div>
          </div>

          <div class="control-group">
            <label class="control-label" for="package-license">License</label>
            <div class="controls">
              <input id="package-license" v-model="form.license" class="input-xlarge" type="text" maxlength="120" placeholder="MIT" required>
            </div>
          </div>

          <div class="control-group">
            <label class="control-label" for="package-integrity">Integrity (optional)</label>
            <div class="controls">
              <input id="package-integrity" v-model="form.integrity" class="input-xxlarge" type="text" maxlength="512" placeholder="sha384-…">
              <p class="help-block">Optional Subresource Integrity value (SHA-256, SHA-384, or SHA-512).</p>
            </div>
          </div>

          <div class="form-actions">
            <button class="btn btn-primary" type="submit" :disabled="publishing || !repositories.length || (mode === 'version' && !selectedPackage)">
              {{ publishing ? "Publishing…" : mode === "new" ? "Register package and publish initial version" : "Publish new version" }}
            </button>
          </div>
        </form>
      </div>

      <aside class="span4">
        <div class="well">
          <h3>Publisher namespace</h3>
          <p><code>{{ publisherNamespace }}</code></p>
          <h3>Available repositories</h3>
          <ul>
            <li v-for="repository in repositories" :key="repository.id">
              {{ repository.full_name }}
            </li>
          </ul>
        </div>
      </aside>
    </section>

    <section v-else class="alert alert-info">
      <strong>No repository is available for publishing.</strong>
      <p>Install Afternoon Publisher on at least one source repository, then return here.</p>
    </section>

    <section id="my-packages" class="well">
      <h2>My packages</h2>
      <p>Manage packages and versions published under your namespace.</p>

      <div v-if="packages.length">
        <div class="control-group">
          <label class="control-label" for="managed-package">Package</label>
          <div class="controls">
            <select id="managed-package" v-model="selectedPackageId" class="input-xlarge">
              <option v-for="item in packages" :key="item.id" :value="item.id">
                {{ item.owner }}/{{ item.name }}
              </option>
            </select>
          </div>
        </div>

        <div v-if="selectedPackage">
          <p class="muted">
            Source: {{ selectedPackage.repository_url || "No repository linked" }}
          </p>
          <h3>Published versions</h3>
          <p v-if="loadingVersions" class="muted">Loading versions…</p>
          <p v-else-if="packageVersionsError" class="text-error">{{ packageVersionsError }}</p>
          <p v-else-if="!packageVersions.length" class="muted">No published versions were found.</p>
          <ul v-else class="unstyled">
            <li v-for="item in packageVersions" :key="item.version" class="clearfix">
              <code>{{ item.version }}</code>
              <button
                class="btn btn-mini btn-danger pull-right"
                type="button"
                :disabled="packageVersions.length <= 1 || deletingVersion === item.version || deletingPackage"
                @click="removeOwnedVersion(item)"
              >
                {{ deletingVersion === item.version ? "Deleting…" : "Delete version" }}
              </button>
            </li>
          </ul>
          <p class="help-block">A package must retain at least one version. Delete the whole package to remove its final version.</p>
          <button
            class="btn btn-danger"
            type="button"
            :disabled="deletingPackage || Boolean(deletingVersion)"
            @click="removeOwnedPackage"
          >
            {{ deletingPackage ? "Deleting package…" : "Delete package" }}
          </button>
        </div>
      </div>
      <p v-else class="muted">You have not published any packages yet.</p>
      <p class="help-block">Deleting a package removes its Afternoon registry record and version metadata. It does not delete the source repository or files on GitHub.</p>
    </section>
  </template>
</template>
