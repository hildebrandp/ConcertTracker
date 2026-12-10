<template>
  <div class="entry-search">
    <div class="search-input">
      <input
        :id="id"
        ref="input"
        :value="query"
        :placeholder="placeholder"
        :readonly="selected"
        :role="selected ? undefined : 'combobox'"
        :aria-autocomplete="selected ? undefined : 'list'"
        :aria-expanded="selected ? undefined : expanded"
        :aria-controls="expanded ? listId : undefined"
        :aria-activedescendant="expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined"
        :aria-describedby="selected ? statusId : noMatches ? hintId : undefined"
        :aria-invalid="noMatches || undefined"
        autocomplete="off"
        type="text"
        @focus="open = true"
        @blur="close"
        @input="updateQuery"
        @keydown="handleKey"
      />
      <button v-if="selected" type="button" class="search-action" @click="changeSelection">
        {{ t('Change selection') }}
      </button>
      <button v-else-if="query" type="button" class="search-action" :aria-label="clearLabel" @click="clearQuery">
        <span aria-hidden="true">×</span>
      </button>
    </div>

    <p v-if="selected" :id="statusId" class="search-status">
      <span aria-hidden="true">✓</span> {{ t('Existing entry selected') }}
      <span v-if="selectedDescription"> · {{ selectedDescription }}</span>
    </p>

    <div v-if="expanded" :id="listId" class="search-results" role="listbox" :aria-label="resultsLabel">
      <button
        v-for="(entry, index) in matches"
        :id="optionId(index)"
        :key="entry.id"
        :aria-selected="activeIndex === index"
        role="option"
        type="button"
        tabindex="-1"
        @mousedown.prevent
        @click="choose(entry)"
      >
        <strong>{{ entry.name }}</strong>
        <small v-if="describe(entry)">{{ describe(entry) }}</small>
      </button>
    </div>

    <p v-if="noMatches" :id="hintId" class="search-hint" role="status">{{ t('No matching entries. Check the spelling or create a new entry.') }}</p>
    <button v-if="!selected" type="button" class="create-action" @click="emit('create')">
      {{ createLabel }}
    </button>
  </div>
</template>

<script setup lang="ts" generic="Entry extends { id: number; name: string }">
import { computed, nextTick, ref } from "vue";
import { t } from "../../i18n";
import { normalizeSearchName } from "./entrySearch";

const props = defineProps<{
  id: string;
  query: string;
  entries: Entry[];
  selectedId: number | null;
  ready: boolean;
  placeholder: string;
  resultsLabel: string;
  clearLabel: string;
  createLabel: string;
  describe: (entry: Entry) => string;
}>();

const emit = defineEmits<{
  "update:query": [query: string];
  select: [entry: Entry];
  change: [];
  create: [];
}>();

const input = ref<HTMLInputElement>();
const open = ref(false);
const activeIndex = ref(-1);
const listId = computed(() => `${props.id}-results`);
const statusId = computed(() => `${props.id}-selection`);
const hintId = computed(() => `${props.id}-hint`);
const selected = computed(() => props.selectedId !== null);
const selectedDescription = computed(() => {
  const entry = props.entries.find((candidate) => candidate.id === props.selectedId);
  return entry ? props.describe(entry) : "";
});
const normalizedQuery = computed(() => normalizeSearchName(props.query));
const searchableEntries = computed(() => props.entries.map((entry) => ({
  entry,
  name: normalizeSearchName(entry.name),
})));

const matches = computed(() => {
  const query = normalizedQuery.value;
  if (!query) return [];
  const exact: Entry[] = [];
  const prefix: Entry[] = [];
  const partial: Entry[] = [];
  for (const { entry, name } of searchableEntries.value) {
    if (name === query) exact.push(entry);
    else if (name.startsWith(query)) prefix.push(entry);
    else if (name.includes(query)) partial.push(entry);
  }
  return [...exact, ...prefix, ...partial].slice(0, 6);
});

const expanded = computed(() => open.value && !selected.value && matches.value.length > 0);
const noMatches = computed(() =>
  props.ready && !selected.value && Boolean(normalizedQuery.value) && matches.value.length === 0,
);

function optionId(index: number) {
  return `${listId.value}-${index}`;
}

function close() {
  open.value = false;
  activeIndex.value = -1;
}

function updateQuery(event: Event) {
  emit("update:query", (event.target as HTMLInputElement).value);
  open.value = true;
  activeIndex.value = -1;
}

function choose(entry: Entry) {
  emit("select", entry);
  close();
}

async function changeSelection() {
  emit("change");
  await nextTick();
  input.value?.focus();
  input.value?.select();
  open.value = true;
}

async function clearQuery() {
  emit("update:query", "");
  activeIndex.value = -1;
  await nextTick();
  input.value?.focus();
}

async function handleKey(event: KeyboardEvent) {
  if (event.isComposing || selected.value) return;
  if (event.key === "Escape" && open.value && normalizedQuery.value) {
    event.preventDefault();
    event.stopPropagation();
    close();
    return;
  }
  const last = matches.value.length - 1;
  if (last < 0) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    open.value = true;
    activeIndex.value = event.key === "ArrowDown"
      ? (activeIndex.value >= last ? 0 : activeIndex.value + 1)
      : (activeIndex.value <= 0 ? last : activeIndex.value - 1);
    await nextTick();
    document.getElementById(optionId(activeIndex.value))?.scrollIntoView({ block: "nearest" });
  } else if (event.key === "Enter" && expanded.value) {
    event.preventDefault();
    const entry = matches.value[activeIndex.value];
    if (entry) choose(entry);
  }
}
</script>

<style scoped>
.entry-search {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.search-input {
  display: flex;
  gap: 6px;
}

.search-input input,
.search-action {
  min-height: 44px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card);
  color: var(--text);
  font: inherit;
}

.search-input input {
  flex: 1;
  min-width: 0;
  padding: 8px 10px;
}

.search-input input[aria-invalid="true"] {
  border-color: var(--danger);
}

.search-action {
  max-width: 48%;
  padding: 6px 10px;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.search-results {
  list-style: none;
  padding: 0;
  margin: 0;
  max-height: 16rem;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card);
}

.search-results button {
  display: grid;
  align-content: center;
  gap: 2px;
  width: 100%;
  min-height: 44px;
  padding: 8px 10px;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
}

.search-results button + button {
  border-top: 1px solid var(--border);
}

.search-results button[aria-selected="true"],
.search-results button:hover {
  background: var(--bg);
  box-shadow: inset 3px 0 var(--accent);
}

.search-status,
.search-hint,
.search-results small {
  margin: 0;
  color: var(--muted);
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

.search-status > span:first-child,
.create-action {
  color: var(--accent);
}

.create-action {
  justify-self: start;
  min-height: 44px;
  padding: 4px 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  text-align: left;
  text-decoration: underline;
  font: inherit;
  overflow-wrap: anywhere;
}

@media (max-width: 720px) {
  .search-input input {
    font-size: 16px;
  }
}
</style>
