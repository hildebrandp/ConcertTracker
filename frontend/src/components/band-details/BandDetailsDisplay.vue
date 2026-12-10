<template>
  <div class="details">
    <div class="detail">
      <div class="detail-label">{{ t('Rating') }}</div>
      <div class="detail-value rating-display">
        <span>{{ band.rating ?? "-" }}</span>
        <div class="star-readonly" v-if="band.rating !== null && band.rating !== undefined">
          <span
            v-for="star in 5"
            :key="star"
            class="star-icon"
            :style="{ '--fill': `${starFillValue(star, band.rating)}%` }"
          >
            â˜…
          </span>
        </div>
      </div>
    </div>
    <div class="detail">
      <div class="detail-label">{{ t('Genre') }}</div>
      <div class="detail-value">{{ band.genre || "-" }}</div>
    </div>
    <div class="detail">
      <div class="detail-label">{{ t('Origin country') }}</div>
      <div class="detail-value">{{ band.origin_country || "-" }}</div>
    </div>
    <div class="detail">
      <div class="detail-label">{{ t('Plex Link') }}</div>
      <div class="detail-value">
        <a
          v-if="band.link"
          :href="normalizeUrl(band.link)"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ band.link }}
        </a>
        <span v-else>-</span>
      </div>
    </div>
    <div class="detail full">
      <div class="detail-label">{{ t('Website') }}</div>
      <div class="detail-value">
        <a
          v-if="band.website"
          :href="normalizeUrl(band.website)"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ band.website }}
        </a>
        <span v-else>-</span>
      </div>
    </div>
    <div class="detail full">
      <div class="detail-label">{{ t('Notes') }}</div>
      <div class="detail-value">{{ band.notes || "-" }}</div>
    </div>
    <div class="detail">
      <div class="detail-label">{{ t('Seen live') }}</div>
      <div class="detail-value">
        <button type="button" class="link-button" :disabled="!seenCount" @click="$emit('show-acts')">
          {{ t(seenCount === 1 ? '{count} time' : '{count} times', { count: seenCount }) }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from "../../i18n";
import type { ConcertBandDetailsDto } from "../../api/types";

defineProps<{
  band: ConcertBandDetailsDto;
  seenCount: number;
}>();

defineEmits<{
  (e: "show-acts"): void;
}>();

function normalizeUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function starFillValue(starIndex: number, rating: number) {
  const value = Math.max(0, Math.min(10, rating));
  const starValue = Math.max(0, Math.min(2, value - (starIndex - 1) * 2));
  return (starValue / 2) * 100;
}
</script>

<style scoped src="./bandDetails.css"></style>
