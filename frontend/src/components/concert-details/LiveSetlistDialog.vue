<template>
  <dialog ref="dialog" class="live-setlist" aria-labelledby="live-setlist-title" @close="$emit('close')">
    <header>
      <h3 id="live-setlist-title">{{ t('Setlist search for {band}', { band }) }}</h3>
      <button type="button" class="control" autofocus @click="dialog?.close()">{{ t('Close') }}</button>
    </header>

    <div class="content">
      <p v-if="loading" role="status">{{ t('Searching setlist.fm…') }}</p>
      <p v-else-if="error" role="alert">{{ t(error) }}</p>
      <p v-else-if="!results.length" role="status">{{ t('No setlist.fm results for this performance.') }}</p>

      <template v-else>
        <div v-if="results.length > 1" class="matches">
          <label for="live-setlist-match">{{ t('Choose a matching performance') }}</label>
          <select id="live-setlist-match" v-model="selectedId" class="control">
            <option value="">{{ t('Select...') }}</option>
            <option v-for="result in results" :key="result.id" :value="result.id">
              {{ [result.artist.name, result.eventDate, result.venue.name, result.venue.city].filter(Boolean).join(" · ") }}
            </option>
          </select>
          <ul v-if="!selected" class="sources">
            <li v-for="result in results" :key="result.id">
              <a :href="result.sourceUrl" target="_blank" rel="noopener noreferrer">
                {{ [result.artist.name, result.venue.name, result.venue.city].filter(Boolean).join(" · ") }} (setlist.fm)
              </a>
            </li>
          </ul>
        </div>

        <template v-if="selected">
          <div class="performance-meta">
            <a v-if="selected.artist.url" :href="selected.artist.url" target="_blank" rel="noopener noreferrer">
              {{ selected.artist.name }}
            </a>
            <span v-else>{{ selected.artist.name }}</span>
            <span>{{ selected.eventDate }}</span>
            <a v-if="selected.venue.url" :href="selected.venue.url" target="_blank" rel="noopener noreferrer">
              {{ venueLabel }}
            </a>
            <span v-else>{{ venueLabel }}</span>
          </div>
          <a :href="selected.sourceUrl" target="_blank" rel="noopener noreferrer">{{ t('Source: setlist.fm') }}</a>

          <p v-if="selected.info">{{ selected.info }}</p>
          <p v-if="!selected.sets.some((set) => set.songs.length)">
            {{ t('No songs are listed for this performance yet.') }}
          </p>
          <section v-for="(set, index) in selected.sets" :key="index">
            <h4 v-if="set.name || set.encore">
              {{ set.name || t('Encore {number}', { number: set.encore ?? 1 }) }}
            </h4>
            <ol>
              <li v-for="(song, songIndex) in set.songs" :key="songIndex">
                {{ song.name }}
                <span v-if="song.tape" class="muted"> · {{ t('Recording') }}</span>
                <span v-for="artist in [song.cover, song.guest].filter((entry) => entry != null)"
                  :key="artist.name" class="muted">
                  · <a v-if="artist.url" :href="artist.url" target="_blank" rel="noopener noreferrer">{{ artist.name }}</a>
                  <span v-else>{{ artist.name }}</span>
                </span>
                <small v-if="song.info" class="song-info">{{ song.info }}</small>
              </li>
            </ol>
          </section>
        </template>
      </template>
      <a v-if="!selected && results.length === 0" href="https://www.setlist.fm/" target="_blank" rel="noopener noreferrer">
        setlist.fm
      </a>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { isAxiosError } from "axios";
import { computed, onMounted, onUnmounted, ref } from "vue";
import { searchSetlists, type LiveSetlist } from "../../api/setlistApi";
import { t } from "../../i18n";

const props = defineProps<{ eventBandId: number; band: string }>();
defineEmits<{ close: [] }>();

const dialog = ref<HTMLDialogElement>();
const controller = new AbortController();
const loading = ref(true);
const error = ref("");
const results = ref<LiveSetlist[]>([]);
const selectedId = ref("");
const selected = computed(() => results.value.find((row) => row.id === selectedId.value));
const venueLabel = computed(() => [selected.value?.venue.name, selected.value?.venue.city].filter(Boolean).join(" · "));

onMounted(async () => {
  dialog.value?.showModal();
  try {
    results.value = await searchSetlists(props.eventBandId, controller.signal);
    if (results.value.length === 1) selectedId.value = results.value[0]!.id;
  } catch (cause) {
    if (controller.signal.aborted) return;
    const code = isAxiosError(cause) ? cause.response?.data?.code : undefined;
    if (code === "SETLIST_FM_NOT_CONFIGURED") error.value = "setlist.fm is not configured for this installation.";
    else if (code === "SETLIST_FM_RATE_LIMITED") error.value = "setlist.fm is receiving too many requests. Try again later.";
    else error.value = "Could not search setlist.fm. Try again later.";
  } finally {
    loading.value = false;
  }
});

onUnmounted(() => controller.abort());
</script>

<style scoped>
.live-setlist {
  width: min(620px, calc(100% - 24px));
  max-height: 88dvh;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 12px;
  color: var(--text);
  background: var(--card);
  overflow-wrap: anywhere;
}

.live-setlist::backdrop {
  background: rgb(0 0 0 / 45%);
}

header {
  position: sticky;
  top: 0;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--card);
}

h3, h4, p, ol, ul {
  margin: 0;
}

h4 {
  margin-bottom: 6px;
}

.content,
.matches {
  display: grid;
  gap: 12px;
}

.content {
  padding: 16px;
}

.control {
  min-height: 44px;
  min-width: 0;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text);
  background: var(--card);
  font: inherit;
}

button {
  cursor: pointer;
}

a {
  color: var(--accent);
}

.performance-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
}

.sources, ol {
  padding-inline-start: 1.5rem;
}

ol li + li,
.sources li + li {
  margin-top: 5px;
}

.muted,
.song-info {
  color: var(--muted);
}

.song-info {
  display: block;
}
</style>
