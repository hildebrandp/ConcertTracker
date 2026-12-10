<template>
  <AccountLinkPage v-if="accountLinkToken" :token="accountLinkToken" @complete="onAccountLinkComplete" @cancel="closeAccountLink" />
  <main v-else-if="checkingSession || sessionError" class="session-status">
    <p v-if="checkingSession" role="status">{{ t('Checking your session…') }}</p>
    <template v-else>
      <p role="alert">{{ t(sessionError) }}</p>
      <button class="secondary" type="button" @click="checkSession">{{ t('Try again') }}</button>
    </template>
  </main>
  <SignInPage v-else-if="!account" :message="signInNotice" @authenticated="onAuthenticated" />
  <SharedConcertProfile v-else-if="sharedConcertToken" :key="`${account.id}:${sharedConcertToken}`"
    :token="sharedConcertToken" @back="closeSharedProfile" />
  <template v-else>
    <ConcertsDashboard :key="account.id" :can-manage-venues="account.role === 'admin'">
      <template #account-actions="{ openGeneralSettings }">
        <AccountMenu :account-name="account.loginName" :admin="account.role === 'admin'" :dark-mode="darkMode"
          :signing-out="signingOut" :logout-error="logoutError"
          @toggle-dark-mode="darkMode = !darkMode" @general-settings="openGeneralSettings"
          @account-administration="accountAdminOpen = true" @user-settings="userSettingsOpen = true" @sign-out="logout" />
      </template>
    </ConcertsDashboard>
    <AccountAdministration v-if="accountAdminOpen && account.role === 'admin'" :current-account="account"
      @close="accountAdminOpen = false" @session-expired="clearAccount" />
    <UserSettings v-if="userSettingsOpen" :account="account" @close="userSettingsOpen = false"
      @password-changed="onPasswordChanged" @session-expired="clearAccount"
      @passkey-enabled="onPasskeyEnabled" />
  </template>
</template>

<script setup lang="ts">
import { t } from "./i18n";
import axios from "axios";
import { onMounted, onUnmounted, ref, watch } from "vue";
import { getCurrentAccount, signOut, type Account } from "./api/authApi";
import { clearCsrfToken, http } from "./api/http";
import AccountAdministration from "./components/AccountAdministration.vue";
import AccountLinkPage from "./pages/AccountLinkPage.vue";
import AccountMenu from "./components/AccountMenu.vue";
import UserSettings from "./components/UserSettings.vue";
import ConcertsDashboard from "./pages/ConcertsDashboard.vue";
import SignInPage from "./pages/SignInPage.vue";
import SharedConcertProfile from "./pages/SharedConcertProfile.vue";

const account = ref<Account>();
const checkingSession = ref(true);
const sessionError = ref("");
const signingOut = ref(false);
const logoutError = ref("");
const userSettingsOpen = ref(false);
const accountAdminOpen = ref(false);
const savedTheme = localStorage.getItem("concert-tracker:dark-mode");
const darkMode = ref(savedTheme === null ? window.matchMedia("(prefers-color-scheme: dark)").matches : savedTheme === "true");
watch(darkMode, (enabled) => {
  localStorage.setItem("concert-tracker:dark-mode", String(enabled));
  document.body.classList.toggle("dark", enabled);
}, { immediate: true });

const accountLinkToken = ref("");
const sharedConcertToken = ref("");
const signInNotice = ref("");

function clearAccount() {
  clearCsrfToken();
  userSettingsOpen.value = false;
  accountAdminOpen.value = false;
  account.value = undefined;
}

function readNavigationLink() {
  const link = new URLSearchParams(location.hash.slice(1));
  sharedConcertToken.value = link.get("concert-profile") ?? "";
  const hashToken = link.get("account-token");
  if (!hashToken) return;
  history.replaceState(null, "", location.pathname + location.search);
  clearAccount();
  accountLinkToken.value = hashToken;
  checkingSession.value = false;
}

function closeSharedProfile() {
  history.replaceState(null, "", location.pathname + location.search);
  sharedConcertToken.value = "";
}

function closeAccountLink() {
  accountLinkToken.value = "";
  checkingSession.value = false;
}

function onAccountLinkComplete() {
  closeAccountLink();
  signInNotice.value = "Password set. Sign in with your new password.";
}

function onAuthenticated(current: Account) {
  account.value = current;
  signInNotice.value = "";
}

function onPasswordChanged() {
  clearAccount();
  signInNotice.value = "Password changed. Sign in with your new password.";
}

function onPasskeyEnabled() {
  if (account.value) account.value.passkeyEnabled = true;
}

async function checkSession() {
  checkingSession.value = true;
  sessionError.value = "";
  try {
    account.value = await getCurrentAccount();
  } catch (cause) {
    clearAccount();
    if (!axios.isAxiosError(cause) || cause.response?.status !== 401) {
      sessionError.value = "The sign-in service is unavailable. Try again.";
    }
  } finally {
    checkingSession.value = false;
  }
}

async function logout() {
  if (signingOut.value) return;
  signingOut.value = true;
  logoutError.value = "";
  try {
    await signOut();
    clearAccount();
  } catch {
    logoutError.value = "Could not sign out. Try again.";
  } finally {
    signingOut.value = false;
  }
}

let checkingOnFocus = false;

async function recheckOnFocus() {
  const current = account.value;
  if (!current || signingOut.value || checkingOnFocus) return;
  checkingOnFocus = true;
  try {
    const confirmed = await getCurrentAccount();
    if (account.value === current && !signingOut.value) account.value = confirmed;
  } catch (cause) {
    if (account.value === current && axios.isAxiosError(cause) && cause.response?.status === 401) {
      clearAccount();
    }
  } finally {
    checkingOnFocus = false;
  }
}

const interceptor = http.interceptors.response.use(undefined, (cause) => {
  if (axios.isAxiosError(cause) && cause.response?.status === 401
      && !cause.config?.url?.startsWith("/auth/")) {
    clearAccount();
  }
  return Promise.reject(cause);
});

onMounted(() => {
  readNavigationLink();
  if (!accountLinkToken.value) void checkSession();
  window.addEventListener("hashchange", readNavigationLink);
  window.addEventListener("focus", recheckOnFocus);
});

onUnmounted(() => {
  window.removeEventListener("hashchange", readNavigationLink);
  window.removeEventListener("focus", recheckOnFocus);
  http.interceptors.response.eject(interceptor);
});
</script>

<style scoped>
.session-status {
  min-height: 100dvh;
  display: grid;
  place-content: center;
  justify-items: center;
  padding: 1.5rem;
}
</style>
