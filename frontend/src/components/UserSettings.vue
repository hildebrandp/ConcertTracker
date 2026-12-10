<template>
  <dialog ref="dialog" aria-labelledby="user-settings-title" @close="emit('close')" @cancel.prevent="close">
    <header>
      <h2 id="user-settings-title">{{ t('User settings') }}</h2>
      <button class="secondary" type="button" :disabled="busy" @click="close">{{ t('Close') }}</button>
    </header>
    <section aria-labelledby="profile-title">
      <h3 id="profile-title">{{ t('Profile') }}</h3>
      <p v-if="profileLoading" role="status">{{ t('Loading…') }}</p>
      <form v-else-if="profileLoaded" @submit.prevent="saveProfile">
        <label for="settings-full-name">{{ t('Full name') }}</label>
        <input id="settings-full-name" v-model="fullName" type="text" autocomplete="name"
          maxlength="150" :disabled="busy" aria-describedby="profile-name-help" />
        <small id="profile-name-help">{{ t('Your username stays the same. Leave the full name blank to remove it.') }}</small>
        <label class="profile-sharing">
          <input v-model="matchParticipantName" type="checkbox" :disabled="busy || !fullName.trim()" />
          {{ t('Allow others to match their concert companions to my profile name') }}
        </label>
        <button class="primary" type="submit" :disabled="busy">{{ t('Save profile') }}</button>
        <p v-if="profileSaved" role="status">{{ t('Profile saved.') }}</p>
      </form>
      <p v-if="profileError" class="error" role="alert">{{ t(profileError) }}</p>
      <button v-if="!profileLoading && !profileLoaded" class="secondary" type="button" @click="loadProfile">
        {{ t('Try again') }}
      </button>
    </section>
    <section>
      <ConcertSharingSettings :disabled="busy" />
    </section>
    <section>
      <h3>{{ t('Change password') }}</h3>
      <form @submit.prevent="submitPassword">
        <input type="hidden" name="username" autocomplete="username" :value="account.loginName" />
        <label for="settings-current-password">{{ t('Current password') }}</label>
        <input id="settings-current-password" v-model="currentPassword" type="password" autocomplete="current-password"
          required :disabled="busy" />
        <label for="settings-new-password">{{ t('New password') }}</label>
        <input id="settings-new-password" v-model="newPassword" type="password" autocomplete="new-password"
          minlength="15" aria-describedby="settings-password-hint" required :disabled="busy" />
        <small id="settings-password-hint">{{ t('Use at least 15 characters. Changing your password signs you out on all devices.') }}</small>
        <label for="settings-confirm-password">{{ t('Confirm new password') }}</label>
        <input id="settings-confirm-password" v-model="confirmation" type="password" autocomplete="new-password"
          required :disabled="busy" />
        <button class="primary" type="submit" :disabled="busy">{{ t('Change password') }}</button>
        <p v-if="passwordError" role="alert" class="error">{{ t(passwordError) }}</p>
      </form>
    </section>
    <section>
      <h3>{{ t('Two-factor authentication') }}</h3>
      <p v-if="passkeyEnabled" role="status">{{ t('Passkey enabled. You can use it as a second factor.') }}</p>
      <p v-else>{{ t('Use a passkey on your device or a security key as the second factor.') }}</p>
      <form v-if="!challenge && !totpSetup && (!passkeyEnabled || canSetUpTotp)"
        @submit.prevent="prepareSecondFactor">
        <label for="settings-mfa-password">{{ t('Current password') }}</label>
        <input id="settings-mfa-password" v-model="mfaPassword" type="password" autocomplete="current-password"
          required :disabled="busy" />
        <div class="passkey-actions">
          <button v-if="!passkeyEnabled" class="primary" type="submit" value="passkey" :disabled="busy">{{ t('Set up passkey') }}</button>
          <button v-if="canSetUpTotp" class="primary" type="submit" value="totp" :disabled="busy">{{ t('Set up authenticator') }}</button>
        </div>
      </form>
      <div v-if="challenge" class="passkey-actions">
        <button class="primary" type="button" :disabled="busy" @click="registerPasskey">{{ t('Create passkey') }}</button>
        <button class="secondary" type="button" :disabled="busy" @click="challenge = undefined">{{ t('Cancel setup') }}</button>
      </div>
      <p v-if="mfaError" role="alert" class="error">{{ t(mfaError) }}</p>
    </section>
    <TotpSettings :enabled="totpEnabled" :trusted="trustedDevice" :setup="totpSetup"
      @enabled="onTotpEnabled" @cancel="totpSetup = undefined" @session-expired="emit('session-expired')" />
    <section v-if="passkeyEnabled || totpEnabled">
      <h3>{{ t('Recovery codes') }}</h3>
      <p>{{ t('Save a set of single-use codes in a safe place in case you lose access to your second factor. Generating new codes invalidates any previous set.') }}</p>
      <form @submit.prevent="createRecoveryCodes">
        <label for="settings-recovery-password">{{ t('Current password') }}</label>
        <input id="settings-recovery-password" v-model="recoveryPassword" type="password" autocomplete="current-password"
          required :disabled="busy" />
        <button class="primary" type="submit" :disabled="busy">{{ t('Generate recovery codes') }}</button>
      </form>
      <p v-if="recoveryError" role="alert" class="error">{{ t(recoveryError) }}</p>
      <div v-if="recoveryCodes.length" class="recovery-codes">
        <p role="status">{{ t('Copy these codes now. They are shown only here.') }}</p>
        <label for="new-recovery-codes">{{ t('Your recovery codes') }}</label>
        <textarea id="new-recovery-codes" ref="recoveryList" :value="recoveryCodes.join('\n')" rows="10" readonly />
        <button class="secondary" type="button" @click="copyRecoveryCodes">{{ codesCopied ? t('Copied') : t('Copy codes') }}</button>
      </div>
    </section>
  </dialog>
</template>

<script setup lang="ts">
import { t } from "../i18n";
import axios from "axios";
import { getUserProfile, updateUserProfile } from "../api/profileApi";
import ConcertSharingSettings from "./ConcertSharingSettings.vue";
import TotpSettings from "./TotpSettings.vue";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { computed, onMounted, ref, shallowRef } from "vue";
import { beginPasskeySetup, beginTotp, changePassword, generateRecoveryCodes, getCurrentAccount, verifyPasskey, type Account, type MfaChallenge } from "../api/authApi";

const props = defineProps<{ account: Account }>();
const emit = defineEmits<{ close: []; "password-changed": []; "session-expired": []; "passkey-enabled": [] }>();
const dialog = ref<HTMLDialogElement>();
const currentPassword = ref("");
const newPassword = ref("");
const confirmation = ref("");
const mfaPassword = ref("");
const passwordError = ref("");
const mfaError = ref("");
const totpEnabled = ref(props.account.totpEnabled ?? false);
const trustedDevice = ref(props.account.trustedDevice ?? false);
const canSetUpTotp = computed(() => !totpEnabled.value && !trustedDevice.value);
const totpSetup = shallowRef<Awaited<ReturnType<typeof beginTotp>>>();
const passkeyEnabled = ref(props.account.passkeyEnabled ?? false);
const challenge = shallowRef<Extract<MfaChallenge, { purpose: "register" }>>();
const recoveryPassword = ref("");
const recoveryError = ref("");
const recoveryCodes = ref<string[]>([]);
const recoveryList = ref<HTMLTextAreaElement>();
const codesCopied = ref(false);
const busy = ref(false);

const fullName = ref("");
const matchParticipantName = ref(false);
const profileLoading = ref(true);
const profileLoaded = ref(false);
const profileSaved = ref(false);
const profileError = ref("");

async function loadProfile() {
  profileLoading.value = true;
  profileError.value = "";
  try {
    const profile = await getUserProfile();
    fullName.value = profile.fullName ?? "";
    matchParticipantName.value = profile.matchParticipantName;
    profileLoaded.value = true;
  } catch (cause) {
    if (axios.isAxiosError(cause) && cause.response?.status === 401) emit("session-expired");
    else profileError.value = "Could not load your profile.";
  } finally {
    profileLoading.value = false;
  }
}

async function saveProfile() {
  if (busy.value || !profileLoaded.value) return;
  busy.value = true;
  profileError.value = "";
  profileSaved.value = false;
  try {
    const profile = await updateUserProfile(fullName.value, matchParticipantName.value);
    fullName.value = profile.fullName ?? "";
    matchParticipantName.value = profile.matchParticipantName;
    profileSaved.value = true;
  } catch (cause) {
    if (axios.isAxiosError(cause) && cause.response?.status === 401) emit("session-expired");
    else profileError.value = "Could not save your profile.";
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  dialog.value?.showModal();
  void loadProfile();
  try {
    const account = await getCurrentAccount();
    passkeyEnabled.value = Boolean(account.passkeyEnabled);
    totpEnabled.value = Boolean(account.totpEnabled);
    trustedDevice.value = Boolean(account.trustedDevice);
  } catch (cause) {
    if (axios.isAxiosError(cause) && cause.response?.status === 401) emit("session-expired");
  }
});

function onTotpEnabled() {
  totpSetup.value = undefined;
  totpEnabled.value = true;
  trustedDevice.value = false;
}
function close() {
  if (!busy.value) dialog.value?.close();
}

function describeError(cause: unknown) {
  if (axios.isAxiosError(cause)) {
    if (cause.response?.data?.code === "INVALID_PASSWORD_CHANGE") return "Choose a unique password or passphrase with at least 15 characters.";
    if (cause.response?.data?.code === "SESSION_REQUIRED") emit("session-expired");
    if (cause.response?.data?.code === "FRESH_MFA_REQUIRED") return "Revoke trusted browsers and sign in with MFA again.";
    if (cause.response?.data?.code === "INVALID_CREDENTIALS") return "The current password is incorrect.";
    if (cause.response?.status === 429) return "Too many attempts. Wait a minute and try again.";
  }
  return "Could not save your settings. Try again.";
}

async function submitPassword() {
  if (busy.value) return;
  passwordError.value = "";
  if (newPassword.value !== confirmation.value) {
    passwordError.value = "The new passwords do not match.";
    return;
  }
  if ([...newPassword.value.trim()].length < 15 || newPassword.value === currentPassword.value) {
    passwordError.value = "Choose a different password with at least 15 characters.";
    return;
  }
  busy.value = true;
  try {
    await changePassword(currentPassword.value, newPassword.value);
    emit("password-changed");
  } catch (cause) {
    passwordError.value = describeError(cause);
  } finally {
    currentPassword.value = "";
    busy.value = false;
  }
}

async function prepareSecondFactor(event: SubmitEvent) {
  if (busy.value) return;
  mfaError.value = "";
  const useTotp = (event.submitter as HTMLButtonElement | null)?.value === "totp";
  if (!useTotp && !browserSupportsWebAuthn()) {
    mfaError.value = "Passkeys require HTTPS or localhost and a compatible browser.";
    return;
  }
  busy.value = true;
  try {
    if (useTotp) {
      totpSetup.value = await beginTotp(mfaPassword.value);
    } else {
      challenge.value = await beginPasskeySetup(mfaPassword.value);
    }
  } catch (cause) {
    if (!useTotp && axios.isAxiosError(cause) && cause.response?.status === 409) {
      passkeyEnabled.value = true;
    } else {
      mfaError.value = describeError(cause);
    }
  } finally {
    mfaPassword.value = "";
    busy.value = false;
  }
}

async function registerPasskey() {
  const pending = challenge.value;
  if (!pending || busy.value) return;
  busy.value = true;
  mfaError.value = "";
  try {
    const response = await startRegistration({ optionsJSON: pending.options });
    await verifyPasskey(pending.token, response);
    challenge.value = undefined;
    passkeyEnabled.value = true;
    emit("passkey-enabled");
  } catch (cause) {
    if (axios.isAxiosError(cause)) {
      challenge.value = undefined;
      mfaError.value = "The passkey could not be verified. Start setup again.";
    } else {
      mfaError.value = "The passkey prompt could not be completed. Try again.";
    }
  } finally {
    busy.value = false;
  }
}

async function createRecoveryCodes() {
  if (busy.value) return;
  busy.value = true;
  recoveryError.value = "";
  codesCopied.value = false;
  try {
    recoveryCodes.value = await generateRecoveryCodes(recoveryPassword.value);
  } catch (cause) {
    recoveryError.value = describeError(cause);
  } finally {
    recoveryPassword.value = "";
    busy.value = false;
  }
}

async function copyRecoveryCodes() {
  try {
    await navigator.clipboard.writeText(recoveryCodes.value.join("\n"));
    codesCopied.value = true;
  } catch {
    recoveryList.value?.focus();
    recoveryList.value?.select();
  }
}
</script>

<style scoped>
dialog {
  width: min(100% - 2rem, 34rem);
  max-height: calc(100dvh - 2rem);
  padding: 1.25rem;
  border: 1px solid var(--border);
  border-radius: .8rem;
  background: var(--card);
  color: var(--text);
}
dialog::backdrop { background: rgb(0 0 0 / 45%); }
header { display: flex; justify-content: space-between; align-items: center; gap: .75rem; }
h2 { margin: 0; font-size: 1.2rem; }
h3 { margin: 0 0 .75rem; font-size: 1rem; }
section { margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--border); }
form { display: grid; gap: .45rem; }
label { font-weight: 600; }
input:not([type="hidden"]):not([type="checkbox"]) {
  min-height: 2.5rem;
  padding: .45rem .65rem;
  margin-bottom: .35rem;
  border: 1px solid var(--border);
  border-radius: .45rem;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}
button, :deep(button) {
  justify-self: start;
  min-height: 2.3rem;
  padding: .4rem .7rem;
  border: 1px solid var(--border);
  border-radius: .45rem;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  cursor: pointer;
}
button.primary, :deep(button.primary) { color: white; background: #0b4da2; border-color: #0b4da2; }
p, small { color: var(--muted); }
p { margin: .35rem 0 .65rem; }
.profile-sharing {
  display: flex;
  align-items: flex-start;
  gap: .5rem;
  margin: .35rem 0;
  font-weight: 400;
}
.passkey-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
.error { color: var(--danger); }
.recovery-codes { display: grid; gap: .45rem; margin-top: .75rem; }
.recovery-codes textarea {
  width: 100%;
  resize: vertical;
  padding: .5rem;
  background: var(--bg);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: .45rem;
  font: .9rem monospace;
}
</style>
