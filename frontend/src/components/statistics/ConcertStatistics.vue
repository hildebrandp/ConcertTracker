<template>
  <section class="statistics" aria-labelledby="statistics-title">
    <h2 id="statistics-title">{{ t('Statistics') }}</h2>

    <nav class="statistics-navigation" :aria-label="t('Statistics views')">
      <button type="button" :aria-current="!reviewOpen ? 'page' : undefined" @click="reviewOpen = false">
        {{ t('Overview') }}
      </button>
      <button type="button" :aria-current="reviewOpen ? 'page' : undefined" @click="reviewOpen = true">
        {{ t('Year in review') }}
      </button>
    </nav>

    <div v-if="error" class="load-error">
      <p role="alert">{{ t(error) }}</p>
      <button class="retry" type="button" :disabled="loading" @click="$emit('retry')">
        {{ t(loading ? 'Loading…' : 'Try again') }}
      </button>
    </div>
    <p v-else-if="loading && !concerts.length" role="status">{{ t('Loading…') }}</p>
    <p v-else-if="!years.length">{{ t('Log an attended concert to see your statistics.') }}</p>

    <template v-else>
      <section v-if="!reviewOpen" class="panel" aria-labelledby="annual-title">
        <div class="annual-heading">
          <h3 id="annual-title">{{ t('Concerts by year') }}</h3>
          <button v-if="years.length > 5" type="button" class="year-dialog-button"
            aria-haspopup="dialog" @click="yearsDialog?.showModal()">
            {{ t('Show all years') }}
          </button>
        </div>
        <ol class="annual-list">
          <li v-for="row in visibleYears" :key="row.year">
            <button type="button" class="year-row" :aria-pressed="selectedYear === row.year"
              :aria-label="yearLabel(row)"
              @click="selectedYear = selectedYear === row.year ? '' : row.year">
              <span>{{ row.year }}</span>
              <span class="track" aria-hidden="true">
                <span class="bar" :style="{ width: percent(row.count, maxVisibleCount) }"></span>
              </span>
              <strong>{{ row.count }}</strong>
            </button>
          </li>
        </ol>
        <dialog ref="yearsDialog" class="years-dialog" aria-labelledby="years-dialog-title">
          <header class="annual-heading">
            <h3 id="years-dialog-title">{{ t('Concerts by year') }}</h3>
            <button type="button" class="year-dialog-button" autofocus @click="yearsDialog?.close()">
              {{ t('Close') }}
            </button>
          </header>
          <ol class="annual-list">
            <li v-for="row in recentYears" :key="row.year">
              <button type="button" class="year-row" :aria-pressed="selectedYear === row.year"
                :aria-label="yearLabel(row)" @click="chooseYear(row.year)">
                <span>{{ row.year }}</span>
                <span class="track" aria-hidden="true">
                  <span class="bar" :style="{ width: percent(row.count, maxAnnualCount) }"></span>
                </span>
                <strong>{{ row.count }}</strong>
              </button>
            </li>
          </ol>
        </dialog>
      </section>

      <div v-if="reviewOpen" class="review-heading">
        <h3>{{ t('Your concert year {year}', { year: reviewYear }) }}</h3>
        <div class="filter">
          <label for="review-year">{{ t('Year') }}</label>
          <select id="review-year" v-model="reviewYear">
            <option v-for="row in recentYears" :key="row.year" :value="row.year">{{ row.year }}</option>
          </select>
        </div>
      </div>
      <div v-else class="filter">
        <label for="stats-period">{{ t('Period') }}</label>
        <select id="stats-period" v-model="selectedYear">
          <option value="">{{ t('All years') }}</option>
          <option v-for="row in recentYears" :key="row.year" :value="row.year">{{ row.year }}</option>
        </select>
      </div>

      <dl class="metrics">
        <div class="panel">
          <dt>{{ t('Concerts attended') }}</dt>
          <dd>{{ filteredConcerts.length }}</dd>
        </div>
        <div class="panel">
          <dt>{{ t('Total Venues visited') }}</dt>
          <dd>{{ venues.length }}</dd>
        </div>
        <div class="panel">
          <dt>{{ t('Recorded ticket spending') }}</dt>
          <dd>{{ formatCurrency(tickets.total) }}</dd>
          <small v-if="tickets.count < filteredConcerts.length">
            {{ t('Prices recorded for {count} of {total} concerts', { count: tickets.count, total: filteredConcerts.length }) }}
          </small>
        </div>
      </dl>

      <div class="rankings">
        <section class="panel" aria-labelledby="bands-ranking-title">
          <h3 id="bands-ranking-title">{{ t('Most seen bands') }}</h3>
          <p v-if="actsError" class="muted" role="alert">{{ t('Could not load band statistics.') }}</p>
          <p v-else-if="actsLoading" class="muted" role="status">{{ t('Loading…') }}</p>
          <ol v-else-if="bands.length" class="ranking-list">
            <li v-for="band in bands.slice(0, 5)" :key="band.key">
              <span>{{ band.name }}</span><strong>{{ band.count }}</strong>
            </li>
          </ol>
          <p v-else class="muted">{{ t('No performances recorded.') }}</p>
        </section>

        <section class="panel" aria-labelledby="venues-ranking-title">
          <h3 id="venues-ranking-title">{{ t('Most visited venues') }}</h3>
          <ol v-if="venues.length" class="ranking-list">
            <li v-for="venue in venues.slice(0, 5)" :key="venue.key">
              <span>{{ venue.name }} <small v-if="venue.city">· {{ venue.city }}</small></span>
              <strong>{{ venue.count }}</strong>
            </li>
          </ol>
          <p v-else class="muted">{{ t('No venues found.') }}</p>
        </section>
      </div>

      <section class="panel" aria-labelledby="monthly-title">
        <h3 id="monthly-title">{{ t('Concerts by month') }}</h3>
        <ol class="month-list">
          <li v-for="month in months" :key="month.index" :aria-label="`${month.name}: ${month.count}`">
            <span class="month-count">{{ month.count }}</span>
            <span class="month-track" aria-hidden="true">
              <span class="bar" :style="{ height: percent(month.count, maxMonthlyCount) }"></span>
            </span>
            <abbr :title="month.name">{{ month.short }}</abbr>
          </li>
        </ol>
      </section>

      <ConcertsTable
        v-if="reviewOpen"
        :concerts="filteredConcerts"
        :title="t('Concerts in {year}', { year: reviewYear })"
        compact
        @select="$emit('select-concert', $event)"
      />
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { ConcertListItemDto, EventBandSummaryDto } from "../../api/types";
import ConcertsTable from "../ConcertsTable.vue";
import { formatCurrency, language, t } from "../../i18n";

const props = defineProps<{
  concerts: ConcertListItemDto[];
  performances: EventBandSummaryDto[];
  loading: boolean;
  error: string | null;
  actsLoading: boolean;
  actsError: string | null;
}>();

defineEmits<{ retry: []; "select-concert": [id: number] }>();

const selectedYear = ref("");
const yearsDialog = ref<HTMLDialogElement>();
const reviewOpen = ref(false);
const reviewYear = ref("");
const years = computed(() => {
  const counts = new Map<string, number>();
  for (const concert of props.concerts) {
    const year = concert.date.slice(0, 4);
    if (!/^\d{4}$/.test(year)) continue;
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b))
    .map(([year, count]) => ({ year, count }));
});

const recentYears = computed(() => [...years.value].reverse());
const visibleYears = computed(() => years.value.slice(-5));
const maxVisibleCount = computed(() => Math.max(1, ...visibleYears.value.map(({ count }) => count)));

function yearLabel(row: { year: string; count: number }) {
  return t(row.count === 1 ? "{year}: {count} concert" : "{year}: {count} concerts", row);
}

function chooseYear(year: string) {
  selectedYear.value = year;
  yearsDialog.value?.close();
}

watch(years, (rows) => {
  if (selectedYear.value && !rows.some(({ year }) => year === selectedYear.value)) {
    selectedYear.value = "";
  }
  if (!rows.some(({ year }) => year === reviewYear.value)) {
    reviewYear.value = rows[rows.length - 1]?.year ?? "";
  }
}, { immediate: true });

const filteredConcerts = computed(() => {
  const year = reviewOpen.value ? reviewYear.value : selectedYear.value;
  return year ? props.concerts.filter((concert) => concert.date.slice(0, 4) === year) : props.concerts;
});
const maxAnnualCount = computed(() => Math.max(1, ...years.value.map(({ count }) => count)));

const months = computed(() => {
  const locale = language.value === "de" ? "de-DE" : "en-GB";
  const fullName = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const shortName = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const counts = Array<number>(12).fill(0);
  for (const concert of filteredConcerts.value) {
    const month = Number(concert.date.slice(5, 7)) - 1;
    if (month >= 0 && month < 12) counts[month] = (counts[month] ?? 0) + 1;
  }
  return counts.map((count, index) => {
    const date = new Date(Date.UTC(2020, index, 1));
    return { index, count, name: fullName.format(date), short: shortName.format(date) };
  });
});

const maxMonthlyCount = computed(() => Math.max(1, ...months.value.map(({ count }) => count)));

interface Ranking {
  key: string;
  name: string;
  city?: string;
  count: number;
}

function sortRankings(entries: Ranking[]) {
  return entries.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}

const venues = computed(() => {
  const entries = new Map<string, Ranking>();
  for (const concert of filteredConcerts.value) {
    if (concert.venueId == null && !concert.venueName) continue;
    const key = concert.venueId == null ? `name:${concert.venueName}` : `id:${concert.venueId}`;
    const entry = entries.get(key);
    if (entry) {
      entry.count++;
    } else {
      entries.set(key, {
        key,
        name: concert.venueName || t('Venue #{id}', { id: concert.venueId ?? "" }),
        city: concert.venueCity,
        count: 1,
      });
    }
  }
  return sortRankings([...entries.values()]);
});

const bands = computed(() => {
  const attendedIds = new Set(filteredConcerts.value.map(({ id }) => id));
  const entries = new Map<string, { name: string; concerts: Set<number> }>();
  for (const appearance of props.performances) {
    if (!attendedIds.has(appearance.event_id)) continue;
    const key = appearance.band_id == null ? `name:${appearance.band_name}` : `id:${appearance.band_id}`;
    const entry = entries.get(key) ?? { name: appearance.band_name, concerts: new Set<number>() };
    entry.concerts.add(appearance.event_id);
    entries.set(key, entry);
  }
  return sortRankings([...entries].map(([key, { name, concerts }]) => ({ key, name, count: concerts.size })));
});

const tickets = computed(() => {
  let total = 0;
  let count = 0;
  for (const concert of filteredConcerts.value) {
    if (concert.ticketPrice == null) continue;
    const price = Number(concert.ticketPrice);
    if (!Number.isFinite(price)) continue;
    total += price;
    count++;
  }
  return { total: count ? total : null, count };
});

function percent(value: number, max: number) {
  return `${100 * value / max}%`;
}
</script>

<style scoped>
.statistics {
  display: grid;
  gap: 16px;
}

h2, h3, dl, p {
  margin: 0;
}

h2 {
  font-size: 1.65rem;
}

h3 {
  font-size: 1rem;
}

.statistics-navigation {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  border-bottom: 1px solid var(--border);
}

.statistics-navigation button {
  min-height: 44px;
  padding: 6px 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--muted);
  font: inherit;
  cursor: pointer;
}

.statistics-navigation button:hover,
.statistics-navigation button[aria-current] {
  border-bottom-color: var(--accent);
  color: var(--text);
}

.review-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.review-heading h3 {
  font-size: clamp(1.15rem, 3vw, 1.5rem);
}

.panel {
  min-width: 0;
  padding: clamp(12px, 2vw, 20px);
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--card);
}

.annual-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.year-dialog-button {
  min-height: 44px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card);
  color: var(--accent);
  font: inherit;
  cursor: pointer;
}

.years-dialog {
  width: min(560px, calc(100% - 24px));
  max-height: 85dvh;
  overflow: auto;
  overscroll-behavior: contain;
  padding: clamp(12px, 3vw, 20px);
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--card);
  color: var(--text);
}

.years-dialog::backdrop {
  background: rgb(0 0 0 / 45%);
}

.annual-list,
.month-list,
.ranking-list {
  list-style: none;
  padding: 0;
  margin: 12px 0 0;
}

.annual-list {
  display: grid;
  gap: 4px;
}

.year-row {
  display: grid;
  grid-template-columns: minmax(3rem, auto) minmax(0, 1fr) minmax(2ch, auto);
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 44px;
  padding: 6px 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-variant-numeric: tabular-nums;
  text-align: left;
  cursor: pointer;
}

.year-row strong {
  text-align: right;
}

.year-row:hover,
.year-row[aria-pressed="true"] {
  background: var(--bg);
}

.year-row[aria-pressed="true"] {
  border-color: var(--accent);
}

.track {
  height: 12px;
  border-radius: 6px;
  background: var(--bg);
}

.bar {
  display: block;
  height: 100%;
  border-radius: 6px;
  background: var(--accent);
}

.load-error {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.retry,
.filter select {
  min-height: 44px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text);
  background: var(--card);
  font: inherit;
}

.retry:not(:disabled) {
  cursor: pointer;
}

.filter {
  display: flex;
  align-items: center;
  gap: 10px;
}

.filter label {
  font-weight: 600;
}

.metrics,
.rankings {
  display: grid;
  gap: 12px;
}

.metrics {
  grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
}

.rankings {
  grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
}

dt,
small,
.muted {
  color: var(--muted);
}

dd {
  margin: 4px 0;
  font-size: clamp(1.3rem, 3vw, 2rem);
  font-weight: 700;
}

.month-list {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: clamp(2px, 1vw, 10px);
  text-align: center;
}

.month-list li {
  display: grid;
  grid-template-rows: auto 72px auto;
  justify-items: center;
  gap: 4px;
}

.month-track {
  display: flex;
  flex-direction: column-reverse;
  width: min(100%, 26px);
  border-bottom: 1px solid var(--border);
}

.month-count {
  font-size: 0.75rem;
  font-weight: 650;
}

abbr {
  font-size: clamp(0.625rem, 1.65vw, 0.8125rem);
  color: var(--muted);
  text-decoration: none;
}

.ranking-list li {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding: 8px 0;
  gap: 12px;
  overflow-wrap: anywhere;
}

.ranking-list li + li {
  border-top: 1px solid var(--border);
}

.muted {
  margin-top: 8px;
}

@media (max-width: 430px) {
  .month-list {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    row-gap: 12px;
  }
}
</style>
