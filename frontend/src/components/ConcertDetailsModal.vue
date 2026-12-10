<template>
  <div v-if="open" class="backdrop" @click.self="$emit('close')">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="concert-details-title">
      <div class="modal-header">
        <div class="title">
          <h2 id="concert-details-title" class="name">{{ details?.name ?? t('Concert details') }}</h2>
          <div class="meta" v-if="details">
            <span class="meta-item">{{ formatDate(details.date) }}</span>
            <button
              v-if="details.venueName && details.venueId"
              type="button"
              class="meta-link"
              @click="$emit('show-venue', details.venueId)"
            >
              {{ details.venueName }}
            </button>
            <span v-else-if="details.venueName" class="meta-item">{{ details.venueName }}</span>
            <span v-if="details.rating != null" class="meta-item">{{ t('Rating') }} {{ details.rating }}/10</span>
            <span class="star-readonly" v-if="details.rating !== null && details.rating !== undefined">
              <span
                v-for="star in 5"
                :key="star"
                class="star-icon"
                :style="{ '--fill': `${starFillValue(star, details.rating)}%` }"
              >
                &#9733;
              </span>
            </span>
          </div>
          <div v-else class="meta muted">{{ t('Loading...') }}</div>
        </div>

        <button class="close" type="button" @click="$emit('close')">{{ t('Close') }}</button>
      </div>

      <div class="modal-body">
        <ConcertParticipantsPanel
          :details="details"
          :available-participants="availableParticipants"
          :participant-name="participantName"
          :participant-adding="participantAdding"
          :participant-error="participantError"
          :participant-removing="participantRemoving"
          @update:participantName="participantName = $event"
          @add-participant="addParticipant"
          @remove-participant="removeParticipant"
        />

        <ConcertDetailsBands
          v-if="details"
          :key="details.id"
          :bands="sortedBands"
          :setlist-songs="setlistSongs"
          @show-band="$emit('show-band', $event)"
          @edit-setlist="openSetlist"
        />

        <div v-if="error" class="error">
          {{ t(error) }}
        </div>

        <div v-if="details" class="modal-footer">
          <button type="button" class="danger" @click="$emit('delete-event')">
            {{ t('Delete event') }}
          </button>
          <button type="button" class="secondary" @click="$emit('update-event')">
            {{ t('Update event') }}
          </button>
        </div>
      </div>
    </div>
  </div>
  <SetlistModal
    :open="setlistOpen"
    :band="setlistBand"
    :setlist-display="setlistDisplay"
    :setlist-date="setlistDate"
    :setlist-edit-open="setlistEditOpen"
    :setlist-draft="setlistDraft"
    :setlist-saving="setlistSaving"
    :setlist-error="setlistError"
    @close="closeSetlist"
    @start-edit="startEditSetlist"
    @cancel-edit="cancelEditSetlist"
    @save="saveSetlist"
    @update:setlistDraft="setlistDraft = $event"
  />
</template>

<script setup lang="ts">
import { formatDate, t } from "../i18n";
import { computed, ref, toRefs, watch } from "vue";
import type { ConcertDetailsDto } from "../api/types";
import type { ConcertParticipantDto } from "../api/types";
import ConcertDetailsBands from "./concert-details/ConcertDetailsBands.vue";
import ConcertParticipantsPanel from "./concert-details/ConcertParticipantsPanel.vue";
import SetlistModal from "./concert-details/SetlistModal.vue";
import {
  createConcertParticipant,
  createEventParticipant,
  deleteEventParticipant,
  getConcertParticipants,
  updateEventBand,
} from "../api/concertsApi";

const emit = defineEmits<{
  (e: "close"): void;
  (e: "show-venue", venueId: number): void;
  (e: "show-band", bandId: number): void;
  (e: "refresh-details"): void;
  (e: "update-event"): void;
  (e: "delete-event"): void;
  (e: "participant-added", payload: {
    eventId: number;
    participantId: number;
    participantName: string;
    isNew: boolean;
  }): void;
  (e: "participant-removed", payload: { eventId: number; participantId: number }): void;
}>();

const props = defineProps<{
  open: boolean;
  details: ConcertDetailsDto | null;
  error: string | null;
}>();

const { open, details, error } = toRefs(props);

const sortedBands = computed(() => {
  if (!details.value) return [];
  return [...details.value.bands].sort((a, b) => {
    const orderA = a.runningOrder ?? Number.MAX_SAFE_INTEGER;
    const orderB = b.runningOrder ?? Number.MAX_SAFE_INTEGER;
    return orderA - orderB || a.name.localeCompare(b.name);
  });
});

type EventBandEntry = ConcertDetailsDto["bands"][number];

const setlistOpen = ref(false);
const setlistEditOpen = ref(false);
const setlistBand = ref<EventBandEntry | null>(null);
const setlistDraft = ref("");
const setlistError = ref<string | null>(null);
const setlistSaving = ref(false);
const participants = ref<ConcertParticipantDto[]>([]);
const participantAdding = ref(false);
const participantName = ref("");
const participantError = ref<string | null>(null);
const participantRemoving = ref<Record<number, boolean>>({});

const setlistDisplay = computed(() => setlistBand.value ? setlistSongs(setlistBand.value) : []);
const setlistDate = computed(() => {
  if (!details.value?.date) return "";
  return formatDate(details.value.date);
});

const availableParticipants = computed(() => {
  const existing = new Set(
    (details.value?.participatedWith ?? []).map((entry) => entry.id)
  );
  return participants.value
    .filter((participant) => !existing.has(participant.id))
    .sort((a, b) => a.name.localeCompare(b.name));
});

function starFillValue(starIndex: number, rating: number) {
  const value = Math.max(0, Math.min(10, rating));
  const starValue = Math.max(0, Math.min(2, value - (starIndex - 1) * 2));
  return (starValue / 2) * 100;
}

function openSetlist(band: EventBandEntry) {
  setlistBand.value = band;
  setlistOpen.value = true;
  startEditSetlist();
}

function closeSetlist() {
  setlistOpen.value = false;
  setlistEditOpen.value = false;
  setlistBand.value = null;
  setlistDraft.value = "";
  setlistError.value = null;
}

watch(
  open,
  async (isOpen) => {
    if (!isOpen) {
      closeSetlist();
      return;
    }
    participantError.value = null;
    try {
      participants.value = await getConcertParticipants();
    } catch (e: any) {
      participantError.value = e?.message ?? "Failed to load participants.";
    }
  },
  { immediate: true }
);

function normalizeSetlistLines(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function stripSetlistNumbers(text: string) {
  return normalizeSetlistLines(text)
    .map((line) => line.replace(/^\s*\d+[\.\)]\s*/, ""))
    .join("\n");
}

function buildNumberedSetlist(text: string) {
  const lines = normalizeSetlistLines(text).map((line) =>
    line.replace(/^\s*\d+[\.\)]\s*/, "")
  );
  return lines.map((line, index) => `${index + 1}. ${line}`).join("\n");
}

function setlistSongs(band: EventBandEntry) {
  return normalizeSetlistLines(band.setlist ?? "").map((line) => line.replace(/^\s*\d+[\.\)]\s*/, ""));
}

function startEditSetlist() {
  if (!setlistBand.value) return;
  setlistDraft.value = stripSetlistNumbers(setlistBand.value.setlist ?? "");
  setlistError.value = null;
  setlistEditOpen.value = true;
}

function cancelEditSetlist() {
  setlistEditOpen.value = false;
  setlistError.value = null;
  if (setlistBand.value) {
    setlistDraft.value = stripSetlistNumbers(setlistBand.value.setlist ?? "");
  } else {
    setlistDraft.value = "";
  }
}

async function saveSetlist() {
  if (!details.value || !setlistBand.value) return;
  if (!setlistBand.value.eventBandId) {
    setlistError.value = "Missing event band id for setlist update.";
    return;
  }

  const normalized = buildNumberedSetlist(setlistDraft.value);

  setlistSaving.value = true;
  setlistError.value = null;
  try {
    const payload: {
      event_id: number;
      band_id: number;
      setlist?: string | null;
      rating?: number;
      mainAct?: boolean;
      runningOrder?: number | null;
    } = {
      event_id: details.value.id,
      band_id: setlistBand.value.id,
      setlist: normalized,
      mainAct: Boolean(setlistBand.value.mainAct),
      runningOrder: setlistBand.value.runningOrder ?? null,
    };
    if (setlistBand.value.rating !== null && setlistBand.value.rating !== undefined) {
      payload.rating = setlistBand.value.rating;
    }
    await updateEventBand(setlistBand.value.eventBandId, payload);
    setlistBand.value.setlist = normalized;
    setlistEditOpen.value = false;
    emit("refresh-details");
  } catch (e: any) {
    setlistError.value = e?.message ?? "Failed to save setlist.";
  } finally {
    setlistSaving.value = false;
  }
}

async function addParticipant() {
  if (!details.value) return;
  const name = participantName.value.trim();
  if (!name) {
    participantError.value = "Enter a participant name.";
    return;
  }

  const alreadyAdded = details.value.participatedWith.some(
    (entry) => entry.displayName.toLowerCase() === name.toLowerCase()
  );
  if (alreadyAdded) {
    participantError.value = "Participant already added.";
    return;
  }

  participantAdding.value = true;
  participantError.value = null;

  try {
    const existing = participants.value.find(
      (participant) => participant.name.toLowerCase() === name.toLowerCase()
    );
    const participantId =
      existing?.id ??
      (await createConcertParticipant({
        name,
        notes: "",
      }));
    const isNew = !existing;
    if (isNew) {
      participants.value.push({ id: participantId, name, notes: "" });
    }
    await createEventParticipant({
      participant_id: participantId,
      event_id: details.value.id,
    });
    participantName.value = "";
    emit("participant-added", {
      eventId: details.value.id,
      participantId,
      participantName: name,
      isNew,
    });
    emit("refresh-details");
  } catch (e: any) {
    participantError.value = e?.message ?? "Failed to add participant.";
  } finally {
    participantAdding.value = false;
  }
}

async function removeParticipant(participant: { id: number; displayName: string }) {
  if (!details.value) return;
  const ok = window.confirm(
    t('Remove "{name}" from this event?', { name: participant.displayName })
  );
  if (!ok) return;
  participantRemoving.value = {
    ...participantRemoving.value,
    [participant.id]: true,
  };
  participantError.value = null;
  try {
    await deleteEventParticipant({
      participant_id: participant.id,
      event_id: details.value.id,
    });
    emit("participant-removed", {
      eventId: details.value.id,
      participantId: participant.id,
    });
    emit("refresh-details");
  } catch (e: any) {
    participantError.value = e?.message ?? "Failed to remove participant.";
  } finally {
    participantRemoving.value = {
      ...participantRemoving.value,
      [participant.id]: false,
    };
  }
}
</script>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 18px;
}

.modal {
  width: min(860px, 100%);
  background: var(--card);
  border-radius: 12px;
  border: 1px solid var(--border);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  max-height: 90dvh;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
}

.title .name {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 25px;
  font-weight: 700;
  color: var(--text);
}

.meta {
  margin-top: 4px;
  font-size: 12px;
  color: var(--muted);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.meta-link {
  border: none;
  background: none;
  padding: 0;
  font: inherit;
  color: var(--accent);
  text-decoration: underline;
  cursor: pointer;
}

.star-readonly {
  display: inline-flex;
  gap: 4px;
}

.star-icon {
  position: relative;
  font-size: 16px;
  line-height: 1;
  color: rgba(0, 0, 0, 0.2);
}

.star-icon::after {
  content: "\2605";
  position: absolute;
  inset: 0;
  width: var(--fill, 0%);
  overflow: hidden;
  color: #f5a623;
}

.close {
  border: 1px solid var(--border);
  background: var(--card);
  border-radius: 10px;
  padding: 8px 10px;
  cursor: pointer;
}

.modal-body {
  padding: 16px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  overflow: auto;
  overscroll-behavior: contain;
  gap: 16px;
}

.muted {
  color: rgba(0, 0, 0, 0.55);
  font-size: 13px;
}

.error {
  grid-column: 1 / -1;
  border: 1px solid rgba(180, 0, 0, 0.35);
  background: rgba(180, 0, 0, 0.06);
  padding: 10px 12px;
  border-radius: 10px;
}

.modal-footer {
  grid-column: 1 / -1;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.primary {
  background: #111;
  color: #fff;
  border: 1px solid #111;
  border-radius: 10px;
  padding: 8px 12px;
  cursor: pointer;
}

.secondary {
  border: 1px solid rgba(0, 0, 0, 0.2);
  background: #fff;
  border-radius: 10px;
  padding: 8px 12px;
  cursor: pointer;
}

.danger {
  border: 1px solid rgba(180, 0, 0, 0.4);
  background: rgba(180, 0, 0, 0.08);
  color: #7a0b0b;
  border-radius: 10px;
  padding: 8px 12px;
  cursor: pointer;
}

@media (max-width: 720px) {
  .backdrop {
    padding: 0;
  }

  .modal {
    width: 100%;
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0;
  }

  .modal-header {
    gap: 8px;
  }

  .close,
  .modal-footer button {
    min-height: 44px;
  }

  .modal-footer {
    flex-wrap: wrap;
  }
}
</style>



