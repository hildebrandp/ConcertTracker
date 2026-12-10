<template>
  <section v-if="enabled || trusted || setup">
    <h3>{{ t('Authenticator app') }}</h3>
    <p v-if="enabled" role="status">{{ t('Authenticator codes are enabled.') }}</p>
    <p v-else-if="trusted">{{ t('To set up an authenticator, revoke trusted browsers and sign in with MFA again.') }}</p>
    <form v-else-if="setup" @submit.prevent="confirm">
      <p>{{ t('Scan the QR code with your authenticator app, or enter this setup key manually.') }}</p>
      <img :src="setup.qr" :alt="t('Authenticator setup QR code')" width="180" height="180" />
      <label for="totp-secret">{{ t('Setup key') }}</label>
      <input id="totp-secret" :value="setup.secret" readonly />
      <label for="totp-setup-code">{{ t('Authenticator code') }}</label>
      <input id="totp-setup-code" v-model="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}"
        maxlength="6" required :disabled="busy" />
      <button class="primary" type="submit" :disabled="busy">{{ t('Enable authenticator') }}</button>
      <button type="button" :disabled="busy" @click="cancel">{{ t('Cancel setup') }}</button>
    </form>
    <template v-if="enabled">
      <p>{{ t('Trusted browsers skip MFA for 30 days after a successful authenticator code.') }}</p>
      <button type="button" :disabled="busy" @click="forget">{{ t('Revoke all trusted browsers') }}</button>
    </template>
    <p v-if="status" role="status">{{ t(status) }}</p>
    <p v-if="error" class="error" role="alert">{{ t(error) }}</p>
  </section>
</template>

<script setup lang="ts">
import { t } from "../i18n";
import axios from "axios";
import { ref } from "vue";
import { finishTotp, revokeTrustedDevices } from "../api/authApi";

defineProps<{ enabled: boolean; trusted: boolean; setup?: { secret: string; qr: string } }>();
const emit = defineEmits<{ enabled: []; cancel: []; "session-expired": [] }>();
const code = ref("");
const busy = ref(false);
const error = ref("");
const status = ref("");

async function run(action: () => Promise<void>, fallback: string) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  status.value = "";
  try {
    await action();
  } catch (cause) {
    const response = axios.isAxiosError(cause) ? cause.response : undefined;
    if (response?.data?.code === "SESSION_REQUIRED") emit("session-expired");
    error.value = response?.status === 429 ? "Too many attempts. Try again in a minute." : fallback;
  } finally {
    code.value = "";
    busy.value = false;
  }
}

function cancel() {
  code.value = "";
  error.value = "";
  emit("cancel");
}

function confirm() {
  return run(async () => {
    await finishTotp(code.value);
    emit("enabled");
  }, "That code could not be verified. Check your authenticator or restart setup.");
}

function forget() {
  return run(async () => {
    const result = await revokeTrustedDevices();
    if (result.requiresLogin) emit("session-expired");
    else status.value = "Trusted browsers revoked.";
  }, "Could not revoke trusted browsers.");
}
</script>

<style scoped>
section { margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--border); }
h3 { margin: 0 0 .75rem; font-size: 1rem; }
p { color: var(--muted); }
form { display: grid; gap: .5rem; }
label { font-weight: 600; }
input { padding: .5rem .65rem; border: 1px solid var(--border); border-radius: .4rem; font: inherit; }
input { background: var(--bg); color: var(--text); }
img { max-width: 100%; height: auto; }
.error { color: var(--danger); }
</style>
