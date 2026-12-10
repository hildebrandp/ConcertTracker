<template>
  <div class="sharing-settings">
    <h3>{{ t('Share concerts') }}</h3>
    <p>{{ t('Anyone signed in to this ConcertTracker instance with the link can see your profile name and your past and upcoming concerts, including their lineups.') }}</p>

    <p v-if="loading" role="status">{{ t('Loading…') }}</p>
    <template v-else-if="token">
      <label for="concert-share-link">{{ t('Profile link') }}</label>
      <input id="concert-share-link" ref="linkInput" type="url" readonly :value="shareLink"
        @focus="linkInput?.select()" />

      <div class="sharing-actions">
        <button type="button" class="secondary" @click="copyLink">
          {{ t(copied ? 'Copied' : 'Copy profile link') }}
        </button>
        <a :href="shareLink" target="_blank" rel="noopener noreferrer">{{ t('Open shared profile') }}</a>
      </div>
      <button type="button" class="secondary" :disabled="saving || disabled" @click="changeSharing(false)">
        {{ t('Disable sharing') }}
      </button>
    </template>
    <button v-else-if="loaded" type="button" class="secondary" :disabled="saving || disabled"
      @click="changeSharing(true)">
      {{ t('Enable sharing') }}
    </button>
    <button v-else type="button" class="secondary" @click="load">
      {{ t('Try again') }}
    </button>
    <p v-if="notice" role="status">{{ t(notice) }}</p>
    <p v-if="error" class="sharing-error" role="alert">{{ t(error) }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { disableConcertShare, enableConcertShare, getConcertShare } from "../api/profileApi";
import { t } from "../i18n";

defineProps<{ disabled: boolean }>();

const token = ref<string | null>(null);
const loading = ref(true);
const loaded = ref(false);
const saving = ref(false);
const copied = ref(false);
const notice = ref("");
const error = ref("");
const linkInput = ref<HTMLInputElement>();
const shareLink = computed(() => {
  const url = new URL(location.pathname, location.origin);
  url.hash = new URLSearchParams({ "concert-profile": token.value ?? "" }).toString();
  return url.href;
});

async function load() {
  loading.value = true;
  error.value = "";
  try {
    token.value = await getConcertShare();
    loaded.value = true;
  } catch {
    error.value = "Could not load sharing settings.";
  } finally {
    loading.value = false;
  }
}

async function changeSharing(enable: boolean) {
  if (saving.value) return;
  saving.value = true;
  copied.value = false;
  error.value = "";
  notice.value = "";
  try {
    if (enable) {
      token.value = await enableConcertShare();
    } else {
      await disableConcertShare();
      token.value = null;
      notice.value = "The profile link was disabled.";
    }
  } catch {
    error.value = "Could not change concert sharing.";
  } finally {
    saving.value = false;
  }
}

async function copyLink() {
  if (!token.value) return;
  notice.value = "";
  try {
    await navigator.clipboard.writeText(shareLink.value);
    copied.value = true;
  } catch {
    linkInput.value?.focus();
    linkInput.value?.select();
    notice.value = "Select and copy the profile link.";
  }
}

onMounted(load);
</script>

<style scoped>
h3 {
  margin: 0 0 0.75rem;
  font-size: 1rem;
}

p {
  margin: 0.35rem 0 0.65rem;
  color: var(--muted);
}

label {
  display: block;
  font-weight: 600;
  margin-bottom: 4px;
}

input {
  width: 100%;
  min-height: 44px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}

.sharing-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin: 8px 0;
}

a {
  color: var(--accent);
}

.sharing-error {
  color: var(--danger);
}
</style>
