<template>
  <div class="page">
    <header class="header">
      <div>
        <button type="button" class="title-link" @click="closeAllViews">
          <img class="title-icon" src="/concert-tracker-icon.svg" alt="" />
          <h1>Concert-Tracker</h1>
        </button>
        <div class="sub">{{ t('Overview and recent activity') }}</div>
      </div>
      <div class="header-actions">
        <slot name="account-actions" :open-general-settings="openGeneralSettings" />
        <button class="primary" type="button" @click="openCreate">
          {{ t('Add event') }}
        </button>
      </div>
    </header>

    <nav class="dashboard-nav" :aria-label="t('Concert library')">
      <button
        v-for="item in dashboardNavigation"
        :key="item.view ?? 'overview'"
        type="button"
        :aria-current="activeDashboardView === item.view ? 'page' : undefined"
        @click="item.open"
      >
        {{ t(item.label) }}
      </button>
    </nav>

    <div v-if="settingsOpen" class="settings-backdrop" @click.self="closeSettings">
      <div class="settings-panel" role="dialog" aria-modal="true" aria-labelledby="general-settings-title">
        <div class="settings-header">
          <h2 id="general-settings-title" class="settings-title">{{ t('General settings') }}</h2>
          <button class="close" type="button" @click="closeSettings">{{ t('Close') }}</button>
        </div>
        <div class="settings-body">
          <div class="language-field">
            <label for="app-language">{{ t('Language') }}</label>
            <select id="app-language" :value="language" @change="changeLanguage">
              <option value="en" lang="en">English</option>
              <option value="de" lang="de">Deutsch</option>
            </select>
          </div>
          <SystemSettings :show-database-size="canManageVenues" />
          <template v-if="databaseBackupAvailable">
            <button class="secondary" type="button" :disabled="backupBusy" @click="openCalendarImport">
              {{ t('Import calendar (.ics)') }}
            </button>
            <button class="secondary" type="button" :disabled="backupBusy" @click="downloadBackup">
              {{ t('Export Database') }}
            </button>
            <button class="secondary" type="button" :disabled="backupBusy" @click="backupInput?.click()">
              {{ t('Import Database') }}
            </button>
            <input ref="backupInput" type="file" accept=".json,application/json" hidden @change="selectBackup" />
            <fieldset v-if="backupFile" :disabled="backupBusy" class="backup-import">
              <legend>{{ t('How should this backup be imported?') }}</legend>
              <p>{{ backupFile.name }}</p>
              <label>
                <input v-model="importMode" type="radio" value="append" name="database-import-mode" />
                {{ t('Append a copy and keep existing data') }}
              </label>
              <label>
                <input v-model="importMode" type="radio" value="replace" name="database-import-mode" />
                {{ t('Replace my concert data with this backup') }}
              </label>
              <button class="secondary" type="button" :disabled="!importMode" @click="requestBackupRestore">
                {{ t('Import selected backup') }}
              </button>
              <button class="secondary" type="button" @click="resetBackupSelection">{{ t('Cancel') }}</button>
            </fieldset>
            <p v-if="backupBusy" role="status">{{ t('Processing backup…') }}</p>
          </template>
          <p v-if="backupError" role="alert">{{ t(backupError) }}</p>
          <p v-if="backupMessage" role="status">{{ t(backupMessage) }}</p>
          <button class="danger" type="button" :disabled="backupBusy" @click="sensitiveAction = 'clear_concerts'">
            {{ t('Delete my concert data') }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="!statisticsOpen && (dashboardError || (!allConcertsOpen && allConcertsError))" class="load-error">
      <p role="alert">{{ t(dashboardError ?? allConcertsError) }}</p>
      <button
        class="secondary"
        type="button"
        :disabled="dashboardLoading || allConcertsLoading"
        @click="refreshData"
      >
        {{ dashboardLoading ? t('Loading…') : t('Try again') }}
      </button>
    </div>

    <div v-if="activeDashboardView === null" class="dashboard-overview">
      <section v-if="nextConcert" class="next-concert" aria-labelledby="next-concert-heading">
        <h2 id="next-concert-heading">{{ t('Next concert') }}</h2>
        <button type="button" class="next-concert-link" @click="openDetails(nextConcert.id)">
          <div class="next-date">
            <time :datetime="nextConcert.date.slice(0, 10)">{{ formatDate(nextConcert.date, true) }}</time>
          </div>
          <div class="next-info">
            <strong>{{ nextConcert.name }}</strong>
            <span v-if="nextHeadliners && nextHeadliners !== nextConcert.name">{{ nextHeadliners }}</span>
            <span v-if="nextConcert.venueName || nextConcert.venueCity">
              {{ [nextConcert.venueName, nextConcert.venueCity].filter(Boolean).join(" · ") }}
            </span>
          </div>
          <span class="next-arrow" aria-hidden="true">→</span>
        </button>
      </section>

      <StatsRow
        :stats="stats"
        :concerts-total="pastConcertsTotal"
        :bands-total="pastBandsTotal"
        :acts-total="pastActsTotal"
        :venues-total="pastVenuesTotal"
        :planned-events="plannedEventsTotal"
        :concerts-this-year="concertsThisYear"
        :acts-this-year="actsThisYear"
        :ticket-total="ticketTotals.total"
        :ticket-this-year="ticketTotals.thisYear"
        :active-view="null"
        @show-all-concerts="openAllConcerts"
        @show-all-bands="openAllBands"
        @show-all-acts="openAllActs"
        @show-all-venues="openAllVenues"
        @show-all-participants="openAllParticipants"
      />

      <div class="dashboard-tables">
        <ConcertsTable
          :concerts="upcomingConcerts.slice(1, 11)"
          :title="nextConcert ? t('More upcoming concerts') : t('Upcoming concerts')"
          :empty-message="nextConcert ? t('No more upcoming concerts.') : t('No upcoming concerts planned.')"
          compact
          @select="openDetails"
        />
        <ConcertsTable
          :concerts="pastConcerts.slice(0, 10)"
          :title="t('Recently attended')"
          :empty-message="t('No past concerts recorded.')"
          compact
          @select="openDetails"
        />
      </div>
    </div>

    <ConcertStatistics
      v-else-if="statisticsOpen"
      :concerts="allConcerts.filter((concert) => isPastOrToday(concert.date))"
      :performances="allActs"
      :loading="dashboardLoading || allConcertsLoading"
      :error="dashboardError ?? allConcertsError"
      :acts-loading="dashboardLoading || allActsLoading"
      :acts-error="allActsError"
      @select-concert="openDetails"
      @retry="refreshData"
    />

    <AllConcertsView
      v-else-if="allConcertsOpen"
      :loading="allConcertsLoading"
      :error="dashboardError ? null : allConcertsError"
      :page-size-options="pageSizeOptions"
      :page-size="pageSize"
      :current-page="currentPage"
      :total-pages="totalPages"
      :is-all-pages="isAllPages"
      :concerts="paginatedConcerts"
      :sort-key="concertsSortKey"
      :sort-dir="concertsSortDir"
      :search="concertsSearch"
      :participant-name="concertsParticipantName"
      @close="closeAllConcerts"
      @retry="loadAllConcerts"
      @update:pageSize="pageSize = $event as (typeof pageSizeOptions)[number]"
      @update:search="concertsSearch = $event"
      @prev-page="prevPage"
      @next-page="nextPage"
      @sort-change="setConcertsSort"
      @select="openDetails"
      @clear-participant-filter="clearConcertsParticipantFilter"
    />

    <AllBandsView
      v-else-if="allBandsOpen"
      :loading="allBandsLoading"
      :error="allBandsError"
      :page-size-options="bandPageSizeOptions"
      :page-size="bandPageSize"
      :current-page="bandPage"
      :total-pages="totalBandPages"
      :is-all-pages="isAllBandPages"
      :bands="paginatedBands"
      :sort-key="bandsSortKey"
      :sort-dir="bandsSortDir"
      :search="bandsSearch"
      @close="closeAllBands"
      @update:pageSize="bandPageSize = $event as (typeof bandPageSizeOptions)[number]"
      @update:search="bandsSearch = $event"
      @prev-page="prevBandPage"
      @next-page="nextBandPage"
      @sort-change="setBandsSort"
      @select="openBandDetails"
    />

    <AllActsView
      v-else-if="allActsOpen"
      :loading="allActsLoading"
      :error="allActsError"
      :page-size-options="actsPageSizeOptions"
      :page-size="actsPageSize"
      :current-page="actsPage"
      :total-pages="totalActsPages"
      :is-all-pages="isAllActsPages"
      :entries="paginatedActs"
      :sort-key="actsSortKey"
      :sort-dir="actsSortDir"
      :search="actsSearch"
      @close="closeAllActs"
      @update:pageSize="actsPageSize = $event as (typeof actsPageSizeOptions)[number]"
      @update:search="actsSearch = $event"
      @prev-page="prevActsPage"
      @next-page="nextActsPage"
      @sort-change="setActsSort"
      @select="openDetails"
    />

    <AllVenuesView
      v-else-if="allVenuesOpen"
      :loading="allVenuesLoading"
      :error="allVenuesError"
      :page-size-options="venuesPageSizeOptions"
      :page-size="venuesPageSize"
      :current-page="venuesPage"
      :total-pages="totalVenuesPages"
      :is-all-pages="isAllVenuesPages"
      :venues="paginatedVenues"
      :sort-key="venuesSortKey"
      :sort-dir="venuesSortDir"
      :search="venuesSearch"
      @close="closeAllVenues"
      @update:pageSize="venuesPageSize = $event as (typeof venuesPageSizeOptions)[number]"
      @update:search="venuesSearch = $event"
      @prev-page="prevVenuesPage"
      @next-page="nextVenuesPage"
      @sort-change="setVenuesSort"
      @select="openVenueDetails"
    />

    <AllParticipantsView
      v-else-if="allParticipantsOpen"
      :loading="allParticipantsLoading"
      :error="allParticipantsError"
      :participants="sortedParticipants"
      :sort-key="participantsSortKey"
      :sort-dir="participantsSortDir"
      :search="participantsSearch"
      @close="closeAllParticipants"
      @update:search="participantsSearch = $event"
      @select="openParticipantConcerts"
      @sort-change="setParticipantsSort"
    />

    <ConcertDetailsModal
      :open="detailsOpen"
      :details="selectedDetails"
      :error="detailsError"
      @close="closeDetails"
      @show-venue="openVenueDetailsFromEvent"
      @show-band="openBandDetails"
      @refresh-details="refreshSelectedDetails"
      @participant-added="handleParticipantAdded"
      @participant-removed="handleParticipantRemoved"
      @update-event="openUpdateEvent"
      @delete-event="confirmDeleteEvent"
    />

    <BandDetailsModal
      :open="bandDetailsOpen"
      :band="bandDetails"
      :error="bandDetailsError"
      :saving="bandDetailsSaving"
      :all-bands="bandLookup"
      :all-acts="allActs"
      @close="closeBandDetails"
      @save="saveBandDetails"
      @show-acts="jumpToBandActs"
      @delete-band="confirmDeleteBand"
    />

    <VenueDetailsModal
      :open="venueDetailsOpen"
      :venue="venueDetails"
      :error="venueDetailsError"
      :saving="venueDetailsSaving"
      :can-edit="canManageVenues"
      @close="closeVenueDetails"
      @save="saveVenueDetails"
      @delete-venue="confirmDeleteVenue"
    />

    <AddEventModal
      :open="createOpen || updateOpen"
      :mode="updateOpen ? 'update' : 'create'"
      :event-id="updateEventId"
      @close="closeEventModal"
      @created="refreshData"
      @updated="handleEventUpdated"
    />

    <CalendarImportModal
      v-if="calendarImportOpen"
      @close="calendarImportOpen = false"
      @imported="refreshData"
    />

    <ConfirmSensitiveAction v-if="sensitiveAction" :action="sensitiveAction"
      @cancel="sensitiveAction = undefined" @confirmed="runConfirmedAction" />

  </div>
</template>

<script setup lang="ts">
import { formatDate, language, setLanguage, t } from "../i18n";
import { isAxiosError } from "axios";
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from "vue";

defineProps<{ canManageVenues: boolean }>();
import ConcertStatistics from "../components/statistics/ConcertStatistics.vue";
import StatsRow from "../components/StatsRow.vue";
import ConcertsTable from "../components/ConcertsTable.vue";
import ConcertDetailsModal from "../components/ConcertDetailsModal.vue";
import BandDetailsModal from "../components/BandDetailsModal.vue";
import ConfirmSensitiveAction from "../components/ConfirmSensitiveAction.vue";
import type { SensitiveAction } from "../api/authApi";
import VenueDetailsModal from "../components/VenueDetailsModal.vue";
import AddEventModal from "../components/AddEventModal.vue";
import SystemSettings from "../components/SystemSettings.vue";
import AllConcertsView from "../components/dashboard/AllConcertsView.vue";
import AllBandsView from "../components/dashboard/AllBandsView.vue";
import AllActsView from "../components/dashboard/AllActsView.vue";
import AllVenuesView from "../components/dashboard/AllVenuesView.vue";
import AllParticipantsView from "../components/dashboard/AllParticipantsView.vue";
import {
  getAllConcerts,
  getBandSummaries,
  getConcertBands,
  getConcertBandById,
  getConcertDetails,
  getConcertVenueById,
  getConcertVenues,
  getConcertParticipants,
  getEventParticipants,
  clearAllData,
  databaseBackupAvailable,
  exportDatabase,
  importDatabase,
  type DatabaseImportMode,
  deleteConcertBand,
  deleteConcertEvent,
  deleteConcertVenue,
  getEventBandSummaries,
  getLastConcerts,
  getStats,
  updateConcertBand,
  updateConcertVenue,
} from "../api/concertsApi";
import type {
  BandSummaryDto,
  ConcertBandDto,
  ConcertBandDetailsDto,
  ConcertDetailsDto,
  ConcertListItemDto,
  ConcertVenueDetailsDto,
  ConcertVenueDto,
  CreateConcertBandDto,
  CreateConcertVenueDto,
  EventParticipantDto,
  EventBandSummaryDto,
  ParticipantSummaryDto,
  StatsDto,
  VenueSummaryDto,
} from "../api/types";

const stats = ref<StatsDto | null>(null);
const dashboardLoading = ref(false);
const dashboardError = ref<string | null>(null);
const concerts = ref<ConcertListItemDto[]>([]);
const allConcerts = ref<ConcertListItemDto[]>([]);
const allConcertsOpen = ref(false);
const allConcertsLoading = ref(false);
const allConcertsError = ref<string | null>(null);
const pageSizeOptions = ["10", "20", "50", "100", "200", "All"] as const;
const pageSize = ref<(typeof pageSizeOptions)[number]>("20");
const currentPage = ref(1);
const concertsSearch = ref("");
const concertsParticipantId = ref<number | null>(null);
const concertsParticipantName = ref<string | null>(null);
const concertsSortKey = ref<"date" | "name" | "venue" | "bands" | "rating">("date");
const concertsSortDir = ref<"asc" | "desc">("desc");
const allBands = ref<BandSummaryDto[]>([]);
const allBandsOpen = ref(false);
const allBandsLoading = ref(false);
const allBandsError = ref<string | null>(null);
const bandPageSizeOptions = ["10", "20", "50", "100", "200", "All"] as const;
const bandPageSize = ref<(typeof bandPageSizeOptions)[number]>("20");
const bandPage = ref(1);
const bandsSearch = ref("");
const bandsSortKey = ref<"band" | "lastSeen" | "count" | "rating" | "venue">("band");
const bandsSortDir = ref<"asc" | "desc">("asc");
const allActs = ref<EventBandSummaryDto[]>([]);
const allActsOpen = ref(false);
const allActsLoading = ref(false);
const allActsError = ref<string | null>(null);
const actsPageSizeOptions = ["10", "20", "50", "100", "200", "All"] as const;
const actsPageSize = ref<(typeof actsPageSizeOptions)[number]>("20");
const actsPage = ref(1);
const actsSearch = ref("");
const actsSortKey = ref<"date" | "band" | "event" | "venue" | "rating">("date");
const actsSortDir = ref<"asc" | "desc">("desc");
const allVenues = ref<VenueSummaryDto[]>([]);
const allVenuesOpen = ref(false);
const allVenuesLoading = ref(false);
const allVenuesError = ref<string | null>(null);
const venuesSearch = ref("");
const venuesPageSizeOptions = ["10", "20", "50", "100", "200", "All"] as const;
const venuesPageSize = ref<(typeof venuesPageSizeOptions)[number]>("20");
const venuesPage = ref(1);
const venuesSortKey = ref<"venue" | "lastVisited" | "count" | "rating">("venue");
const venuesSortDir = ref<"asc" | "desc">("asc");
const eventParticipants = ref<EventParticipantDto[]>([]);
const allParticipants = ref<ParticipantSummaryDto[]>([]);
const allParticipantsOpen = ref(false);
const allParticipantsLoading = ref(false);
const allParticipantsError = ref<string | null>(null);
const participantsSearch = ref("");
const participantsSortKey = ref<"name" | "count">("name");
const participantsSortDir = ref<"asc" | "desc">("asc");

const detailsOpen = ref(false);
const selectedDetails = ref<ConcertDetailsDto | null>(null);
const detailsError = ref<string | null>(null);
const bandDetailsOpen = ref(false);
const bandDetails = ref<ConcertBandDetailsDto | null>(null);
const bandDetailsError = ref<string | null>(null);
const bandDetailsSaving = ref(false);
const bandLookup = ref<ConcertBandDto[]>([]);
const bandLookupError = ref<string | null>(null);
const venueDetailsOpen = ref(false);
const venueDetails = ref<ConcertVenueDetailsDto | null>(null);
const venueDetailsError = ref<string | null>(null);
const venueDetailsSaving = ref(false);
const returnToEventDetails = ref(false);

const createOpen = ref(false);
const updateOpen = ref(false);
const updateEventId = ref<number | null>(null);
const reopenEventId = ref<number | null>(null);
const settingsOpen = ref(false);
const calendarImportOpen = ref(false);
const CalendarImportModal = defineAsyncComponent(() => import("../components/calendar-import/CalendarImportModal.vue"));
const statisticsOpen = ref(false);
const backupInput = ref<HTMLInputElement | null>(null);
const backupFile = ref<File | null>(null);
const importMode = ref<DatabaseImportMode | null>(null);
const backupBusy = ref(false);
const sensitiveAction = ref<SensitiveAction>();
const backupError = ref("");
const backupMessage = ref("");
const anyModalOpen = computed(
  () =>
    settingsOpen.value ||
    calendarImportOpen.value ||
    detailsOpen.value ||
    bandDetailsOpen.value ||
    venueDetailsOpen.value ||
    createOpen.value ||
    updateOpen.value
);
const activeDashboardView = computed<
  "concerts" | "bands" | "acts" | "venues" | "participants" | "statistics" | null
>(() => {
  if (allConcertsOpen.value) return "concerts";
  if (allBandsOpen.value) return "bands";
  if (allActsOpen.value) return "acts";
  if (allVenuesOpen.value) return "venues";
  if (allParticipantsOpen.value) return "participants";
  if (statisticsOpen.value) return "statistics";
  return null;
});

const dashboardNavigation = [
  { view: null, label: "Overview", open: closeAllViews },
  { view: "concerts", label: "Concerts", open: openAllConcerts },
  { view: "bands", label: "Bands", open: openAllBands },
  { view: "acts", label: "Performances", open: openAllActs },
  { view: "venues", label: "Venues", open: openAllVenues },
  { view: "participants", label: "Participants", open: openAllParticipants },
  { view: "statistics", label: "Statistics", open: openStatistics },
] as const;

const todayKey = computed(() => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
});

const isPastOrToday = (dateValue?: string | null) => {
  if (!dateValue) return false;
  const key = dateValue.slice(0, 10);
  return key <= todayKey.value;
};

const pastConcerts = computed(() => {
  const source = allConcerts.value.length > 0 ? allConcerts.value : concerts.value;
  return source.filter((concert) => isPastOrToday(concert.date));
});

const upcomingConcerts = computed(() => {
  const source = allConcerts.value.length > 0 ? allConcerts.value : concerts.value;
  return source
    .filter((concert) => !isPastOrToday(concert.date))
    .sort((a, b) => a.date.localeCompare(b.date));
});


const nextConcert = computed(() => upcomingConcerts.value[0]);
const nextHeadliners = ref("");
watch(nextConcert, async (concert, _, onCleanup) => {
  nextHeadliners.value = "";
  if (!concert) return;
  let current = true;
  onCleanup(() => { current = false; });
  try {
    const details = await getConcertDetails(concert.id);
    if (current) {
      nextHeadliners.value = details.bands.filter((band) => band.mainAct).map((band) => band.name).join(", ");
    }
  } catch {
    // The concert name and date are available from the dashboard list.
  }
});

const pastConcertsTotal = computed(() => {
  if (!stats.value) return null;
  return pastConcerts.value.length;
});

const plannedEventsTotal = computed(() => {
  if (!stats.value) return null;
  const source = allConcerts.value.length > 0 ? allConcerts.value : concerts.value;
  return source.filter((concert) => !isPastOrToday(concert.date)).length;
});

const concertsThisYear = computed(() => {
  if (!stats.value) return null;
  const year = `${new Date().getFullYear()}-`;
  return pastConcerts.value.filter((concert) => concert.date?.startsWith(year)).length;
});

const pastActsTotal = computed(() => {
  if (!stats.value) return null;
  if (allActs.value.length === 0) return 0;
  return allActs.value.filter((act) => isPastOrToday(act.date)).length;
});

const actsThisYear = computed(() => {
  if (!stats.value) return null;
  if (allActs.value.length === 0) return 0;
  const year = `${new Date().getFullYear()}-`;
  return allActs.value.filter(
    (act) => isPastOrToday(act.date) && act.date?.startsWith(year)
  ).length;
});

const pastBandsTotal = computed(() => {
  if (!stats.value) return null;
  if (allBands.value.length === 0) return 0;
  return allBands.value.filter((band) => isPastOrToday(band.last_seen_date)).length;
});

const pastVenuesTotal = computed(() => {
  if (!stats.value) return null;
  if (allVenues.value.length === 0) return 0;
  return allVenues.value.filter((venue) =>
    isPastOrToday(venue.last_visited_date ?? "")
  ).length;
});

const ticketTotals = computed(() => {
  if (!stats.value) {
    return { total: null as number | null, thisYear: null as number | null };
  }
  if (pastConcerts.value.length === 0) {
    return { total: 0, thisYear: 0 };
  }
  const yearPrefix = `${new Date().getFullYear()}-`;
  let total = 0;
  let thisYear = 0;
  for (const concert of pastConcerts.value) {
    const price = Number(concert.ticketPrice ?? 0);
    if (Number.isFinite(price)) {
      total += price;
      if (concert.date?.startsWith(yearPrefix)) {
        thisYear += price;
      }
    }
  }
  return { total, thisYear };
});
function concertLoadError(error: unknown) {
  if (isAxiosError(error)) {
    if (error.response?.status === 503 && error.response.data?.code === "DATABASE_UNAVAILABLE") {
      return "The database is unavailable. Try again when the database is running.";
    }
    if (!error.response || error.response.status === 502 || error.response.status === 504) {
      return "The backend is not responding. Check that the backend is running and try again.";
    }
  }
  return "Could not load the concert overview. Try again.";
}

async function loadAllConcerts() {
  allConcertsLoading.value = true;

  try {
    allConcerts.value = await getAllConcerts();
    allConcertsError.value = null;
    await syncParticipantCounts();
  } catch (error) {
    allConcertsError.value = concertLoadError(error);
  } finally {
    allConcertsLoading.value = false;
  }
}

async function openAllConcerts() {
  closeAllViews();
  allConcertsOpen.value = true;
  if (allConcerts.value.length === 0) {
    await loadAllConcerts();
  }
}

function closeAllConcerts() {
  allConcertsOpen.value = false;
}

async function loadAllBands() {
  allBandsLoading.value = true;
  allBandsError.value = null;

  try {
    allBands.value = await getBandSummaries();
  } catch (e: any) {
    allBandsError.value = e?.message ?? "Failed to load bands.";
  } finally {
    allBandsLoading.value = false;
  }
}

async function openAllBands() {
  closeAllViews();
  allBandsOpen.value = true;
  if (allBands.value.length === 0) {
    await loadAllBands();
  }
}

function closeAllBands() {
  allBandsOpen.value = false;
}

async function loadAllActs() {
  allActsLoading.value = true;
  allActsError.value = null;

  try {
    allActs.value = await getEventBandSummaries();
  } catch (e: any) {
    allActsError.value = e?.message ?? "Failed to load bands.";
  } finally {
    allActsLoading.value = false;
  }
}

function buildVenueSummaries(
  venues: ConcertVenueDto[],
  concertsData: ConcertListItemDto[]
): VenueSummaryDto[] {
  const statsByVenue = new Map<
    number,
    { count: number; lastDate?: string; lastVenueName?: string }
  >();

  for (const concert of concertsData) {
    if (!concert.venueId) continue;
    const date = concert.date;
    const entry = statsByVenue.get(concert.venueId) ?? { count: 0 };
    entry.count += 1;
    if (!entry.lastDate || date > entry.lastDate) {
      entry.lastDate = date;
      if (concert.venueName) {
        entry.lastVenueName = concert.venueName;
      }
    } else if (!entry.lastVenueName && concert.venueName) {
      entry.lastVenueName = concert.venueName;
    }
    statsByVenue.set(concert.venueId, entry);
  }

  const summaries: VenueSummaryDto[] = [];

  for (const venue of venues) {
    const stats = statsByVenue.get(venue.id);
    if (!stats) continue;
    summaries.push({
      venue_id: venue.id,
      venue_name: venue.name,
      last_visited_date: stats.lastDate ?? null,
      visit_count: stats.count,
      rating: venue.rating ?? null,
    });
    statsByVenue.delete(venue.id);
  }

  for (const [venueId, stats] of statsByVenue) {
    summaries.push({
      venue_id: venueId,
      venue_name: stats.lastVenueName ?? `Venue #${venueId}`,
      last_visited_date: stats.lastDate ?? null,
      visit_count: stats.count,
      rating: null,
    });
  }

  summaries.sort((a, b) => a.venue_name.localeCompare(b.venue_name));
  return summaries;
}

async function loadAllVenues() {
  allVenuesLoading.value = true;
  allVenuesError.value = null;

  try {
    const [venues, concertsData] = await Promise.all([
      getConcertVenues(),
      allConcerts.value.length === 0 ? getAllConcerts() : Promise.resolve(allConcerts.value),
    ]);

    if (allConcerts.value.length === 0) {
      allConcerts.value = concertsData;
    }

    allVenues.value = buildVenueSummaries(venues, concertsData);
  } catch (e: any) {
    allVenuesError.value = e?.message ?? "Failed to load venues.";
  } finally {
    allVenuesLoading.value = false;
  }
}

async function openAllActs() {
  closeAllViews();
  allActsOpen.value = true;
  if (allActs.value.length === 0) {
    await loadAllActs();
  }
}

function closeAllActs() {
  allActsOpen.value = false;
}

function closeAllViews() {
  statisticsOpen.value = false;
  allConcertsOpen.value = false;
  allBandsOpen.value = false;
  allActsOpen.value = false;
  allVenuesOpen.value = false;
  allParticipantsOpen.value = false;
}


function openStatistics() {
  closeAllViews();
  statisticsOpen.value = true;
}

function changeLanguage(event: Event) {
  const value = (event.target as HTMLSelectElement).value;
  if (value === "en" || value === "de") setLanguage(value);
}

function openGeneralSettings() {
  settingsOpen.value = true;
}

function openCalendarImport() {
  settingsOpen.value = false;
  calendarImportOpen.value = true;
}

function closeSettings() {
  settingsOpen.value = false;
}

async function openAllVenues() {
  closeAllViews();
  allVenuesOpen.value = true;
  if (allVenues.value.length === 0) {
    await loadAllVenues();
  }
}

async function loadAllParticipants() {
  allParticipantsLoading.value = true;
  allParticipantsError.value = null;

  try {
    const [participants, eventParticipants] = await Promise.all([
      getConcertParticipants(),
      getEventParticipants(),
    ]);
    const allConcertsData = await getAllConcerts();
    const concertById = new Map(
      allConcertsData.map((concert) => [
        concert.id,
        { date: concert.date, name: concert.name },
      ])
    );
    const counts = new Map<number, number>();
    const lastAttendByParticipant = new Map<
      number,
      { date: string; eventName?: string }
    >();
    for (const entry of eventParticipants) {
      counts.set(entry.participant_id, (counts.get(entry.participant_id) ?? 0) + 1);
      const concert = concertById.get(entry.event_id);
      if (concert?.date) {
        const existing = lastAttendByParticipant.get(entry.participant_id);
        if (!existing || concert.date > existing.date) {
          lastAttendByParticipant.set(entry.participant_id, {
            date: concert.date,
            eventName: concert.name,
          });
        }
      }
    }
    allParticipants.value = participants
      .map((participant) => ({
        id: participant.id,
        name: participant.name,
        eventCount: counts.get(participant.id) ?? 0,
        lastAttendDate: lastAttendByParticipant.get(participant.id)?.date ?? null,
        lastAttendEventName:
          lastAttendByParticipant.get(participant.id)?.eventName ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (e: any) {
    allParticipantsError.value = e?.message ?? "Failed to load participants.";
  } finally {
    allParticipantsLoading.value = false;
  }
}

async function openAllParticipants() {
  closeAllViews();
  allParticipantsOpen.value = true;
  if (allParticipants.value.length === 0) {
    await loadAllParticipants();
  }
}

function closeAllParticipants() {
  allParticipantsOpen.value = false;
}

function closeAllVenues() {
  allVenuesOpen.value = false;
}

const isAllPages = computed(() => pageSize.value === "All");
const isAllBandPages = computed(() => bandPageSize.value === "All");
const isAllActsPages = computed(() => actsPageSize.value === "All");
const isAllVenuesPages = computed(() => venuesPageSize.value === "All");

const totalPages = computed(() => {
  if (isAllPages.value) {
    return 1;
  }
  const size = Number(pageSize.value);
  return Math.max(1, Math.ceil(filteredConcerts.value.length / size));
});

const filteredConcerts = computed(() => {
  const q = concertsSearch.value.trim().toLowerCase();
  const participantId = concertsParticipantId.value;
  const eventIdsForParticipant = participantId
    ? new Set(
        eventParticipants.value
          .filter((entry) => entry.participant_id === participantId)
          .map((entry) => entry.event_id)
      )
    : null;
  return allConcerts.value.filter((concert) => {
    if (!isPastOrToday(concert.date)) return false;
    if (eventIdsForParticipant && !eventIdsForParticipant.has(concert.id)) {
      return false;
    }
    if (!q) return true;
    return concert.name.toLowerCase().includes(q);
  });
});

const sortedConcerts = computed(() => {
  const dir = concertsSortDir.value === "asc" ? 1 : -1;
  return [...filteredConcerts.value].sort((a, b) => {
    let result = 0;
    switch (concertsSortKey.value) {
      case "date":
        result = compareNullable(a.date, b.date, (x, y) => x.localeCompare(y));
        break;
      case "name":
        result = compareNullable(a.name, b.name, (x, y) => x.localeCompare(y));
        break;
      case "venue":
        result = compareNullable(
          a.venueName,
          b.venueName,
          (x, y) => x.localeCompare(y)
        );
        break;
      case "bands":
        result = compareNullable(a.bandCount, b.bandCount, (x, y) => x - y);
        break;
      case "rating":
        result = compareNullable(a.rating, b.rating, (x, y) => x - y);
        break;
      default:
        result = 0;
    }
    return result * dir;
  });
});

const paginatedConcerts = computed(() => {
  if (isAllPages.value) {
    return sortedConcerts.value;
  }
  const size = Number(pageSize.value);
  const start = (currentPage.value - 1) * size;
  return sortedConcerts.value.slice(start, start + size);
});

const totalBandPages = computed(() => {
  if (isAllBandPages.value) {
    return 1;
  }
  const size = Number(bandPageSize.value);
  return Math.max(1, Math.ceil(filteredBands.value.length / size));
});

const filteredBands = computed(() => {
  const q = bandsSearch.value.trim().toLowerCase();
  const bandsList = q
    ? allBands.value.filter((band) =>
        band.band_name.toLowerCase().includes(q)
      )
    : allBands.value;
  return [...bandsList].sort((a, b) => a.band_name.localeCompare(b.band_name));
});

const sortedBands = computed(() => {
  const dir = bandsSortDir.value === "asc" ? 1 : -1;
  return [...filteredBands.value].sort((a, b) => {
    let result = 0;
    switch (bandsSortKey.value) {
      case "band":
        result = compareNullable(
          a.band_name,
          b.band_name,
          (x, y) => x.localeCompare(y)
        );
        break;
      case "lastSeen":
        result = compareNullable(
          a.last_seen_date,
          b.last_seen_date,
          (x, y) => x.localeCompare(y)
        );
        break;
      case "count":
        result = compareNullable(a.seen_count, b.seen_count, (x, y) => x - y);
        break;
      case "rating":
        result = compareNullable(a.rating, b.rating, (x, y) => x - y);
        break;
      case "venue":
        result = compareNullable(
          a.last_venue_name,
          b.last_venue_name,
          (x, y) => x.localeCompare(y)
        );
        break;
      default:
        result = 0;
    }
    return result * dir;
  });
});

const paginatedBands = computed(() => {
  if (isAllBandPages.value) {
    return sortedBands.value;
  }
  const size = Number(bandPageSize.value);
  const start = (bandPage.value - 1) * size;
  return sortedBands.value.slice(start, start + size);
});

const totalActsPages = computed(() => {
  if (isAllActsPages.value) {
    return 1;
  }
  const size = Number(actsPageSize.value);
  return Math.max(1, Math.ceil(filteredActs.value.length / size));
});

const totalVenuesPages = computed(() => {
  if (isAllVenuesPages.value) {
    return 1;
  }
  const size = Number(venuesPageSize.value);
  return Math.max(1, Math.ceil(filteredVenues.value.length / size));
});

const filteredActs = computed(() => {
  const q = actsSearch.value.trim().toLowerCase();
  if (!q) {
    return allActs.value;
  }
  return allActs.value.filter((entry) =>
    entry.band_name.toLowerCase().includes(q)
  );
});

const sortedActs = computed(() => {
  const dir = actsSortDir.value === "asc" ? 1 : -1;
  return [...filteredActs.value].sort((a, b) => {
    let result = 0;
    switch (actsSortKey.value) {
      case "date":
        result = compareNullable(a.date, b.date, (x, y) => x.localeCompare(y));
        break;
      case "band":
        result = compareNullable(
          a.band_name,
          b.band_name,
          (x, y) => x.localeCompare(y)
        );
        break;
      case "event":
        result = compareNullable(
          a.event_name,
          b.event_name,
          (x, y) => x.localeCompare(y)
        );
        break;
      case "venue":
        result = compareNullable(
          a.venue_name,
          b.venue_name,
          (x, y) => x.localeCompare(y)
        );
        break;
      case "rating":
        result = compareNullable(a.rating, b.rating, (x, y) => x - y);
        break;
      default:
        result = 0;
    }
    return result * dir;
  });
});

const paginatedActs = computed(() => {
  if (isAllActsPages.value) {
    return sortedActs.value;
  }
  const size = Number(actsPageSize.value);
  const start = (actsPage.value - 1) * size;
  return sortedActs.value.slice(start, start + size);
});

const filteredVenues = computed(() => {
  const q = venuesSearch.value.trim().toLowerCase();
  if (!q) {
    return allVenues.value;
  }
  return allVenues.value.filter((venue) =>
    venue.venue_name.toLowerCase().includes(q)
  );
});

const filteredParticipants = computed(() => {
  const q = participantsSearch.value.trim().toLowerCase();
  if (!q) {
    return allParticipants.value;
  }
  return allParticipants.value.filter((participant) =>
    participant.name.toLowerCase().includes(q)
  );
});

const sortedVenues = computed(() => {
  const dir = venuesSortDir.value === "asc" ? 1 : -1;
  return [...filteredVenues.value].sort((a, b) => {
    let result = 0;
    switch (venuesSortKey.value) {
      case "venue":
        result = compareNullable(
          a.venue_name,
          b.venue_name,
          (x, y) => x.localeCompare(y)
        );
        break;
      case "lastVisited":
        result = compareNullable(
          a.last_visited_date,
          b.last_visited_date,
          (x, y) => x.localeCompare(y)
        );
        break;
      case "count":
        result = compareNullable(a.visit_count, b.visit_count, (x, y) => x - y);
        break;
      case "rating":
        result = compareNullable(a.rating, b.rating, (x, y) => x - y);
        break;
      default:
        result = 0;
    }
    return result * dir;
  });
});

const sortedParticipants = computed(() => {
  const dir = participantsSortDir.value === "asc" ? 1 : -1;
  return [...filteredParticipants.value].sort((a, b) => {
    let result = 0;
    switch (participantsSortKey.value) {
      case "name":
        result = a.name.localeCompare(b.name);
        break;
      case "count":
        result = a.eventCount - b.eventCount;
        break;
      default:
        result = 0;
    }
    return result * dir;
  });
});

const paginatedVenues = computed(() => {
  if (isAllVenuesPages.value) {
    return sortedVenues.value;
  }
  const size = Number(venuesPageSize.value);
  const start = (venuesPage.value - 1) * size;
  return sortedVenues.value.slice(start, start + size);
});

watch([pageSize, allConcerts], () => {
  currentPage.value = 1;
});

watch([concertsSearch], () => {
  currentPage.value = 1;
});

watch([concertsSortKey, concertsSortDir], () => {
  currentPage.value = 1;
});

watch(totalPages, (nextTotal) => {
  if (currentPage.value > nextTotal) {
    currentPage.value = nextTotal;
  }
});

watch([bandPageSize, allBands, bandsSearch], () => {
  bandPage.value = 1;
});

watch([bandsSortKey, bandsSortDir], () => {
  bandPage.value = 1;
});

watch(totalBandPages, (nextTotal) => {
  if (bandPage.value > nextTotal) {
    bandPage.value = nextTotal;
  }
});

watch([actsPageSize, allActs, actsSearch], () => {
  actsPage.value = 1;
});

watch([actsSortKey, actsSortDir], () => {
  actsPage.value = 1;
});

watch(totalActsPages, (nextTotal) => {
  if (actsPage.value > nextTotal) {
    actsPage.value = nextTotal;
  }
});

watch([venuesPageSize, allVenues, venuesSearch], () => {
  venuesPage.value = 1;
});

watch([venuesSortKey, venuesSortDir], () => {
  venuesPage.value = 1;
});

watch(totalVenuesPages, (nextTotal) => {
  if (venuesPage.value > nextTotal) {
    venuesPage.value = nextTotal;
  }
});

function setConcertsSort(key: "date" | "name" | "venue" | "bands" | "rating") {
  toggleSort(key, concertsSortKey, concertsSortDir, defaultConcertsSortDir);
}

function setBandsSort(key: "band" | "lastSeen" | "count" | "rating" | "venue") {
  toggleSort(key, bandsSortKey, bandsSortDir, defaultBandsSortDir);
}

function setActsSort(key: "date" | "band" | "event" | "venue" | "rating") {
  toggleSort(key, actsSortKey, actsSortDir, defaultActsSortDir);
}

function setVenuesSort(key: "venue" | "lastVisited" | "count" | "rating") {
  toggleSort(key, venuesSortKey, venuesSortDir, defaultVenuesSortDir);
}

function setParticipantsSort(key: "name" | "count") {
  if (participantsSortKey.value === key) {
    participantsSortDir.value = participantsSortDir.value === "asc" ? "desc" : "asc";
    return;
  }
  participantsSortKey.value = key;
  participantsSortDir.value = key === "name" ? "asc" : "desc";
}

function toggleSort<K extends string>(
  key: K,
  activeKey: { value: K },
  activeDir: { value: "asc" | "desc" },
  defaultDir: (key: K) => "asc" | "desc"
) {
  if (activeKey.value === key) {
    activeDir.value = activeDir.value === "asc" ? "desc" : "asc";
    return;
  }
  activeKey.value = key;
  activeDir.value = defaultDir(key);
}

function defaultConcertsSortDir(key: "date" | "name" | "venue" | "bands" | "rating") {
  return key === "name" || key === "venue" ? "asc" : "desc";
}

function defaultBandsSortDir(key: "band" | "lastSeen" | "count" | "rating" | "venue") {
  return key === "band" || key === "venue" ? "asc" : "desc";
}

function defaultActsSortDir(key: "date" | "band" | "event" | "venue" | "rating") {
  return key === "band" || key === "event" || key === "venue" ? "asc" : "desc";
}

function defaultVenuesSortDir(key: "venue" | "lastVisited" | "count" | "rating") {
  return key === "venue" ? "asc" : "desc";
}

function compareNullable<T>(
  aVal: T | null | undefined,
  bVal: T | null | undefined,
  compare: (a: T, b: T) => number
) {
  const aMissing = aVal === null || aVal === undefined || aVal === "";
  const bMissing = bVal === null || bVal === undefined || bVal === "";
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  return compare(aVal as T, bVal as T);
}

function prevPage() {
  if (currentPage.value > 1) {
    currentPage.value -= 1;
  }
}

function nextPage() {
  if (currentPage.value < totalPages.value) {
    currentPage.value += 1;
  }
}

function prevBandPage() {
  if (bandPage.value > 1) {
    bandPage.value -= 1;
  }
}

function nextBandPage() {
  if (bandPage.value < totalBandPages.value) {
    bandPage.value += 1;
  }
}

function prevActsPage() {
  if (actsPage.value > 1) {
    actsPage.value -= 1;
  }
}

function nextActsPage() {
  if (actsPage.value < totalActsPages.value) {
    actsPage.value += 1;
  }
}

function prevVenuesPage() {
  if (venuesPage.value > 1) {
    venuesPage.value -= 1;
  }
}

function nextVenuesPage() {
  if (venuesPage.value < totalVenuesPages.value) {
    venuesPage.value += 1;
  }
}

async function refreshData() {
  dashboardLoading.value = true;
  try {
    const [statsResponse, concertsResponse, participants] = await Promise.all([
      getStats(),
      getLastConcerts(10),
      getConcertParticipants(),
    ]);
    stats.value = {
      ...statsResponse,
      participantsCount: participants.length,
    };
    concerts.value = concertsResponse;
    dashboardError.value = null;

    await loadAllConcerts();
    await loadAllBands();
    await loadAllActs();
    await loadAllVenues();
    if (allParticipantsOpen.value || allParticipants.value.length > 0) {
      await loadAllParticipants();
    }
    await syncParticipantCounts();
  } catch (error) {
    dashboardError.value = concertLoadError(error);
  } finally {
    dashboardLoading.value = false;
  }
}

async function syncParticipantCounts() {
  try {
    const eventParticipantsResponse = await getEventParticipants();
    eventParticipants.value = eventParticipantsResponse;
    const counts = new Map<number, number>();
    for (const entry of eventParticipantsResponse) {
      counts.set(entry.event_id, (counts.get(entry.event_id) ?? 0) + 1);
    }
    const applyCounts = (items: ConcertListItemDto[]) => {
      for (const concert of items) {
        concert.participantCount = counts.get(concert.id) ?? 0;
      }
    };
    applyCounts(concerts.value);
    applyCounts(allConcerts.value);
  } catch {
    // ignore participant count sync errors; core UI still works
  }
}

onMounted(refreshData);

watch(
  anyModalOpen,
  (open) => {
    document.body.classList.toggle("modal-open", open);
  },
  { immediate: true }
);

onUnmounted(() => {
  document.body.classList.remove("modal-open");
});

async function openDetails(concertId: number) {
  detailsOpen.value = true;
  selectedDetails.value = null;
  detailsError.value = null;

  try {
    const details = await getConcertDetails(concertId);
    if (!details.venueId || !details.venueName) {
      const fromList =
        allConcerts.value.find((concert) => concert.id === concertId) ??
        concerts.value.find((concert) => concert.id === concertId);
      if (fromList?.venueId && !details.venueId) {
        details.venueId = fromList.venueId;
      }
      if (fromList?.venueName && !details.venueName) {
        details.venueName = fromList.venueName;
      }
    }
    selectedDetails.value = details;
  } catch (e: any) {
    detailsError.value = e?.message ?? "Failed to load concert details.";
  }
}

async function refreshSelectedDetails() {
  if (!selectedDetails.value) return;
  detailsError.value = null;
  try {
    const details = await getConcertDetails(selectedDetails.value.id);
    if (!details.venueId || !details.venueName) {
      const fromList =
        allConcerts.value.find((concert) => concert.id === details.id) ??
        concerts.value.find((concert) => concert.id === details.id);
      if (fromList?.venueId && !details.venueId) {
        details.venueId = fromList.venueId;
      }
      if (fromList?.venueName && !details.venueName) {
        details.venueName = fromList.venueName;
      }
    }
    selectedDetails.value = details;
  } catch (e: any) {
    detailsError.value = e?.message ?? "Failed to load concert details.";
  }
}

function closeDetails() {
  detailsOpen.value = false;
}

function handleParticipantAdded(payload: {
  eventId: number;
  participantId: number;
  participantName: string;
  isNew: boolean;
}) {
  const bump = (items: ConcertListItemDto[]) => {
    const entry = items.find((concert) => concert.id === payload.eventId);
    if (entry) {
      entry.participantCount = (entry.participantCount ?? 0) + 1;
    }
  };
  bump(concerts.value);
  bump(allConcerts.value);
  if (payload.isNew && stats.value) {
    stats.value.participantsCount = (stats.value.participantsCount ?? 0) + 1;
  }
  if (allParticipantsOpen.value) {
    const existing = allParticipants.value.find(
      (participant) => participant.id === payload.participantId
    );
    if (existing) {
      existing.eventCount += 1;
      const latestDate = selectedDetails.value?.date ?? null;
      if (latestDate && (!existing.lastAttendDate || latestDate > existing.lastAttendDate)) {
        existing.lastAttendDate = latestDate;
        existing.lastAttendEventName = selectedDetails.value?.name ?? null;
      }
    } else if (payload.isNew) {
      allParticipants.value.push({
        id: payload.participantId,
        name: payload.participantName,
        eventCount: 1,
        lastAttendDate: selectedDetails.value?.date ?? null,
        lastAttendEventName: selectedDetails.value?.name ?? null,
      });
    }
  }
}

async function handleParticipantRemoved(payload: { eventId: number; participantId: number }) {
  const drop = (items: ConcertListItemDto[]) => {
    const entry = items.find((concert) => concert.id === payload.eventId);
    if (entry) {
      entry.participantCount = Math.max(0, (entry.participantCount ?? 0) - 1);
    }
  };
  drop(concerts.value);
  drop(allConcerts.value);
  await syncParticipantCounts();
  if (allParticipantsOpen.value) {
    await loadAllParticipants();
  }
}

async function openParticipantConcerts(participant: ParticipantSummaryDto) {
  if (eventParticipants.value.length === 0) {
    await syncParticipantCounts();
  }
  concertsParticipantId.value = participant.id;
  concertsParticipantName.value = participant.name;
  concertsSearch.value = "";
  openAllConcerts();
}

function clearConcertsParticipantFilter() {
  concertsParticipantId.value = null;
  concertsParticipantName.value = null;
}

async function confirmDeleteEvent() {
  if (!selectedDetails.value) return;
  const ok = window.confirm(
    t('Delete event "{name}"? This cannot be undone.', { name: selectedDetails.value.name })
  );
  if (!ok) return;

  try {
    await deleteConcertEvent(selectedDetails.value.id);
    detailsOpen.value = false;
    await refreshData();
  } catch (e: any) {
    detailsError.value = e?.message ?? "Failed to delete event.";
  }
}

async function confirmDeleteBand() {
  if (!bandDetails.value) return;
  const ok = window.confirm(
    t('Delete band "{name}"? This cannot be undone.', { name: bandDetails.value.name })
  );
  if (!ok) return;

  try {
    await deleteConcertBand(bandDetails.value.id);
    bandDetailsOpen.value = false;
    await refreshData();
  } catch (e: any) {
    bandDetailsError.value = e?.message ?? "Failed to delete band.";
  }
}

async function confirmDeleteVenue() {
  if (!venueDetails.value) return;
  const ok = window.confirm(
    t('Delete venue "{name}"? This cannot be undone.', { name: venueDetails.value.name })
  );
  if (!ok) return;

  try {
    await deleteConcertVenue(venueDetails.value.id);
    venueDetailsOpen.value = false;
    await refreshData();
  } catch (e: any) {
    venueDetailsError.value = e?.message ?? "Failed to delete venue.";
  }
}

function resetBackupSelection() {
  backupFile.value = null;
  importMode.value = null;
  backupError.value = "";
  backupMessage.value = "";
}

function selectBackup(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  resetBackupSelection();
  backupFile.value = file;
  input.value = "";
}

async function downloadBackup() {
  backupBusy.value = true;
  backupError.value = "";
  backupMessage.value = "";
  try {
    const backup = await exportDatabase();
    const url = URL.createObjectURL(backup);
    const link = document.createElement("a");
    link.href = url;
    link.download = `concerttracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    backupError.value = "Could not export the database.";
  } finally {
    backupBusy.value = false;
  }
}

function requestBackupRestore() {
  if (importMode.value === "replace") sensitiveAction.value = "replace_backup";
  else void restoreBackup();
}

async function runConfirmedAction() {
  const action = sensitiveAction.value;
  sensitiveAction.value = undefined;
  if (action === "replace_backup") await restoreBackup();
  if (action === "clear_concerts") await deleteMyConcertData();
}

function confirmationExpired(error: unknown) {
  return isAxiosError(error) && error.response?.data?.code === "REAUTHENTICATION_REQUIRED";
}

async function restoreBackup() {
  const file = backupFile.value;
  const mode = importMode.value;
  if (!file || !mode || backupBusy.value) return;
  backupBusy.value = true;
  backupError.value = "";
  try {
    const backup: unknown = JSON.parse(await file.text());
    await importDatabase(backup, mode);
    resetBackupSelection();
    bandLookup.value = [];
    await refreshData();
    backupMessage.value = "Database imported successfully.";
  } catch (error) {
    if (error instanceof SyntaxError) {
      backupError.value = "This file does not contain valid JSON.";
    } else if (confirmationExpired(error)) {
      backupError.value = "Your confirmation expired. Confirm the import again.";
    } else if (isAxiosError(error)) {
      backupError.value = error.response?.status === 413
        ? "The backup exceeds the upload limit."
        : error.response?.data?.message ?? "Could not import the database.";
    } else {
      backupError.value = "Could not read the backup file.";
    }
  } finally {
    backupBusy.value = false;
  }
}

async function deleteMyConcertData() {
  if (backupBusy.value) return;
  backupBusy.value = true;
  backupError.value = "";
  backupMessage.value = "";

  try {
    await clearAllData();
    detailsOpen.value = false;
    bandDetailsOpen.value = false;
    venueDetailsOpen.value = false;
    createOpen.value = false;
    updateOpen.value = false;
    updateEventId.value = null;
    allConcerts.value = [];
    allBands.value = [];
    allActs.value = [];
    allVenues.value = [];
    allParticipants.value = [];
    await refreshData();
    backupMessage.value = "Your concert data was deleted.";
  } catch (error) {
    backupError.value = confirmationExpired(error)
      ? "Your confirmation expired. Confirm the deletion again."
      : "Could not delete your concert data.";
  } finally {
    backupBusy.value = false;
  }
}

async function openVenueDetailsFromEvent(venueId: number) {
  await openVenueDetails(venueId, true);
  detailsOpen.value = false;
}

async function openBandDetails(bandId: number) {
  bandDetailsOpen.value = true;
  bandDetails.value = null;
  bandDetailsError.value = null;

  if (bandLookup.value.length === 0) {
    try {
      bandLookup.value = await getConcertBands();
    } catch (e: any) {
      bandLookupError.value = e?.message ?? "Failed to load band lookups.";
    }
  }

  if (allActs.value.length === 0) {
    await loadAllActs();
  }

  try {
    bandDetails.value = await getConcertBandById(bandId);
  } catch (e: any) {
    bandDetailsError.value = e?.message ?? "Failed to load band details.";
  }
}

function closeBandDetails() {
  bandDetailsOpen.value = false;
}

async function openVenueDetails(venueId: number, fromEvent = false) {
  venueDetailsOpen.value = true;
  venueDetails.value = null;
  venueDetailsError.value = null;
  returnToEventDetails.value = fromEvent;

  try {
    venueDetails.value = await getConcertVenueById(venueId);
  } catch (e: any) {
    venueDetailsError.value = e?.message ?? "Failed to load venue details.";
  }
}

function closeVenueDetails() {
  venueDetailsOpen.value = false;
  if (returnToEventDetails.value && selectedDetails.value) {
    detailsOpen.value = true;
  }
  returnToEventDetails.value = false;
}

async function jumpToBandActs(bandName: string) {
  actsSearch.value = bandName;
  await openAllActs();
  bandDetailsOpen.value = false;
}

async function saveBandDetails(payload: CreateConcertBandDto) {
  if (!bandDetails.value) {
    return;
  }

  bandDetailsSaving.value = true;
  bandDetailsError.value = null;

  try {
    await updateConcertBand(bandDetails.value.id, payload);
    bandDetails.value = await getConcertBandById(bandDetails.value.id);

    if (allBandsOpen.value || allBands.value.length > 0) {
      await loadAllBands();
    }
    if (allActsOpen.value || allActs.value.length > 0) {
      await loadAllActs();
    }
  } catch (e: any) {
    bandDetailsError.value = e?.message ?? "Failed to update band.";
  } finally {
    bandDetailsSaving.value = false;
  }
}

async function saveVenueDetails(payload: CreateConcertVenueDto) {
  if (!venueDetails.value) {
    return;
  }

  venueDetailsSaving.value = true;
  venueDetailsError.value = null;

  try {
    await updateConcertVenue(venueDetails.value.id, payload);
    venueDetails.value = await getConcertVenueById(venueDetails.value.id);

    if (allVenuesOpen.value || allVenues.value.length > 0) {
      await loadAllVenues();
    }
  } catch (e: any) {
    venueDetailsError.value = e?.message ?? "Failed to update venue.";
  } finally {
    venueDetailsSaving.value = false;
  }
}

function openCreate() {
  createOpen.value = true;
}

function openUpdateEvent() {
  if (!selectedDetails.value) return;
  updateEventId.value = selectedDetails.value.id;
  updateOpen.value = true;
  detailsOpen.value = false;
}

function closeEventModal() {
  createOpen.value = false;
  updateOpen.value = false;
  updateEventId.value = null;
}

async function handleEventUpdated() {
  reopenEventId.value = updateEventId.value;
  await refreshData();
  if (reopenEventId.value) {
    await openDetails(reopenEventId.value);
    reopenEventId.value = null;
  }
}
</script>

<style scoped>
.page {
  max-width: 1100px;
  margin: 0 auto;
  padding: 18px;
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.header h1 {
  margin: 0;
  font-size: 22px;
}

.title-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: none;
  background: none;
  padding: 0;
  color: inherit;
  cursor: pointer;
}

.title-icon {
  width: 20px;
  height: 20px;
}

.title-link h1 {
  margin: 0;
}

.sub {
  margin-top: 4px;
  color: rgba(0, 0, 0, 0.6);
  font-size: 13px;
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

.header-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.dashboard-nav {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 16px;
  padding: 3px;
  border-bottom: 1px solid var(--border);
}

.dashboard-nav button {
  flex: 0 0 auto;
  min-height: 44px;
  padding: 0 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  font: inherit;
}

.dashboard-nav button[aria-current],
.dashboard-nav button:hover {
  color: var(--text);
  border-bottom-color: currentColor;
}

.next-concert {
  padding: clamp(16px, 3vw, 28px);
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--card);
  margin-bottom: 16px;
}

.next-concert h2 {
  margin: 0 0 10px;
  font-size: 0.875rem;
  color: var(--muted);
}

.next-concert-link {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  padding: 12px 0;
  border: 0;
  border-top: 1px solid var(--border);
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.next-concert-link:hover strong {
  text-decoration: underline;
}

.next-date,
.next-info {
  min-width: 0;
}

.next-info {
  display: grid;
  flex: 1;
  gap: 4px;
  overflow-wrap: anywhere;
}

.next-info strong {
  font-size: clamp(1.35rem, 3vw, 2rem);
  line-height: 1.15;
}

.next-info span {
  color: var(--muted);
}

.next-arrow {
  margin-left: auto;
  font-size: 1.5rem;
}

.dashboard-tables {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 16px;
}

@media (max-width: 720px) {
  .dashboard-tables {
    grid-template-columns: minmax(0, 1fr);
  }

  .dashboard-nav button {
    padding-inline: 8px;
  }

  .next-concert-link {
    flex-wrap: wrap;
  }

  .next-date {
    flex-basis: 100%;
  }
}

.load-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--card);
  color: var(--text);
}

.load-error p {
  margin: 0;
}

/* removed dashboard upcoming filter */

.settings-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.25);
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 16px;
  z-index: 20;
}

.settings-panel {
  width: min(320px, 100%);
  background: var(--card);
  border-radius: 12px;
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  max-height: 100%;
  overflow: auto;
  height: fit-content;
  color: var(--text);
}

.settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border);
}

.settings-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}

.language-field {
  display: grid;
  gap: 6px;
}

.language-field select {
  min-height: 44px;
  padding: 6px 10px;
  color: var(--text);
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 8px;
  font: inherit;
}

.settings-body {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.backup-import {
  display: grid;
  gap: 8px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.backup-import p {
  margin: 0;
}

.close {
  border: 1px solid var(--border);
  background: var(--card);
  color: var(--text);
  border-radius: 10px;
  padding: 6px 10px;
  cursor: pointer;
}

@media (max-width: 720px) {
  .header {
    flex-direction: column;
    align-items: flex-start;
  }
}

@media (max-width: 720px) {
  .page {
    padding: 14px;
  }

  .header {
    align-items: flex-start;
  }

  .header-actions {
    width: 100%;
  }

  .header-actions > * {
    width: 100%;
    justify-content: space-between;
  }

  .settings-panel {
    width: 100%;
  }

}
</style>
