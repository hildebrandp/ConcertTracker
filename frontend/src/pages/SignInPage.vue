<template>
  <main class="sign-in">
    <section class="sign-in-card" aria-labelledby="sign-in-heading">
      <div class="brand">
        <img src="/concert-tracker-icon.svg" alt="" width="32" height="32" />
        <span>Concert-Tracker</span>
      </div>
      <h1 id="sign-in-heading" ref="headingElement" tabindex="-1">{{ t(heading) }}</h1>

      <p v-if="notice || message" role="status">{{ t(notice || message) }}</p>
      <p v-if="error" class="sign-in-error" role="alert">{{ t(error) }}</p>

      <form v-if="step === 'login'" @submit.prevent="submitLogin">
        <label for="login-name">{{ t('Username') }}</label>
        <input id="login-name" v-model="loginName" autocomplete="username" autocapitalize="none" spellcheck="false"
          maxlength="64" required :disabled="busy" />
        <label for="login-password">{{ t('Password') }}</label>
        <input id="login-password" v-model="password" type="password" autocomplete="current-password"
          required :disabled="busy" />
        <label class="device-option">
          <input v-model="rememberMe" type="checkbox" :disabled="busy" /> {{ t('Stay signed in for 7 days') }}
        </label>
        <button class="primary" type="submit" :disabled="busy">{{ busy ? t('Signing in…') : t('Sign in') }}</button>
      </form>

      <form v-else-if="step === 'password'" @submit.prevent="submitPasswordChange">
        <p>{{ t('Set a new password for {name} before continuing.', { name: loginName }) }}</p>
        <input type="hidden" name="username" autocomplete="username" :value="loginName" />
        <label for="initial-password">{{ t('Current password') }}</label>
        <input id="initial-password" v-model="password" type="password" autocomplete="current-password"
          required :disabled="busy" />
        <label for="new-password">{{ t('New password') }}</label>
        <input id="new-password" v-model="newPassword" type="password" autocomplete="new-password"
          minlength="15" aria-describedby="password-length" required :disabled="busy" />
        <small id="password-length">{{ t('Use at least 15 characters.') }}</small>
        <label for="confirm-password">{{ t('Confirm new password') }}</label>
        <input id="confirm-password" v-model="confirmation" type="password" autocomplete="new-password"
          required :disabled="busy" />
        <button class="primary" type="submit" :disabled="busy">{{ busy ? t('Saving…') : t('Change password') }}</button>
      </form>

      <form v-else-if="step === 'totp'" @submit.prevent="submitTotp">
        <label for="signin-totp">{{ t('Authenticator code') }}</label>
        <input id="signin-totp" v-model="totpCode" inputmode="numeric" autocomplete="one-time-code"
          pattern="[0-9]{6}" maxlength="6" required :disabled="busy" />
        <label class="device-option">
          <input v-model="trustDevice" type="checkbox" :disabled="busy" /> {{ t('Trust this browser for 30 days') }}
        </label>
        <button class="primary" type="submit" :disabled="busy">{{ t('Verify code') }}</button>
        <button v-if="challenge?.purpose === 'authenticate'" class="secondary" type="button" :disabled="busy" @click="step = 'passkey'; error = ''">{{ t('Use passkey') }}</button>
        <button class="secondary" type="button" :disabled="busy" @click="openRecovery">{{ t('Use a recovery code') }}</button>
      </form>

      <form v-else-if="step === 'recovery'" @submit.prevent="submitRecoveryCode">
        <p>{{ t('Enter one of your saved recovery codes. You will need to register a replacement passkey before signing in.') }}</p>
        <label for="recovery-code">{{ t('Recovery code') }}</label>
        <input id="recovery-code" v-model="recoveryCode" type="password" autocomplete="off" spellcheck="false"
          maxlength="70" required :disabled="busy" />
        <button class="primary" type="submit" :disabled="busy">{{ busy ? t('Checking…') : t('Continue') }}</button>
      </form>

      <div v-else class="passkey-controls">
        <p v-if="replacingPasskey">{{ t('Create a replacement passkey. This replaces your previous second factors and invalidates your recovery codes.') }}</p>
        <p v-else>{{ challenge?.purpose === "register"
          ? t('Create a passkey for this account using your device or a security key.')
          : t('Use the passkey registered for this account.') }}</p>
        <button class="primary" type="button" :disabled="busy" @click="submitPasskey">
          {{ busy ? t('Waiting for passkey…') : challenge?.purpose === "register" ? t('Create passkey') : t('Use passkey') }}
        </button>
        <button v-if="challenge?.purpose === 'authenticate' && challenge.totpAvailable" class="secondary" type="button"
          :disabled="busy" @click="step = 'totp'; error = ''">{{ t('Use an authenticator code') }}</button>
        <button v-if="challenge?.purpose === 'authenticate'" class="secondary" type="button" :disabled="busy" @click="openRecovery">
          {{ t('Use a recovery code') }}
        </button>
      </div>
      <button v-if="step !== 'login'" class="secondary back-button" type="button" :disabled="busy" @click="resetToLogin">
        {{ t('Back to sign in') }}
      </button>
    </section>
  </main>
</template>

<script setup lang="ts">
import { t } from "../i18n";
import axios from "axios";
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { computed, ref, shallowRef, watch } from "vue";
import { changeInitialPassword, recoverPasskey, signIn, verifyPasskey, verifyTotp, type Account, type MfaChallenge } from "../api/authApi";

defineProps<{ message?: string }>();
const emit = defineEmits<{ authenticated: [account: Account] }>();
const loginName = ref("");
const password = ref("");
const rememberMe = ref(false);
const newPassword = ref("");
const confirmation = ref("");
const busy = ref(false);
const error = ref("");
const notice = ref("");
const recoveryCode = ref("");
const totpCode = ref("");
const trustDevice = ref(false);
const replacingPasskey = ref(false);
const step = ref<"login" | "password" | "passkey" | "recovery" | "totp">("login");
const challenge = shallowRef<MfaChallenge>();
const headingElement = ref<HTMLHeadingElement>();
const heading = computed(() => {
  if (step.value === "password") return "Change your password";
  if (step.value === "totp") return "Verify your authenticator code";
  if (step.value === "recovery") return "Recover your sign-in";
  if (replacingPasskey.value) return "Set up a replacement passkey";
  if (step.value === "passkey") return challenge.value?.purpose === "register" ? "Set up a passkey" : "Verify your passkey";
  return "Sign in";
});
watch(step, () => headingElement.value?.focus(), { flush: "post" });

function resetToLogin() {
  step.value = "login";
  challenge.value = undefined;
  password.value = "";
  newPassword.value = "";
  confirmation.value = "";
  recoveryCode.value = "";
  totpCode.value = "";
  trustDevice.value = false;
  replacingPasskey.value = false;
  error.value = "";
  notice.value = "";
}

function requestError(cause: unknown, invalid: string) {
  if (axios.isAxiosError(cause)) {
    if (cause.response?.data?.code === "INVALID_PASSWORD_CHANGE") return "Choose a unique password or passphrase with at least 15 characters.";
    if (cause.response?.status === 401) return invalid;
    if (cause.response?.status === 429) return "Too many attempts. Wait a minute and try again.";
    if (cause.response?.status === 403) return "This address is not configured for sign-in.";
  }
  return "The sign-in service is unavailable. Try again.";
}

async function submitLogin() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    const result = await signIn(loginName.value, password.value, rememberMe.value);
    if (result.kind === "authenticated") {
      emit("authenticated", result.account);
    } else if (result.kind === "password-change") {
      step.value = "password";
    } else {
      challenge.value = result.challenge;
      step.value = result.challenge.purpose === "totp" ? "totp" : "passkey";
    }
  } catch (cause) {
    error.value = requestError(cause, "Invalid username or password.");
  } finally {
    password.value = "";
    busy.value = false;
  }
}

async function submitPasswordChange() {
  if (busy.value) return;
  error.value = "";
  if (newPassword.value !== confirmation.value) {
    error.value = "The new passwords do not match.";
    return;
  }
  if ([...newPassword.value.trim()].length < 15 || newPassword.value === password.value) {
    error.value = "Choose a different password with at least 15 characters.";
    return;
  }
  busy.value = true;
  try {
    await changeInitialPassword(loginName.value, password.value, newPassword.value);
    resetToLogin();
    notice.value = "Password changed. Sign in with your new password to continue.";
  } catch (cause) {
    error.value = requestError(cause, "The current password is incorrect, or it has already been changed.");
  } finally {
    busy.value = false;
  }
}

function openRecovery() {
  error.value = "";
  step.value = "recovery";
}

async function submitRecoveryCode() {
  const pending = challenge.value;
  if (busy.value || !pending || pending.purpose === "register") return;
  error.value = "";
  if (!browserSupportsWebAuthn()) {
    error.value = "Use HTTPS or localhost and a compatible browser to register your replacement passkey.";
    return;
  }

  busy.value = true;
  try {
    challenge.value = await recoverPasskey(pending.token, recoveryCode.value);
    replacingPasskey.value = true;
    step.value = "passkey";
  } catch (cause) {
    if (axios.isAxiosError(cause) && cause.response?.status === 400) {
      error.value = "Enter the complete recovery code.";
    } else {
      error.value = requestError(cause, "That code is unavailable or the request expired. Check the code or sign in again.");
    }
  } finally {
    recoveryCode.value = "";
    busy.value = false;
  }
}

async function submitTotp() {
  const pending = challenge.value;
  if (busy.value || !pending || pending.purpose === "register") return;
  busy.value = true;
  error.value = "";
  try {
    emit("authenticated", await verifyTotp(pending.token, totpCode.value, trustDevice.value, rememberMe.value));
  } catch (cause) {
    error.value = requestError(cause, "That code is invalid, already used or expired. Wait for a new code or sign in again.");
  } finally {
    totpCode.value = "";
    busy.value = false;
  }
}

async function submitPasskey() {
  const pending = challenge.value;
  if (busy.value || !pending || pending.purpose === "totp") return;
  error.value = "";
  if (!browserSupportsWebAuthn()) {
    error.value = "Passkeys require HTTPS or localhost and a compatible browser.";
    return;
  }

  busy.value = true;
  try {
    const response = pending.purpose === "register"
      ? await startRegistration({ optionsJSON: pending.options })
      : await startAuthentication({ optionsJSON: pending.options });
    emit("authenticated", await verifyPasskey(pending.token, response, rememberMe.value));
  } catch (cause) {
    if (axios.isAxiosError(cause)) {
      resetToLogin();
      error.value = cause.response?.status === 401
        ? "The passkey request expired or could not be verified. Sign in again."
        : requestError(cause, "The passkey could not be verified.");
    } else {
      error.value = "The passkey prompt could not be completed. Try again or return to sign in.";
    }
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.sign-in {
  display: grid;
  min-height: 100dvh;
  place-items: center;
  padding: 1.5rem;
}

.sign-in-card {
  width: min(100%, 26rem);
  padding: clamp(1.25rem, 5vw, 2rem);
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 0.875rem;
}

.brand {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  font-weight: 650;
}

h1 {
  margin: 1.25rem 0 1rem;
  font-size: 1.65rem;
}

p {
  margin: 0 0 1rem;
  color: var(--muted);
}

form, .passkey-controls {
  display: grid;
  gap: 0.55rem;
}

form p, .passkey-controls p {
  margin-bottom: 0.25rem;
}

label {
  font-weight: 600;
}

.device-option { display: flex; align-items: center; gap: .5rem; }

input:not([type="hidden"]):not([type="checkbox"]) {
  width: 100%;
  min-height: 2.75rem;
  padding: 0.55rem 0.7rem;
  margin-bottom: 0.35rem;
  background: var(--bg);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 0.45rem;
  font: inherit;
}

small {
  margin-top: -0.5rem;
  margin-bottom: 0.3rem;
  color: var(--muted);
}

button {
  min-height: 2.75rem;
  margin-top: 0.4rem;
  padding: 0.5rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 0.45rem;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}

button.primary {
  color: #fff;
  background: #0b4da2;
  border-color: #0b4da2;
}

button:disabled {
  opacity: 0.65;
  cursor: default;
}

.back-button {
  margin-top: 0.8rem;
}

.sign-in-error {
  color: var(--danger);
}
</style>
