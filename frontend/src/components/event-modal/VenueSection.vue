<template>
  <div class="section">
    <div class="section-title">{{ t('Venue') }}</div>
    <div v-if="!useNewVenueModel" class="field">
      <label for="venue-search">
        {{ t('Search venue') }} <span class="required">*</span>
      </label>
      <ExistingEntrySearch
        id="venue-search"
        v-model:query="venueQueryModel"
        :entries="venues"
        :selected-id="selectedVenueId"
        :ready="lookupReady"
        :placeholder="t('Start typing a venue name...')"
        :results-label="t('Matching venues')"
        :clear-label="t('Clear venue search')"
        :create-label="venueQueryModel.trim() ? t('Create venue “{name}”', { name: venueQueryModel.trim() }) : t('Create new venue')"
        :describe="describeVenue"
        @select="emit('select-venue', $event)"
        @change="emit('clear-selected-venue')"
        @create="createNewVenue"
      />
    </div>
    <button v-else type="button" class="lookup-action" @click="useExistingVenue">
      {{ t('Use existing venue') }}
    </button>

    <div v-if="useNewVenueModel" class="venue-grid">
      <div class="grid venue-row">
        <div class="field">
          <label for="venue-name">{{ t('Name') }} <span class="required">*</span></label>
          <input id="venue-name" v-model.trim="venueForm.name" type="text" required />
        </div>
        <div class="field">
          <label for="venue-city">{{ t('City') }}</label>
          <input id="venue-city" v-model.trim="venueForm.city" type="text" />
        </div>
      </div>

      <details class="optional-fields">
        <summary>{{ t('Venue details') }}</summary>
        <div class="field">
          <label for="venue-rating">{{ t('Rating') }}</label>
          <div
            class="star-rating"
            role="radiogroup"
            :aria-label="t('Venue rating')"
            @mouseleave="setVenueHover(null)"
          >
            <span v-for="star in 5" :key="star" class="star">
              <span class="star-icon" :style="{ '--fill': `${venueStarFill(star)}%` }">
                &#9733;
              </span>
              <button
                type="button"
                class="half left"
                :aria-label="t('Set rating to {rating}', { rating: star * 2 - 1 })"
                @click="setVenueRating(star * 2 - 1)"
                @mouseenter="setVenueHover(star * 2 - 1)"
              ></button>
              <button
                type="button"
                class="half right"
                :aria-label="t('Set rating to {rating}', { rating: star * 2 })"
                @click="setVenueRating(star * 2)"
                @mouseenter="setVenueHover(star * 2)"
              ></button>
            </span>
            <button type="button" class="star-clear" @click="setVenueRating(0)">
              {{ t('Clear') }}
            </button>
          </div>
          <div class="rating-hint">{{ t('0-10 (half stars)') }}</div>
        </div>

        <div class="grid venue-row">
          <div class="field">
            <label for="venue-type">{{ t('Type') }}</label>
            <select id="venue-type" v-model="venueForm.type">
              <option value="">{{ t('Select...') }}</option>
              <option v-for="type in venueTypeOptions" :key="type" :value="type">
                {{ t(type) }}
              </option>
            </select>
          </div>
          <div class="field">
            <label for="venue-indoor">{{ t('Indoor/Outdoor') }}</label>
            <select id="venue-indoor" v-model="venueForm.indoor_outdoor">
              <option value="">{{ t('Select...') }}</option>
              <option value="indoor">{{ t('Indoor') }}</option>
              <option value="outdoor">{{ t('Outdoor') }}</option>
              <option value="mixed">{{ t('Mixed') }}</option>
            </select>
          </div>
          <div class="field">
            <label for="venue-capacity">{{ t('Capacity') }}</label>
            <input id="venue-capacity" v-model.trim="venueForm.capacity" type="text" />
          </div>
        </div>

        <div class="grid venue-row">
          <div class="field full-row">
            <label for="venue-website">{{ t('Website') }}</label>
            <input id="venue-website" v-model.trim="venueForm.website" type="text" />
          </div>
        </div>

        <div class="venue-section">
          <div class="venue-section-title">{{ t('Venue Address') }}</div>
          <div class="grid venue-address">
            <div class="field">
              <label for="venue-address">{{ t('Address') }}</label>
              <input id="venue-address" v-model.trim="venueForm.address" type="text" />
            </div>
            <div class="field">
              <label for="venue-postal">{{ t('Postal code') }}</label>
              <input id="venue-postal" v-model.trim="venueForm.postal_code" type="text" />
            </div>
            <div class="field">
              <label for="venue-country">{{ t('Country') }}</label>
              <input id="venue-country" v-model.trim="venueForm.country" type="text" />
            </div>
            <div class="field">
              <label for="venue-state">{{ t('State') }}</label>
              <input id="venue-state" v-model.trim="venueForm.state" type="text" />
            </div>
          </div>
          <div class="grid venue-row">
            <div class="field">
              <label for="venue-latitude">{{ t('Latitude') }}</label>
              <input id="venue-latitude" v-model.trim="venueForm.latitude" type="text" />
            </div>
            <div class="field">
              <label for="venue-longitude">{{ t('Longitude') }}</label>
              <input id="venue-longitude" v-model.trim="venueForm.longitude" type="text" />
            </div>
          </div>
        </div>

        <div class="grid venue-row">
          <div class="field full-row">
            <label for="venue-notes">{{ t('Notes') }}</label>
            <textarea id="venue-notes" v-model.trim="venueForm.notes" rows="2" class="venue-notes" />
          </div>
        </div>
      </details>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from "../../i18n";
import { computed, nextTick } from "vue";
import ExistingEntrySearch from "./ExistingEntrySearch.vue";
import { normalizeSearchName } from "./entrySearch";
import type { ConcertVenueDto } from "../../api/types";

type VenueForm = {
  name: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postal_code: string;
  type: string;
  indoor_outdoor: string;
  capacity: string;
  website: string;
  notes: string;
  latitude: string;
  longitude: string;
  rating: string;
};

const props = defineProps<{
  useNewVenue: boolean;
  venueQuery: string;
  venues: ConcertVenueDto[];
  selectedVenueId: number | null;
  lookupReady: boolean;
  venueForm: VenueForm;
  venueHoverRating: number | null;
  venueTypeOptions: string[];
}>();

const emit = defineEmits<{
  (e: "update:useNewVenue", value: boolean): void;
  (e: "update:venueQuery", value: string): void;
  (e: "update:venueHoverRating", value: number | null): void;
  (e: "select-venue", value: ConcertVenueDto): void;
  (e: "clear-selected-venue"): void;
}>();

const useNewVenueModel = computed({
  get: () => props.useNewVenue,
  set: (value) => emit("update:useNewVenue", value),
});

const venueQueryModel = computed({
  get: () => props.venueQuery,
  set: (value) => emit("update:venueQuery", value),
});

const venueNameCounts = computed(() => {
  const counts = new Map<string, number>();
  for (const venue of props.venues) {
    const name = normalizeSearchName(venue.name);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
});

function describeVenue(venue: ConcertVenueDto) {
  const sharedName = (venueNameCounts.value.get(normalizeSearchName(venue.name)) ?? 0) > 1;
  return [venue.city, sharedName ? venue.address : null].filter(Boolean).join(" · ");
}

async function createNewVenue() {
  props.venueForm.name = venueQueryModel.value.trim();
  useNewVenueModel.value = true;
  await nextTick();
  document.getElementById("venue-name")?.focus();
}

async function useExistingVenue() {
  venueQueryModel.value = props.venueForm.name;
  useNewVenueModel.value = false;
  await nextTick();
  document.getElementById("venue-search")?.focus();
}

const venueRatingValue = computed(() => {
  const base = props.venueHoverRating ?? Number(props.venueForm.rating);
  if (!Number.isFinite(base)) {
    return 0;
  }
  return Math.max(0, Math.min(10, base));
});

function setVenueRating(value: number) {
  if (value <= 0) {
    props.venueForm.rating = "";
    return;
  }
  props.venueForm.rating = String(value);
}

function setVenueHover(value: number | null) {
  emit("update:venueHoverRating", value);
}

function venueStarFill(starIndex: number) {
  const value = venueRatingValue.value;
  const starValue = Math.max(0, Math.min(2, value - (starIndex - 1) * 2));
  return (starValue / 2) * 100;
}
</script>

<style scoped src="./eventModal.css"></style>
