<template>
  <div v-if="open" class="backdrop" @click.self="$emit('close')">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="event-form-title">
      <div class="modal-header">
        <div id="event-form-title" class="title">{{ isUpdate ? t('Update concert event') : t('Add concert event') }}</div>
        <button class="close" type="button" @click="$emit('close')">{{ t('Close') }}</button>
      </div>

      <form class="modal-body" @submit.prevent="save" @invalid.capture="revealInvalidField">
        <div class="section grid">
          <div class="field">
            <label for="event-datetime">{{ t('Date & time') }} <span class="required">*</span></label>
            <input id="event-datetime" v-model="eventDatetime" type="datetime-local" required />
          </div>
          <div class="field">
            <label for="event-name">{{ t('Event name') }} <span class="required">*</span></label>
            <input id="event-name" v-model.trim="eventName" type="text" required />
          </div>
        </div>

        <VenueSection
          v-model:useNewVenue="useNewVenue"
          v-model:venueQuery="venueQuery"
          v-model:venueHoverRating="venueHoverRating"
          :venues="venues"
          :selected-venue-id="selectedVenueId"
          :lookup-ready="lookupReady"
          :venue-form="venueForm"
          :venue-type-options="venueTypeOptions"
          @select-venue="selectVenue"
          @clear-selected-venue="clearSelectedVenue"
        />

        <div class="section">
          <div class="section-title">{{ t('Bands') }}</div>

          <div v-for="(band, index) in bandEntries" :key="band.localId" class="band-entry">
            <label :for="`event-band-${band.localId}`">{{ t('Band') }}</label>
            <div class="band-header">
              <div class="field">
                <ExistingEntrySearch
                  v-if="band.mode === 'existing'"
                  :id="`event-band-${band.localId}`"
                  v-model:query="band.query"
                  :entries="bands"
                  :selected-id="band.selectedBandId"
                  :ready="lookupReady"
                  :placeholder="t('Search band...')"
                  :results-label="t('Matching bands')"
                  :clear-label="t('Clear band search')"
                  :create-label="band.query.trim() ? t('Create band “{name}”', { name: band.query.trim() }) : t('Create new band')"
                  :describe="describeBand"
                  @select="selectBand(band, $event)"
                  @change="band.selectedBandId = null"
                  @create="toggleBandMode(band)"
                />
                <template v-else>
                  <input
                    :id="`event-band-${band.localId}`"
                    v-model.trim="band.newBand.name"
                    type="text"
                    :placeholder="t('Band name')"
                    class="band-name-input"
                    required
                  />
                  <button type="button" class="lookup-action" @click="toggleBandMode(band)">
                    {{ t('Use existing band') }}
                  </button>
                </template>
              </div>
              <div class="band-actions">
                <button
                  type="button"
                  class="band-action band-main-act"
                  :aria-pressed="band.mainAct"
                  @click="band.mainAct = !band.mainAct"
                >
                  <span class="band-main-act-check" aria-hidden="true">✓</span>
                  {{ t('Main act') }}
                </button>
                <button
                  type="button"
                  class="band-action"
                  v-if="bandEntries.length > 1"
                  :disabled="index === 0"
                  @click="moveBandUp(index)"
                >
                  {{ t('Move up') }}
                </button>
                <button
                  type="button"
                  class="band-action"
                  v-if="bandEntries.length > 1"
                  :disabled="index === bandEntries.length - 1"
                  @click="moveBandDown(index)"
                >
                  {{ t('Move down') }}
                </button>
                <button type="button" class="band-action band-remove" @click="removeBand(index)">
                  {{ t('Remove') }}
                </button>
              </div>
            </div>

            <details class="optional-fields">
              <summary>{{ t('Performance and band details') }}</summary>
              <div class="field band-rating">
                <label>{{ t('Performance rating') }}</label>
                <div
                  class="star-rating"
                  role="radiogroup"
                  :aria-label="t('Event band rating')"
                  @mouseleave="clearBandHover(band)"
                >
                  <span v-for="star in 5" :key="star" class="star">
                    <span class="star-icon" :style="{ '--fill': `${bandStarFill(band, star)}%` }">
                      &#9733;
                    </span>
                    <button
                      type="button"
                      class="half left"
                      :aria-label="t('Set rating to {rating}', { rating: star * 2 - 1 })"
                      @click="setBandRating(band, star * 2 - 1)"
                      @mouseenter="setBandHover(band, star * 2 - 1)"
                    ></button>
                    <button
                      type="button"
                      class="half right"
                      :aria-label="t('Set rating to {rating}', { rating: star * 2 })"
                      @click="setBandRating(band, star * 2)"
                      @mouseenter="setBandHover(band, star * 2)"
                    ></button>
                  </span>
                  <button type="button" class="star-clear" @click="setBandRating(band, 0)">
                    {{ t('Clear') }}
                  </button>
                </div>
                <div class="rating-hint">{{ t('0-10 (half stars)') }}</div>
              </div>

              <div v-if="band.mode === 'new'" class="grid">
                <div class="field">
                  <label>{{ t('Genre') }}</label>
                  <input
                    v-model.trim="band.newBand.genre"
                    type="text"
                    class="band-input"
                    list="band-genre-options"
                  />
                </div>
                <div class="field">
                  <label>{{ t('Origin country') }}</label>
                  <input
                    v-model.trim="band.newBand.origin_country"
                    type="text"
                    class="band-input"
                    list="band-origin-options"
                  />
                </div>
                <div class="grid band-row full-row">
                  <div class="field">
                    <label>{{ t('Plex Link') }}</label>
                    <input v-model.trim="band.newBand.link" type="text" class="band-input" />
                  </div>
                  <div class="field">
                    <label>{{ t('Website') }}</label>
                    <input v-model.trim="band.newBand.website" type="text" class="band-input" />
                  </div>
                </div>
                <div class="field full-row">
                  <label>{{ t('Notes') }}</label>
                  <textarea
                    v-model.trim="band.newBand.notes"
                    rows="2"
                    class="band-textarea band-notes"
                  />
                </div>
              </div>
            </details>
          </div>

          <button type="button" class="secondary" @click="addBand">
            {{ bandEntries.length ? t('Add another band') : t('Add band') }}
          </button>
        </div>

        <EventSection
          v-model:eventRating="eventRating"
          v-model:eventNotes="eventNotes"
          v-model:eventTicketPrice="eventTicketPrice"
          v-model:eventHoverRating="eventHoverRating"
        />

        <div v-if="loadError" class="error">
          {{ t(loadError) }}
        </div>
        <div v-if="loadEventError" class="error">
          {{ t(loadEventError) }}
        </div>
        <div v-if="error" class="error" role="alert">
          {{ t(error) }}
        </div>

        <div class="modal-footer">
          <button type="button" class="ghost" @click="$emit('close')">{{ t('Cancel') }}</button>
          <button type="submit" class="primary" :disabled="saving">
            {{ saving ? t('Saving...') : isUpdate ? t('Update event') : t('Create event') }}
          </button>
        </div>

        <datalist id="band-genre-options">
          <option v-for="genre in bandGenreOptions" :key="genre" :value="genre" />
        </datalist>
        <datalist id="band-origin-options">
          <option v-for="origin in bandOriginOptions" :key="origin" :value="origin" />
        </datalist>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from "../i18n";
import { computed, nextTick, ref, watch } from "vue";
import EventSection from "./event-modal/EventSection.vue";
import ExistingEntrySearch from "./event-modal/ExistingEntrySearch.vue";
import VenueSection from "./event-modal/VenueSection.vue";
import type {
  ConcertBandDto,
  ConcertVenueDto,
  CreateConcertEventBundleDto,
  CreateConcertVenueDto,
} from "../api/types";
import {
  createConcertEventWithBands,
  getConcertEventById,
  getConcertBands,
  getConcertVenues,
  getEventBandsByEventIdDetails,
  updateConcertEventWithBands,
} from "../api/concertsApi";

const props = defineProps<{
  open: boolean;
  mode?: "create" | "update";
  eventId?: number | null;
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "created"): void;
  (e: "updated"): void;
}>();

const venues = ref<ConcertVenueDto[]>([]);
const bands = ref<ConcertBandDto[]>([]);
const loading = ref(false);
const lookupReady = computed(() => !loading.value && !loadError.value);
const loadError = ref<string | null>(null);
const loadEventError = ref<string | null>(null);
const isUpdate = computed(() => props.mode === "update");

const eventName = ref("");
const eventDatetime = ref(defaultEventDatetime());
const eventRating = ref("");
const eventNotes = ref("");
const eventTicketPrice = ref("");
const eventHoverRating = ref<number | null>(null);
const venueHoverRating = ref<number | null>(null);
const bandHoverRatings = ref<Record<number, number | null>>({});

const venueQuery = ref("");
const selectedVenueId = ref<number | null>(null);
const useNewVenue = ref(false);

const venueForm = ref({
  name: "",
  address: "",
  city: "",
  state: "",
  country: "",
  postal_code: "",
  type: "",
  indoor_outdoor: "",
  capacity: "",
  website: "",
  notes: "",
  latitude: "",
  longitude: "",
  rating: "",
});

const venueTypeOptions = [
  "Arena",
  "Theater",
  "Club",
  "Concert Hall",
  "Auditorium",
  "Studio",
  "Stadium",
  "Amphitheater",
  "Park",
  "Plaza",
  "Beach",
  "Festival Grounds",
  "Fairgrounds",
  "Camping Site",
  "Church or Cathedral",
  "Cultural Center",
  "Rooftop",
  "Barn",
  "Cruise Ship",
  "Museum or Gallery",
  "Warehouse",
  "Castle or Fortress",
  "Desert",
  "Underground Cave",
  "Airfield",
];

type BandEntry = {
  localId: number;
  mode: "existing" | "new";
  query: string;
  selectedBandId: number | null;
  mainAct: boolean;
  eventRating: string;
  newBand: {
    name: string;
    genre: string;
    origin_country: string;
    notes: string;
    link: string;
    website: string;
  };
};

let bandCounter = 0;

const bandEntries = ref<BandEntry[]>([createBandEntry()]);

const saving = ref(false);
const error = ref<string | null>(null);

const bandGenreOptions = computed(() => {
  const unique = new Map<string, string>();
  for (const band of bands.value) {
    const raw = toText(band.genre).trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!unique.has(key)) {
      unique.set(key, raw);
    }
  }
  return Array.from(unique.values()).sort((a, b) => a.localeCompare(b));
});

const bandOriginOptions = computed(() => {
  const unique = new Map<string, string>();
  for (const band of bands.value) {
    const raw = toText(band.origin_country).trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!unique.has(key)) {
      unique.set(key, raw);
    }
  }
  return Array.from(unique.values()).sort((a, b) => a.localeCompare(b));
});

watch(
  () => props.open,
  async (isOpen) => {
    if (!isOpen) {
      return;
    }

    resetForm();
    await ensureLookups();
    if (isUpdate.value && props.eventId) {
      await loadEventForEdit(props.eventId);
    }
  }
);

async function ensureLookups() {
  loading.value = true;
  loadError.value = null;

  try {
    const [venueList, bandList] = await Promise.all([
      getConcertVenues(),
      getConcertBands(),
    ]);
    venues.value = venueList;
    bands.value = bandList;
  } catch (e: any) {
    loadError.value = e?.message ?? "Failed to load venues and bands.";
  } finally {
    loading.value = false;
  }
}

async function loadEventForEdit(eventId: number) {
  loadEventError.value = null;

  try {
    const [event, eventBands] = await Promise.all([
      getConcertEventById(eventId),
      getEventBandsByEventIdDetails(eventId),
    ]);

    eventName.value = event.name ?? "";
    const rawDatetime = (event as any).datetime ?? (event as any).date ?? "";
    eventDatetime.value = fromSqlDatetime(rawDatetime);
    eventRating.value = event.rating !== null && event.rating !== undefined
      ? String(event.rating)
      : "";
    eventNotes.value = event.notes ?? "";
    const rawTicketPrice = (event as any).ticketPrice ?? (event as any).ticket_price ?? "";
    eventTicketPrice.value =
      rawTicketPrice !== null && rawTicketPrice !== undefined ? String(rawTicketPrice) : "";

    selectedVenueId.value = event.venue_id ?? null;
    const existingVenue = venues.value.find((venue) => venue.id === event.venue_id);
    venueQuery.value = existingVenue?.name ?? "";

    useNewVenue.value = false;

    const sortedBands = [...eventBands].sort((a, b) => {
      const orderA = a.runningOrder ?? Number.MAX_SAFE_INTEGER;
      const orderB = b.runningOrder ?? Number.MAX_SAFE_INTEGER;
      if (orderA === orderB) {
        return a.band_name.localeCompare(b.band_name);
      }
      return orderA - orderB;
    });

    if (sortedBands.length > 0) {
      bandEntries.value = sortedBands.map((band) => {
        const entry = createBandEntry();
        entry.mode = "existing";
        entry.query = band.band_name ?? "";
        entry.selectedBandId = band.band_id ?? null;
        entry.mainAct = Boolean(band.mainAct);
        entry.eventRating = band.rating !== null && band.rating !== undefined
          ? String(band.rating)
          : "";
        return entry;
      });
    }
  } catch (e: any) {
    loadEventError.value = e?.message ?? "Failed to load event details.";
  }
}

function defaultEventDatetime() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T19:00`;
}

function resetForm() {
  eventName.value = "";
  eventDatetime.value = defaultEventDatetime();
  eventRating.value = "";
  eventNotes.value = "";
  eventTicketPrice.value = "";
  venueQuery.value = "";
  selectedVenueId.value = null;
  useNewVenue.value = false;
  venueForm.value = {
    name: "",
    address: "",
    city: "",
    state: "",
    country: "",
    postal_code: "",
    type: "",
    indoor_outdoor: "",
    capacity: "",
    website: "",
    notes: "",
    latitude: "",
    longitude: "",
    rating: "",
  };
  bandEntries.value = [createBandEntry()];
  error.value = null;
  loadEventError.value = null;
}

function createBandEntry(): BandEntry {
  bandCounter += 1;
  return {
    localId: bandCounter,
    mode: "existing",
    query: "",
    selectedBandId: null,
    mainAct: false,
    eventRating: "",
    newBand: {
      name: "",
      genre: "",
      origin_country: "",
      notes: "",
      link: "",
      website: "",
    },
  };
}

function addBand() {
  bandEntries.value.push(createBandEntry());
}

function removeBand(index: number) {
  bandEntries.value.splice(index, 1);
}

function moveBandUp(index: number) {
  if (index <= 0) return;
  const entries = bandEntries.value;
  [entries[index - 1], entries[index]] = [entries[index], entries[index - 1]];
}

function moveBandDown(index: number) {
  const entries = bandEntries.value;
  if (index < 0 || index >= entries.length - 1) return;
  [entries[index], entries[index + 1]] = [entries[index + 1], entries[index]];
}

async function toggleBandMode(entry: BandEntry) {
  if (entry.mode === "existing") {
    entry.newBand.name = entry.query.trim();
    entry.mode = "new";
  } else {
    entry.query = entry.newBand.name;
    entry.mode = "existing";
  }
  await nextTick();
  document.getElementById(`event-band-${entry.localId}`)?.focus();
}

function describeBand(band: ConcertBandDto) {
  return [band.genre, band.origin_country].filter(Boolean).join(" · ");
}

function selectBand(entry: BandEntry, band: ConcertBandDto) {
  entry.selectedBandId = band.id;
  entry.query = band.name;
}

function selectVenue(venue: ConcertVenueDto) {
  selectedVenueId.value = venue.id;
  venueQuery.value = venue.name;
}

function clearSelectedVenue() {
  selectedVenueId.value = null;
}

function toSqlDatetime(value: string) {
  if (!value) return value;
  const [date, time] = value.split("T");
  if (!time) return value;
  const normalizedTime = time.length === 5 ? `${time}:00` : time;
  return `${date} ${normalizedTime}`;
}

function fromSqlDatetime(value: string) {
  const raw = toText(value).trim();
  if (!raw) return "";
  if (raw.includes("T")) {
    return raw.slice(0, 16);
  }
  const [date, time] = raw.split(" ");
  if (!time) return raw;
  return `${date}T${time.slice(0, 5)}`;
}

function toText(value: unknown) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : String(value);
}

function valueOrEmptyString(value: unknown) {
  const trimmed = toText(value).trim();
  return trimmed === "" ? "" : trimmed;
}

function valueOrUndefined(value: unknown) {
  const trimmed = toText(value).trim();
  return trimmed === "" ? undefined : trimmed;
}

function numberOrZero(value: unknown) {
  const trimmed = toText(value).trim();
  if (trimmed === "") return 0;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : 0;
}

function numberOrUndefined(value: unknown) {
  const trimmed = toText(value).trim();
  if (trimmed === "") return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : undefined;
}


function setBandRating(entry: BandEntry, value: number) {
  if (value <= 0) {
    entry.eventRating = "";
    return;
  }
  entry.eventRating = String(value);
}

function setBandHover(entry: BandEntry, value: number) {
  bandHoverRatings.value[entry.localId] = value;
}

function clearBandHover(entry: BandEntry) {
  bandHoverRatings.value[entry.localId] = null;
}

function bandStarFill(entry: BandEntry, starIndex: number) {
  const hoverValue = bandHoverRatings.value[entry.localId];
  const base = hoverValue ?? Number(entry.eventRating);
  if (!Number.isFinite(base)) {
    return 0;
  }
  const value = Math.max(0, Math.min(10, base));
  const starValue = Math.max(0, Math.min(2, value - (starIndex - 1) * 2));
  return (starValue / 2) * 100;
}

function revealInvalidField(event: Event) {
  if (event.target instanceof HTMLElement) {
    const section = event.target.closest("details");
    if (section) section.open = true;
  }
}

function validateForm() {
  if (!eventName.value.trim()) {
    return "Event name is required.";
  }
  if (!eventDatetime.value) {
    return "Event date and time is required.";
  }
  if (useNewVenue.value) {
    if (!venueForm.value.name.trim()) {
      return "Venue name is required.";
    }
  } else if (!selectedVenueId.value) {
    return "Please select an existing venue or create a new one.";
  }
  if (bandEntries.value.some((band) => band.mode === "existing" && band.query.trim() && !band.selectedBandId)) {
    return "Select a band from the suggestions or create it as a new band.";
  }

  return null;
}

async function save() {
  const validationError = validateForm();
  if (validationError) {
    error.value = validationError;
    return;
  }

  error.value = null;
  saving.value = true;

  try {
    const venuePayload: CreateConcertVenueDto | null = useNewVenue.value
      ? {
          name: venueForm.value.name.trim(),
          address: valueOrUndefined(venueForm.value.address),
          city: valueOrUndefined(venueForm.value.city),
          state: valueOrUndefined(venueForm.value.state),
          country: valueOrUndefined(venueForm.value.country),
          postal_code: numberOrZero(venueForm.value.postal_code),
          type: valueOrUndefined(venueForm.value.type),
          indoor_outdoor: valueOrUndefined(venueForm.value.indoor_outdoor) as
            | "indoor"
            | "outdoor"
            | "mixed"
            | undefined,
          capacity: numberOrZero(venueForm.value.capacity),
          website: valueOrUndefined(venueForm.value.website),
          notes: valueOrUndefined(venueForm.value.notes),
          latitude: valueOrUndefined(venueForm.value.latitude),
          longitude: valueOrUndefined(venueForm.value.longitude),
          rating: numberOrZero(venueForm.value.rating),
        }
      : null;

    const bandsPayload: Array<{
      bandId?: number;
      band?: {
        name: string;
        genre?: string;
        origin_country?: string;
        notes?: string;
        link?: string;
        website?: string;
      };
      mainAct: boolean;
      runningOrder: number;
      rating?: number;
    }> = [];

    let runningOrder = 1;
    for (const entry of bandEntries.value) {
      if (entry.mode === "existing") {
        if (entry.selectedBandId) {
          bandsPayload.push({
            bandId: entry.selectedBandId,
            mainAct: entry.mainAct,
            runningOrder,
            rating: numberOrUndefined(entry.eventRating),
          });
          runningOrder += 1;
        }
      } else if (entry.newBand.name.trim()) {
        const bandPayload = {
          name: entry.newBand.name.trim(),
          genre: valueOrUndefined(entry.newBand.genre),
          origin_country: valueOrUndefined(entry.newBand.origin_country),
          notes: valueOrUndefined(entry.newBand.notes),
          link: valueOrUndefined(entry.newBand.link),
          website: valueOrUndefined(entry.newBand.website),
        };
        bandsPayload.push({
          band: Object.fromEntries(
            Object.entries(bandPayload).filter(([, value]) => value !== undefined)
          ) as typeof bandPayload,
          mainAct: entry.mainAct,
          runningOrder,
          rating: numberOrUndefined(entry.eventRating),
        });
        runningOrder += 1;
      }
    }

    let payload: CreateConcertEventBundleDto;
    const eventPayload = {
      name: eventName.value.trim(),
      datetime: toSqlDatetime(eventDatetime.value),
      rating: numberOrZero(eventRating.value),
      notes: valueOrEmptyString(eventNotes.value),
      ticketPrice: numberOrUndefined(eventTicketPrice.value),
    };

    if (useNewVenue.value && venuePayload) {
      payload = {
        event: eventPayload,
        bands: bandsPayload,
        venue: venuePayload,
      };
    } else {
      payload = {
        event: eventPayload,
        bands: bandsPayload,
        venueId: selectedVenueId.value ?? undefined,
      };
    }

    if (isUpdate.value) {
      if (!props.eventId) {
        throw new Error("Missing event id.");
      }

      await updateConcertEventWithBands(props.eventId, payload);
      emit("updated");
    } else {
      await createConcertEventWithBands(payload);
      emit("created");
    }

    emit("close");
  } catch (e: any) {
    error.value = e?.message ?? "Failed to save event.";
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped src="./event-modal/eventModal.css"></style>


