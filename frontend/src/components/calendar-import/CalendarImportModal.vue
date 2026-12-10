<template>
  <dialog ref="dialog" class="calendar-import" aria-labelledby="calendar-import-title"
    @cancel.prevent="close" @close="$emit('close')">
    <div class="dialog-layout">
      <header>
        <h2 id="calendar-import-title">{{ t('Import calendar (.ics)') }}</h2>
        <button type="button" class="secondary" :disabled="saving" @click="close">{{ t('Close') }}</button>
      </header>

      <form class="import-form" @submit.prevent="importSelected">
        <div class="import-body">
          <div class="file-field">
            <label for="calendar-file">{{ t('Calendar file') }}</label>
            <input id="calendar-file" type="file" accept=".ics,text/calendar" :disabled="busy" @change="readFile" />
            <small>{{ t('Choose the calendar events you want to add as concerts.') }}</small>
          </div>

          <p v-if="reading || loading" role="status">{{ t('Loading…') }}</p>
          <div v-if="lookupFailed">
            <p role="alert">{{ t('Could not load concerts and venues for import.') }}</p>
            <button type="button" class="secondary" @click="loadLookups">{{ t('Try again') }}</button>
          </div>
          <p v-if="fileError" role="alert">{{ t(fileError) }}</p>
          <p v-if="bandsUnavailable" class="muted" role="status">
            {{ t('Band suggestions could not be loaded. You can still import the concerts.') }}
          </p>
          <p v-if="skippedEvents" class="muted">
            {{ t('Skipped events: {count}. Recurring, cancelled and incomplete events are skipped.', { count: skippedEvents }) }}
          </p>
          <p v-if="loadedFile && !rows.length && !fileError">{{ t('No importable calendar events found.') }}</p>

          <fieldset v-if="rows.length" class="event-fieldset" :disabled="busy || lookupFailed">
            <legend>{{ t('Calendar events') }}</legend>
            <ol class="event-list">
              <li v-for="row in rows.slice(0, visibleCount)" :key="row.id" class="event-row">
                <label class="event-label">
                  <input v-model="row.selected" type="checkbox" :disabled="Boolean(row.done)" />
                  <span>
                    <strong>{{ row.name }}</strong>
                    <small>{{ [formatDate(row.date), row.time.slice(0, 5), row.location].filter(Boolean).join(" · ") }}</small>
                    <small v-if="row.done">{{ t(row.done === 'imported' ? 'Imported' : 'Already in ConcertTracker') }}</small>
                  </span>
                </label>

                <div v-if="row.selected" class="date-fields">
                  <label>
                    {{ t('Date') }}
                    <input v-model="row.date" type="date" min="1000-01-01" max="9999-12-31" required />
                  </label>
                  <label>
                    {{ t('Start time') }}
                    <input v-model="row.time" type="time" step="1" required />
                  </label>
                </div>
                <small v-if="row.selected && !row.time" class="event-hint">
                  {{ t('This event has no start time. Enter one to import it.') }}
                </small>
                <fieldset v-if="row.selected && bandSuggestions[row.id]?.length" class="band-suggestions">
                  <legend>{{ t('Bands found in the title') }}</legend>
                  <label v-for="band in bandSuggestions[row.id]" :key="band.id" class="suggested-band">
                    <input v-model="row.bandIds" type="checkbox" :value="band.id" />
                    <span>
                      {{ band.name }}
                      <small v-if="band.genre || band.origin_country">
                        {{ [band.genre, band.origin_country].filter(Boolean).join(" · ") }}
                      </small>
                    </span>
                  </label>
                </fieldset>
                <small v-if="row.failed" class="event-hint" role="alert">{{ t('Could not import this concert.') }}</small>
              </li>
            </ol>
            <button v-if="visibleCount < rows.length" type="button" class="secondary" @click="visibleCount += pageSize">
              {{ t('Show more events') }}
            </button>
          </fieldset>

          <fieldset v-if="selectedVenues.length" class="venue-fieldset" :disabled="busy">
            <legend>{{ t('Match venues') }}</legend>
            <div v-for="choice in selectedVenues" :key="choice.id" class="venue-choice">
              <label :for="`calendar-venue-${choice.id}`">
                {{ choice.location || t('Venue for {name}', { name: choice.eventName }) }}
              </label>
              <ExistingEntrySearch
                v-if="!choice.create"
                :id="`calendar-venue-${choice.id}`"
                v-model:query="choice.query"
                :entries="venues"
                :selected-id="choice.venueId"
                :ready="!loading && !lookupFailed"
                :placeholder="t('Start typing a venue name...')"
                :results-label="t('Matching venues')"
                :clear-label="t('Clear venue search')"
                :create-label="t('Create new venue')"
                :describe="describeVenue"
                @select="selectVenue(choice, $event)"
                @change="choice.venueId = null"
                @create="createVenue(choice)"
              />
              <template v-else>
                <input :id="`calendar-venue-${choice.id}`" v-model.trim="choice.newName"
                  type="text" :placeholder="t('New venue name')" required />
                <button type="button" class="secondary" @click="useExistingVenue(choice)">
                  {{ t('Use existing venue') }}
                </button>
              </template>
            </div>
            <label v-if="selectedHasDescriptions" class="notes-option">
              <input v-model="includeNotes" type="checkbox" />
              {{ t('Import calendar descriptions as notes') }}
            </label>
          </fieldset>
        </div>

        <footer>
          <p v-if="status" role="status">{{ status }}</p>
          <button type="submit" class="primary" :disabled="!canImport">
            {{ saving ? t('Importing…') : t('Import selected ({count})', { count: selectedRows.length }) }}
          </button>
        </footer>
      </form>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { createConcertEventWithBands, getConcertBands, getConcertEvents, getConcertVenues } from "../../api/concertsApi";
import type { ConcertBandDto, ConcertEventDto, ConcertVenueDto } from "../../api/types";
import { formatDate, t } from "../../i18n";
import ExistingEntrySearch from "../event-modal/ExistingEntrySearch.vue";
import { normalizeSearchName } from "../event-modal/entrySearch";
import { calendarSqlDatetime, parseCalendar, type CalendarEvent } from "./parseCalendar";

const emit = defineEmits<{ close: []; imported: [] }>();

interface ImportRow extends CalendarEvent {
  id: number;
  venueKey: string;
  selected: boolean;
  bandIds: number[];
  failed: boolean;
  done?: "imported" | "duplicate";
}

interface VenueChoice {
  id: number;
  location: string;
  eventName: string;
  query: string;
  venueId: number | null;
  create: boolean;
  newName: string;
}

const fileLimit = 5 * 1024 * 1024;
const pageSize = 50;
const dialog = ref<HTMLDialogElement>();
const rows = ref<ImportRow[]>([]);
const visibleCount = ref(pageSize);
const venues = ref<ConcertVenueDto[]>([]);
const bands = ref<ConcertBandDto[]>([]);
const bandsUnavailable = ref(false);
const savedEvents = ref<Set<string>>(new Set());
const choices = ref(new Map<string, VenueChoice>());
const includeNotes = ref(false);
const reading = ref(false);
const loading = ref(false);
const saving = ref(false);
const loadedFile = ref(false);
const skippedEvents = ref(0);
const fileError = ref("");
const lookupFailed = ref(false);
const result = ref<{ imported: number; duplicates: number; failed: number }>();

const busy = computed(() => reading.value || loading.value || saving.value);
const selectedRows = computed(() => rows.value.filter((row) => row.selected && !row.done));
const bandMatchers = computed(() => bands.value.flatMap((band) => {
  const name = normalizeSearchName(band.name);
  if (!name) return [];
  const literalName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(String.raw`(?:^|[^\p{L}\p{N}])(${literalName})(?![\p{L}\p{N}])`, "u");
  return [{ band, pattern }];
}));

const bandSuggestions = computed(() => Object.fromEntries(selectedRows.value.map((row) => {
  const title = normalizeSearchName(row.name);
  const hits = bandMatchers.value.flatMap(({ band, pattern }) => {
    const match = pattern.exec(title);
    return match ? [{ band, index: match.index + match[0].length - match[1]!.length }] : [];
  });
  hits.sort((a, b) => a.index - b.index || b.band.name.length - a.band.name.length);
  return [row.id, hits.map(({ band }) => band)];
})));

const selectedVenues = computed(() => {
  const keys = new Set(selectedRows.value.map(({ venueKey }) => venueKey));
  return [...keys].map((key) => choices.value.get(key)!);
});
const selectedHasDescriptions = computed(() => selectedRows.value.some(({ description }) => description));
const canImport = computed(() =>
  !busy.value && !lookupFailed.value && selectedRows.value.length > 0 &&
  selectedRows.value.every(({ date, time }) => calendarSqlDatetime(date, time)) &&
  selectedVenues.value.every((choice) => choice.create ? choice.newName.trim() : choice.venueId !== null),
);

const status = computed(() => {
  if (saving.value) return t("Importing…");
  if (!result.value) return "";
  return [
    t("Imported: {count}", { count: result.value.imported }),
    result.value.duplicates ? t("Already present: {count}", { count: result.value.duplicates }) : "",
    result.value.failed ? t("Failed: {count}", { count: result.value.failed }) : "",
  ].filter(Boolean).join(" · ");
});

function eventKey(name: string, datetime: string, venueId: number) {
  return JSON.stringify([name.trim().toLowerCase(), datetime.slice(0, 19).replace("T", " "), venueId]);
}

function existingEventKey(event: ConcertEventDto) {
  return eventKey(event.name, event.datetime_local ?? event.datetime, event.venue_id);
}

async function loadLookups() {
  loading.value = true;
  lookupFailed.value = false;
  try {
    const [existingVenues, concerts, existingBands] = await Promise.all([
      getConcertVenues(), getConcertEvents(), getConcertBands().catch(() => undefined),
    ]);
    bands.value = existingBands ?? [];
    bandsUnavailable.value = existingBands === undefined;
    venues.value = existingVenues;
    savedEvents.value = new Set(concerts.map(existingEventKey));
  } catch {
    lookupFailed.value = true;
  } finally {
    loading.value = false;
  }
}

function describeVenue(venue: ConcertVenueDto) {
  return [venue.city, venue.address].filter(Boolean).join(" · ");
}

function selectVenue(choice: VenueChoice, venue: ConcertVenueDto) {
  choice.venueId = venue.id;
  choice.query = venue.name;
  choice.create = false;
}

async function createVenue(choice: VenueChoice) {
  choice.newName = choice.query.trim();
  choice.create = true;
  await nextTick();
  document.getElementById(`calendar-venue-${choice.id}`)?.focus();
}

async function useExistingVenue(choice: VenueChoice) {
  choice.query = choice.newName;
  choice.create = false;
  await nextTick();
  document.getElementById(`calendar-venue-${choice.id}`)?.focus();
}

function setPreview(events: CalendarEvent[]) {
  const exactMatches = new Map<string, ConcertVenueDto[]>();
  for (const venue of venues.value) {
    const key = venue.name.trim().toLowerCase();
    const matches = exactMatches.get(key) ?? [];
    matches.push(venue);
    exactMatches.set(key, matches);
  }
  rows.value = events.map((event, id) => {
    const locationKey = event.location.toLowerCase();
    const venueKey = event.location ? `location:${locationKey}` : `event:${id}`;
    if (!choices.value.has(venueKey)) {
      const matches = exactMatches.get(locationKey);
      const match = matches?.length === 1 ? matches[0] : undefined;
      choices.value.set(venueKey, {
        id, location: event.location, eventName: event.name,
        query: match?.name ?? event.location, venueId: match?.id ?? null,
        create: false, newName: "",
      });
    }
    return { ...event, id, venueKey, selected: false, bandIds: [], failed: false };
  });
}

async function readFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  fileError.value = "";
  result.value = undefined;
  loadedFile.value = false;
  skippedEvents.value = 0;
  visibleCount.value = pageSize;
  rows.value = [];
  choices.value.clear();
  if (file.size > fileLimit) {
    fileError.value = "Calendar files can be up to 5 MiB.";
    input.value = "";
    return;
  }

  reading.value = true;
  try {
    const preview = parseCalendar(await file.text());
    skippedEvents.value = preview.skipped;
    setPreview(preview.events);
    loadedFile.value = true;
  } catch {
    fileError.value = "Could not read this iCalendar file.";
    input.value = "";
  } finally {
    reading.value = false;
  }
}

async function importSelected() {
  if (!canImport.value) return;
  const report = { imported: 0, duplicates: 0, failed: 0 };
  saving.value = true;
  try {
    for (const row of selectedRows.value) {
      row.failed = false;
      const choice = choices.value.get(row.venueKey)!;
      const datetime = calendarSqlDatetime(row.date, row.time)!;
      if (choice.venueId !== null && savedEvents.value.has(eventKey(row.name, datetime, choice.venueId))) {
        row.done = "duplicate";
        row.selected = false;
        report.duplicates++;
        continue;
      }

      try {
        const bandEntries = (bandSuggestions.value[row.id] ?? [])
          .filter(({ id }) => row.bandIds.includes(id))
          .map(({ id }, index) => ({ bandId: id, runningOrder: index + 1 }));
        const response = await createConcertEventWithBands({
          event: { name: row.name, datetime, notes: includeNotes.value ? row.description || undefined : undefined },
          ...(choice.create ? { venue: { name: choice.newName.trim() } } : { venueId: choice.venueId! }),
          bands: bandEntries,
        });
        if (choice.create) {
          const venue = { id: response.venueId, name: choice.newName.trim() };
          venues.value.push(venue);
          selectVenue(choice, venue);
        }
        savedEvents.value.add(eventKey(row.name, datetime, response.venueId));
        row.done = "imported";
        row.selected = false;
        report.imported++;
      } catch {
        row.failed = true;
        report.failed++;
      }
    }
  } finally {
    saving.value = false;
    result.value = report;
    if (report.imported > 0) emit("imported");
  }
}

function close() {
  if (!saving.value) dialog.value?.close();
}

onMounted(() => {
  dialog.value?.showModal();
  void loadLookups();
});
</script>

<style scoped>
.calendar-import {
  width: min(720px, calc(100% - 24px));
  max-height: 92dvh;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--card);
  color: var(--text);
}

.calendar-import::backdrop {
  background: rgb(0 0 0 / 45%);
}

.dialog-layout,
.import-form {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.dialog-layout {
  max-height: inherit;
}

header,
footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 12px 16px;
}

header {
  border-bottom: 1px solid var(--border);
}

footer {
  justify-content: flex-end;
  border-top: 1px solid var(--border);
}

header h2,
p {
  margin: 0;
}

header h2 {
  font-size: 1.15rem;
}

.import-body {
  display: grid;
  gap: 16px;
  min-height: 0;
  padding: 16px;
  overflow: auto;
  overscroll-behavior: contain;
}

.file-field,
.venue-choice {
  display: grid;
  gap: 6px;
  min-width: 0;
}

label,
legend {
  font-weight: 600;
}

fieldset {
  display: grid;
  gap: 12px;
  min-width: 0;
  padding: 12px;
  margin: 0;
  border: 1px solid var(--border);
  border-radius: 10px;
}

.event-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.event-row {
  overflow-wrap: anywhere;
}

.event-row + .event-row,
.venue-choice + .venue-choice {
  border-top: 1px solid var(--border);
  padding-top: 8px;
}

.event-label,
.notes-option {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.event-label {
  min-height: 44px;
  padding: 6px 0;
  cursor: pointer;
}

.event-label small,
.event-hint {
  display: block;
}

.date-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 0 10px 24px;
}

.band-suggestions {
  gap: 4px;
  margin: 0 0 10px 24px;
  padding-block: 4px;
}

.suggested-band {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 0;
  cursor: pointer;
}

.suggested-band small {
  display: block;
}

.date-fields label {
  display: grid;
  gap: 4px;
}

small,
.muted {
  font-weight: 400;
  color: var(--muted);
}

.event-hint {
  color: var(--danger);
  padding: 0 0 8px 24px;
}

input:not([type="checkbox"]),
button {
  max-width: 100%;
  min-height: 44px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card);
  color: var(--text);
  font: inherit;
}

button.primary {
  background: var(--accent);
  color: var(--card);
}

button:not(:disabled) {
  cursor: pointer;
}

button:disabled {
  opacity: 0.6;
}

@media (max-width: 600px) {
  .calendar-import {
    width: 100%;
    max-width: 100%;
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0;
  }

  .dialog-layout {
    height: 100%;
  }

  .import-form {
    flex: 1;
  }

  .import-body {
    flex: 1;
  }
}
</style>
