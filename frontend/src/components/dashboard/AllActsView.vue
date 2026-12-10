<template>
  <div class="all-concerts">
    <div class="all-header">
      <button class="secondary" type="button" @click="$emit('close')">
        {{ t('Back to dashboard') }}
      </button>
      <div v-if="loading" class="hint">{{ t('Loading bands...') }}</div>
    </div>

    <div class="filter-row">
      <label class="filter-label" for="acts-search">{{ t('Search') }}</label>
      <div class="filter-input">
        <input
          id="acts-search"
          v-model.trim="searchModel"
          type="text"
          :placeholder="t('Filter by band name...')"
        />
        <button
          v-if="searchModel"
          class="clear-button"
          type="button"
          @click="searchModel = ''"
          :aria-label="t('Clear search')"
        >
          &times;
        </button>
      </div>
    </div>

    <div class="pager">
      <div class="pager-group">
        <label class="pager-label" for="acts-page-size">{{ t('Per page') }}</label>
        <select id="acts-page-size" v-model="pageSizeModel">
          <option v-for="option in pageSizeOptions" :key="option" :value="option">
            {{ typeof option === 'string' ? t(option) : option }}
          </option>
        </select>
      </div>
      <div class="pager-group">
        <button
          class="secondary"
          type="button"
          :disabled="isAllPages || currentPage === 1"
          @click="$emit('prev-page')"
        >
          {{ t('Prev') }}
        </button>
        <div class="pager-meta">{{ t('Page {page} of {total}', { page: currentPage, total: totalPages }) }}</div>
        <button
          class="secondary"
          type="button"
          :disabled="isAllPages || currentPage === totalPages"
          @click="$emit('next-page')"
        >
          {{ t('Next') }}
        </button>
      </div>
    </div>

    <EventBandsTable
      :entries="entries"
      :sort-key="sortKey"
      :sort-dir="sortDir"
      @sort-change="$emit('sort-change', $event)"
      @select="$emit('select', $event)"
    />

    <div v-if="error" class="error">
      {{ t(error) }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from "../../i18n";
import { computed } from "vue";
import EventBandsTable from "../EventBandsTable.vue";
import type { EventBandSummaryDto } from "../../api/types";

const props = defineProps<{
  loading: boolean;
  error: string | null;
  pageSizeOptions: readonly string[];
  pageSize: string;
  currentPage: number;
  totalPages: number;
  isAllPages: boolean;
  entries: EventBandSummaryDto[];
  sortKey: "date" | "band" | "event" | "venue" | "rating";
  sortDir: "asc" | "desc";
  search: string;
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "update:pageSize", value: string): void;
  (e: "update:search", value: string): void;
  (e: "prev-page"): void;
  (e: "next-page"): void;
  (e: "sort-change", value: "date" | "band" | "event" | "venue" | "rating"): void;
  (e: "select", value: number): void;
}>();

const pageSizeModel = computed({
  get: () => props.pageSize,
  set: (value) => emit("update:pageSize", value),
});

const searchModel = computed({
  get: () => props.search,
  set: (value) => emit("update:search", value),
});
</script>

<style scoped src="./dashboardList.css"></style>
