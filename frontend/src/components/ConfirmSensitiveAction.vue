<template>
  <dialog ref="dialog" aria-labelledby="confirm-sensitive-action-title" @close="emit('cancel')" @cancel.prevent="close">
    <h2 id="confirm-sensitive-action-title">{{ deleting ? t('Delete your concert data?') : t('Replace your concert data?') }}</h2>
    <p>{{ deleting
      ? t('Your concerts, bands, setlists and participants will be deleted. Shared venues will be kept.')
      : t('This backup will replace your concerts, bands, setlists and participants. Shared venues will be kept.') }}</p>
    <p v-if="error" role="alert" class="error">{{ t(error) }}</p>

    <form v-if="!challenge" @submit.prevent="submitPassword">
      <label for="confirm-action-password">{{ t('Confirm with your password') }}</label>
      <input id="confirm-action-password" v-model="password" type="password" autocomplete="current-password"
        required autofocus :disabled="busy" />
      <div class="actions">
        <button type="button" class="secondary" :disabled="busy" @click="close">{{ t('Cancel') }}</button>
        <button type="submit" class="confirm" :disabled="busy">{{ busy ? t('Checking…') : t('Continue') }}</button>
      </div>
    </form>
    <div v-else>
      <form v-if="challenge.purpose === 'totp' || useCode" @submit.prevent="submitCode">
        <label for="confirmation-totp">{{ t('Authenticator code') }}</label>
        <input id="confirmation-totp" v-model="code" inputmode="numeric" autocomplete="one-time-code"
          pattern="[0-9]{6}" maxlength="6" required :disabled="busy" />
        <div class="actions">
          <button type="button" class="secondary" :disabled="busy" @click="close">{{ t('Cancel') }}</button>
          <button type="submit" class="confirm" :disabled="busy">{{ t('Verify code') }}</button>
        </div>
      </form>
      <template v-else>
      <p>{{ t('Verify your passkey to confirm this action.') }}</p>
      <div class="actions">
        <button type="button" class="secondary" :disabled="busy" @click="close">{{ t('Cancel') }}</button>
        <button type="button" class="confirm" :disabled="busy" @click="submitPasskey">
          {{ busy ? t('Waiting for passkey…') : t('Verify passkey') }}
        </button>
      </div>
      <button v-if="challenge.totpAvailable" type="button" class="secondary" :disabled="busy" @click="useCode = true">
        {{ t('Use an authenticator code') }}
      </button>
      </template>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { t } from "../i18n";
import axios from "axios";
import { startAuthentication } from "@simplewebauthn/browser";
import { computed, onMounted, ref, shallowRef } from "vue";
import { confirmSensitiveAction, verifyPasskey, verifyTotp, type MfaChallenge, type SensitiveAction } from "../api/authApi";

const props = defineProps<{ action: SensitiveAction }>();
const emit = defineEmits<{ confirmed: []; cancel: [] }>();
const dialog = ref<HTMLDialogElement>();
const password = ref("");
const error = ref("");
const busy = ref(false);
const challenge = shallowRef<Exclude<MfaChallenge, { purpose: "register" }>>();
const useCode = ref(false);
const code = ref("");
const deleting = computed(() => props.action === "clear_concerts");

onMounted(() => dialog.value?.showModal());

function close() {
  if (!busy.value) dialog.value?.close();
}

async function submitPassword() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const result = await confirmSensitiveAction(password.value, props.action);
    if (result.kind === "mfa") challenge.value = result.challenge;
    else emit("confirmed");
  } catch (cause) {
    const code = axios.isAxiosError(cause) ? cause.response?.data?.code : undefined;
    if (code === "INVALID_CREDENTIALS") error.value = "The password is incorrect.";
    else if (code === "SESSION_REQUIRED" || code === "INVALID_CSRF_TOKEN") error.value = "Your session changed. Reload the page and try again.";
    else if (axios.isAxiosError(cause) && cause.response?.status === 429) error.value = "Too many attempts. Try again in a minute.";
    else error.value = "Could not confirm your identity. Try again.";
  } finally {
    password.value = "";
    busy.value = false;
  }
}

async function submitPasskey() {
  const pending = challenge.value;
  if (pending?.purpose !== "authenticate" || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const response = await startAuthentication({ optionsJSON: pending.options });
    await verifyPasskey(pending.token, response);
    emit("confirmed");
  } catch (cause) {
    if (axios.isAxiosError(cause)) {
      challenge.value = undefined;
      error.value = "The passkey could not be verified. Enter your password again.";
    } else {
      error.value = "The passkey prompt could not be completed. Try again.";
    }
  } finally {
    busy.value = false;
  }
}
async function submitCode() {
  const pending = challenge.value;
  if (!pending || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await verifyTotp(pending.token, code.value);
    emit("confirmed");
  } catch {
    error.value = "That code is invalid or already used. Try the next code.";
  } finally {
    code.value = "";
    busy.value = false;
  }
}
</script>

<style scoped>
dialog {
  width: min(100% - 2rem, 27rem);
  padding: 1.25rem;
  border: 1px solid var(--border);
  border-radius: .75rem;
  background: var(--card);
  color: var(--text);
}
dialog::backdrop { background: rgb(0 0 0 / 45%); }
h2 { margin: 0; font-size: 1.25rem; }
p { color: var(--muted); }
form { display: grid; gap: .55rem; }
label { font-weight: 600; }
input, button {
  min-height: 2.45rem;
  padding: .45rem .65rem;
  border: 1px solid var(--border);
  border-radius: .4rem;
  font: inherit;
}
input, button.secondary { background: var(--bg); color: var(--text); }
.actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: .5rem; margin-top: .5rem; }
button { cursor: pointer; }
button.confirm { background: #8d2530; color: white; }
.error { color: var(--danger); }
</style>
