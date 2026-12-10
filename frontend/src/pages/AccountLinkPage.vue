<template>
  <main class="account-link-page">
    <section aria-labelledby="set-password-title">
      <h1 id="set-password-title">{{ t('Set your password') }}</h1>
      <form @submit.prevent="submit">
        <label for="link-password">{{ t('New password') }}</label>
        <input id="link-password" v-model="password" type="password" autocomplete="new-password" minlength="15" required :disabled="busy" />
        <small>{{ t('Use at least 15 characters.') }}</small>
        <label for="link-confirmation">{{ t('Confirm password') }}</label>
        <input id="link-confirmation" v-model="confirmation" type="password" autocomplete="new-password" required :disabled="busy" />
        <p v-if="error" role="alert">{{ t(error) }}</p>
        <button type="submit" :disabled="busy">{{ busy ? t('Saving…') : t('Set password') }}</button>
      </form>
      <button class="back" type="button" :disabled="busy" @click="emit('cancel')">{{ t('Back to sign in') }}</button>
    </section>
  </main>
</template>

<script setup lang="ts">
import { t } from "../i18n";
import axios from "axios";
import { ref } from "vue";
import { redeemAccountLink } from "../api/accountAdminApi";

const props = defineProps<{ token: string }>();
const emit = defineEmits<{ complete: []; cancel: [] }>();
const password = ref("");
const confirmation = ref("");
const error = ref("");
const busy = ref(false);

async function submit() {
  if (busy.value) return;
  if (password.value !== confirmation.value || [...password.value.trim()].length < 15) {
    error.value = "Enter two matching passwords with at least 15 characters.";
    return;
  }
  error.value = "";
  busy.value = true;
  try {
    await redeemAccountLink(props.token, password.value);
    emit("complete");
  } catch (cause) {
    const response = axios.isAxiosError(cause) ? cause.response : undefined;
    if (response?.data?.code === "INVALID_NEW_PASSWORD") {
      error.value = "Choose a unique password or passphrase with at least 15 characters.";
      return;
    }
    const status = response?.status;
    error.value = status === 400
      ? "This link is invalid, expired or already used. Ask an admin for a new one."
      : status === 429 ? "Too many attempts. Try again in a minute." : "Could not set your password. Try again.";
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.account-link-page { min-height: 100dvh; display: grid; place-items: center; padding: 1.5rem; }
section { width: min(100%, 26rem); padding: 1.5rem; background: var(--card); border: 1px solid var(--border); border-radius: .8rem; }
h1 { margin-top: 0; font-size: 1.5rem; }
form { display: grid; gap: .5rem; }
label { font-weight: 600; }
input, button { min-height: 2.5rem; padding: .45rem .7rem; border: 1px solid var(--border); border-radius: .45rem; font: inherit; }
input { background: var(--bg); color: var(--text); }
button { cursor: pointer; background: #0b4da2; color: white; }
.back { margin-top: .75rem; background: var(--bg); color: var(--text); }
small { color: var(--muted); }
p { color: var(--danger); }
</style>
