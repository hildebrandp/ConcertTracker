<template>
  <section class="section performances" aria-labelledby="concert-performances">
    <h3 id="concert-performances" class="section-title">{{ t('Performances') }}</h3>
    <ul v-if="bands.length" class="list">
      <li v-for="band in bands" :key="band.eventBandId ?? band.id" class="performance">
        <div class="performance-heading">
          <button type="button" class="band-link" @click="$emit('show-band', band.id)">
            {{ band.name }}
          </button>
          <span v-if="band.mainAct" class="muted">{{ t('Main act') }}</span>
          <span v-if="band.rating != null" class="band-rating">{{ band.rating }}/10</span>
        </div>

        <details v-if="band.setlist?.trim()" class="performance-setlist" open>
          <summary>{{ t('Setlist') }}</summary>
          <ol>
            <li v-for="(song, index) in setlistSongs(band)" :key="index">{{ song }}</li>
          </ol>
          <button v-if="band.eventBandId" type="button" class="setlist-button" @click="$emit('edit-setlist', band)">
            {{ t('Edit setlist') }}
          </button>
        </details>
        <button v-else-if="band.eventBandId" type="button" class="setlist-button" @click="$emit('edit-setlist', band)">
          {{ t('Add setlist') }}
        </button>
        <button v-if="band.eventBandId" type="button" class="setlist-button search-setlist"
          @click="searchTarget = { id: band.eventBandId, name: band.name }">
          {{ t('Search setlist.fm') }}
        </button>
      </li>
    </ul>
    <p v-else class="muted">{{ t('No performances recorded.') }}</p>
    <LiveSetlistDialog v-if="searchTarget" :event-band-id="searchTarget.id" :band="searchTarget.name"
      @close="searchTarget = undefined" />
  </section>
</template>

<script setup lang="ts">
import { ref } from "vue";
import LiveSetlistDialog from "./LiveSetlistDialog.vue";
import { t } from "../../i18n";
import type { ConcertDetailsDto } from "../../api/types";

type EventBandEntry = ConcertDetailsDto["bands"][number];
const searchTarget = ref<{ id: number; name: string }>();

defineProps<{
  bands: EventBandEntry[];
  setlistSongs: (band: EventBandEntry) => string[];
}>();

defineEmits<{
  (e: "show-band", bandId: number): void;
  (e: "edit-setlist", band: EventBandEntry): void;
}>();
</script>

<style scoped src="./concertDetails.css"></style>

<style scoped>
.section-title {
  margin-top: 0;
  font-size: 1rem;
}

.performance + .performance {
  border-top: 1px solid var(--border);
  margin-top: 10px;
  padding-top: 10px;
}

.performance-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
}

.performance-heading .band-link {
  min-width: 0;
  overflow-wrap: anywhere;
}

.performance-heading .band-rating {
  margin-left: auto;
}

.performance-setlist summary,
.setlist-button {
  padding: 8px 0;
  color: var(--accent);
  cursor: pointer;
}

.setlist-button {
  background: transparent;
  border: 0;
  text-decoration: underline;
}

.search-setlist {
  display: block;
}

.performance-setlist ol {
  margin: 4px 0;
  padding-left: 1.75rem;
  overflow-wrap: anywhere;
}
</style>
