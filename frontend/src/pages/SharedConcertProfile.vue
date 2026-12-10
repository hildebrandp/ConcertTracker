<template>
  <main class="shared-profile">
    <header>
      <button type="button" class="back" @click="$emit('back')">{{ t('Back to dashboard') }}</button>
      <h1>{{ profile ? t('Concerts shared by {name}', { name: profile.profileName }) : t('Shared concert profile') }}</h1>
    </header>

    <p v-if="loading" role="status">{{ t('Loading…') }}</p>
    <div v-else-if="error" class="status">
      <p role="alert">{{ t(error) }}</p>
      <button v-if="canRetry" class="back" type="button" @click="load">{{ t('Try again') }}</button>
    </div>
    <p v-else-if="!profile?.concerts.length">{{ t('No concerts have been shared yet.') }}</p>
    <section v-for="group in groups" :key="group.title" class="concert-group">
      <h2>{{ t(group.title) }}</h2>
      <ul class="concert-list">
        <li v-for="(concert, index) in group.concerts" :key="index" class="concert-row">
          <time :datetime="concert.date.replace(' ', 'T')">{{ formatDate(concert.date) }} · {{ concert.date.slice(11, 16) }}</time>
          <div>
            <strong>{{ concert.name }}</strong>
            <small v-if="concert.venueName || concert.city">{{ [concert.venueName, concert.city].filter(Boolean).join(" · ") }}</small>
          </div>
          <div v-if="concert.mainActs.length || concert.supportBands.length" class="lineup-columns">
            <div v-if="concert.mainActs.length" class="main-acts">
              <small>{{ t('Main acts') }}</small>
              <ul class="lineup" :aria-label="t('Main acts')">
                <li v-for="(band, bandIndex) in concert.mainActs" :key="bandIndex">{{ band }}</li>
              </ul>
            </div>
            <div v-if="concert.supportBands.length" class="support-bands">
              <small>{{ t('Support bands') }}</small>
              <ul class="lineup" :aria-label="t('Support bands')">
                <li v-for="(band, bandIndex) in concert.supportBands" :key="bandIndex">{{ band }}</li>
              </ul>
            </div>
          </div>
          <div v-else-if="concert.bands?.length" class="lineup-columns">
            <ul class="lineup" :aria-label="t('Bands')">
              <li v-for="(band, bandIndex) in concert.bands" :key="bandIndex">{{ band }}</li>
            </ul>
          </div>
        </li>
      </ul>
    </section>
  </main>
</template>

<script setup lang="ts">
import { isAxiosError } from "axios";
import { computed, onMounted, onUnmounted, ref } from "vue";
import { getSharedConcerts, type SharedConcertProfile } from "../api/profileApi";
import { formatDate, t } from "../i18n";

const props = defineProps<{ token: string }>();
defineEmits<{ back: [] }>();
const controller = new AbortController();
const profile = ref<SharedConcertProfile>();
const loading = ref(true);
const error = ref("");
const canRetry = ref(false);

const groups = computed(() => {
  const concerts = (profile.value?.concerts ?? []).map((concert) => ({
    ...concert,
    mainActs: concert.lineup?.filter((band) => band.mainAct).map((band) => band.name) ?? [],
    supportBands: concert.lineup?.filter((band) => !band.mainAct).map((band) => band.name) ?? [],
  }));
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return [
    { title: "Upcoming concerts", concerts: concerts.filter(({ date }) => date.slice(0, 10) > today).reverse() },
    { title: "Past concerts", concerts: concerts.filter(({ date }) => date.slice(0, 10) <= today) },
  ].filter((group) => group.concerts.length);
});

async function load() {
  loading.value = true;
  error.value = "";
  canRetry.value = false;
  try {
    profile.value = await getSharedConcerts(props.token, controller.signal);
  } catch (cause) {
    if (controller.signal.aborted) return;
    if (isAxiosError(cause) && cause.response?.status === 404) {
      error.value = "This concert profile link is no longer available.";
    } else {
      error.value = "Could not load the shared concert profile.";
      canRetry.value = true;
    }
  } finally {
    loading.value = false;
  }
}

onMounted(load);
onUnmounted(() => controller.abort());
</script>

<style scoped>
.shared-profile {
  display: grid;
  gap: 20px;
  max-width: 1120px;
  margin: 0 auto;
  padding: clamp(16px, 4vw, 36px);
}

header {
  display: grid;
  justify-items: start;
  gap: 12px;
}

h1, h2, p, ul {
  margin: 0;
}

h1 {
  font-size: clamp(1.5rem, 5vw, 2rem);
  overflow-wrap: anywhere;
}

h2 {
  font-size: 1rem;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
}

.status {
  display: grid;
  justify-items: start;
  gap: 8px;
}

.back {
  min-height: 44px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card);
  color: var(--text);
  font: inherit;
  cursor: pointer;
}

.concert-group {
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--card);
}

ul {
  list-style: none;
  padding: 0;
}

.concert-row {
  display: grid;
  grid-template-columns: minmax(9rem, 0.65fr) minmax(0, 1.35fr) minmax(0, 1.5fr);
  align-items: baseline;
  gap: 8px 18px;
  padding: 12px 16px;
  overflow-wrap: anywhere;
}

.concert-row + .concert-row {
  border-top: 1px solid var(--border);
}

time, small {
  color: var(--muted);
  font-size: 0.875rem;
}

small {
  display: block;
  margin-top: 4px;
}

.lineup-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 12px;
}

.lineup-columns small {
  margin: 0 0 4px;
}

.support-bands {
  grid-column: 2;
}

.lineup-columns > .lineup {
  grid-column: 1 / -1;
}

.lineup {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.lineup li {
  max-width: 100%;
  padding: 2px 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

@media (max-width: 700px) {
  .concert-row {
    grid-template-columns: minmax(8rem, auto) minmax(0, 1fr);
  }

  .lineup-columns {
    grid-column: 2;
  }
}

@media (max-width: 430px) {
  .concert-row {
    grid-template-columns: 1fr;
    gap: 4px;
  }

  .lineup-columns {
    grid-column: auto;
    margin-top: 4px;
  }
}
</style>
