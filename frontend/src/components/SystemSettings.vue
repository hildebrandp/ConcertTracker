<template>
  <section class="system-settings" aria-labelledby="system-settings-title">
    <h3 id="system-settings-title">{{ t('System information') }}</h3>
    <dl>
      <template v-for="row in versionRows" :key="row.component">
        <dt>{{ t(row.label) }}</dt>
        <dd>
          <span>{{ row.installed ?? t(infoLoading ? 'Loading…' : 'Unavailable') }}</span>
          <a v-if="row.available" class="update-link" :href="row.tagsUrl" target="_blank" rel="noopener noreferrer">
            {{ t('Update available: {version}', { version: row.available }) }}
          </a>
          <span v-else class="update-status">{{ t(row.status) }}</span>
        </dd>
      </template>

      <template v-if="showDatabaseSize">
        <dt>{{ t('Database size') }}</dt>
        <dd>
          {{ databaseSize }}
          <small v-if="info?.databaseSizeBytes != null">{{ t('Estimated size of database tables and indexes') }}</small>
        </dd>
      </template>
    </dl>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { version } from "../../package.json";
import { language, t } from "../i18n";
import { getSystemInfo, getSystemUpdates, type SystemInfo, type SystemUpdates } from "../api/systemApi";

defineProps<{ showDatabaseSize: boolean }>();

const frontendVersion = import.meta.env.VITE_FRONTEND_VERSION ?? version;
const info = ref<SystemInfo>();
const infoLoading = ref(true);
const updates = ref<SystemUpdates>();
const updatesLoading = ref(true);
const versionOrder = new Intl.Collator("en", { numeric: true });

const components = [
  { component: "frontend", label: "Frontend version", repository: "concerttracker_frontend" },
  { component: "backend", label: "Backend version", repository: "concerttracker_backend" },
] as const;

const versionRows = computed(() => components.map(({ component, label, repository }) => {
  const installed = component === "frontend" ? frontendVersion : info.value?.backendVersion;
  const release = updates.value?.[component];
  const installedVersion = /^v?(\d+\.\d+\.\d+)$/.exec(installed ?? "")?.[1];
  const available = release?.status === "published" && installedVersion &&
    versionOrder.compare(release.version, installedVersion) > 0 ? release.version : undefined;

  let status: string;
  if (updatesLoading.value || (infoLoading.value && !installed)) status = "Checking for updates…";
  else if (!release || release.status === "unavailable") status = "Update check unavailable";
  else if (release.status === "unversioned") status = "No versioned releases found";
  else status = installedVersion ? "Up to date" : "Installed version could not be compared";

  return {
    component, label, installed, available, status,
    tagsUrl: `https://hub.docker.com/r/schisskiss/${repository}/tags`,
  };
}));

const databaseSize = computed(() => {
  const bytes = info.value?.databaseSizeBytes;
  if (bytes == null) return t(infoLoading.value ? "Loading…" : "Unavailable");
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let unit = 0;
  let size = bytes;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit++;
  }

  const formatter = new Intl.NumberFormat(language.value === "de" ? "de-DE" : "en-GB", {
    maximumFractionDigits: unit === 0 ? 0 : 1,
  });
  return `${formatter.format(size)} ${units[unit]}`;
});

onMounted(() => {
  void getSystemInfo().then((result) => {
    info.value = result;
  }).catch(() => {
    info.value = undefined;
  }).finally(() => {
    infoLoading.value = false;
  });
  void getSystemUpdates().then((result) => {
    updates.value = result;
  }).catch(() => {
    updates.value = undefined;
  }).finally(() => {
    updatesLoading.value = false;
  });
});
</script>

<style scoped>
.system-settings {
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
}

h3 {
  margin: 0 0 12px;
  font-size: 0.9375rem;
}

dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  gap: 12px 8px;
  margin: 0;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

dt {
  font-weight: 600;
}

dd {
  display: grid;
  gap: 4px;
  margin: 0;
}

.update-link {
  color: var(--accent);
  font-weight: 600;
}

.update-status,
small {
  color: var(--muted);
  font-size: 0.8125rem;
}
</style>
