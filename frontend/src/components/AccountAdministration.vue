<template>
  <dialog ref="dialog" aria-labelledby="accounts-title" @close="emit('close')" @cancel.prevent="close">
    <header>
      <h2 id="accounts-title">{{ t('User management') }}</h2>
      <button type="button" class="secondary" :disabled="busy" @click="close">{{ t('Close') }}</button>
    </header>

    <form class="create-account" @submit.prevent="addAccount">
      <label for="new-account-name">{{ t('Username') }}</label>
      <input id="new-account-name" v-model="loginName" autocomplete="off" autocapitalize="none" spellcheck="false"
        pattern="[A-Za-z0-9][A-Za-z0-9_.\-]{0,63}" maxlength="64" required :disabled="busy" />
      <label for="new-account-role">{{ t('Role') }}</label>
      <select id="new-account-role" v-model="role" :disabled="busy">
        <option value="user">{{ t('User') }}</option>
        <option value="admin">{{ t('Admin') }}</option>
      </select>
      <button type="submit" class="primary" :disabled="busy">{{ t('Add user') }}</button>
    </form>

    <section v-if="link" class="issued-link" :aria-label="t('Account link')">
      <label for="issued-account-link">{{ link.purpose === "activate" ? t('Setup link') : t('Password reset link') }} {{ t('for') }} {{ linkName }}</label>
      <input id="issued-account-link" ref="linkInput" :value="link.url" readonly @focus="linkInput?.select()" />
      <p>{{ t('Share this one-time link privately. It expires in {minutes} minutes.', { minutes: link.expiresInMinutes }) }}</p>
      <button type="button" class="secondary" @click="copyLink">{{ copied ? t('Copied') : t('Copy link') }}</button>
    </section>
    <p v-if="error" role="alert" class="admin-error">{{ t(error) }}</p>
    <p v-if="loading" role="status">{{ t('Loading accounts…') }}</p>
    <button v-else-if="loadFailed" type="button" class="secondary" @click="reload">{{ t('Try again') }}</button>

    <ul class="accounts">
      <li v-for="user in accounts" :key="user.id" class="account-row">
        <div class="account-identity">
          <strong>{{ user.loginName }}</strong>
          <span>{{ user.role === "admin" ? t('Admin') : t('User') }} · {{ t(labels[user.status]) }}{{ user.id === currentAccount.id ? t(' · You') : "" }}</span>
        </div>
        <div v-if="user.id !== currentAccount.id" class="account-actions">
          <button type="button" :disabled="busy" @click="setRole(user)">
            {{ user.role === "admin" ? t('Make user') : t('Make admin') }}
          </button>
          <button v-if="user.status !== 'disabled'" type="button" :disabled="busy" @click="issueLink(user)">
            {{ user.status === "pending" ? t('New setup link') : t('Reset password') }}
          </button>
          <button type="button" :disabled="busy" @click="setEnabled(user)">
            {{ user.status === "disabled" ? t('Reactivate') : t('Deactivate') }}
          </button>
        </div>
      </li>
    </ul>
  </dialog>
</template>

<script setup lang="ts">
import { t } from "../i18n";
import axios from "axios";
import { onMounted, ref } from "vue";
import { createAccount, createAccountLink, listAccounts, updateAccount, type AccountLink, type ManagedAccount } from "../api/accountAdminApi";
import type { Account } from "../api/authApi";

defineProps<{ currentAccount: Account }>();
const emit = defineEmits<{ close: []; "session-expired": [] }>();
const dialog = ref<HTMLDialogElement>();
const linkInput = ref<HTMLInputElement>();
const accounts = ref<ManagedAccount[]>([]);
const loginName = ref("");
const role = ref<Account["role"]>("user");
const link = ref<AccountLink>();
const linkName = ref("");
const copied = ref(false);
const busy = ref(false);
const loading = ref(false);
const loadFailed = ref(false);
const error = ref("");
const labels = { pending: "Awaiting setup", active: "Active", disabled: "Disabled" };

function close() {
  if (!busy.value) dialog.value?.close();
}

function describeError(cause: unknown) {
  if (axios.isAxiosError(cause)) {
    if (cause.response?.status === 401) emit("session-expired");
    switch (cause.response?.data?.code) {
      case "LOGIN_NAME_TAKEN": return "This username is already in use.";
      case "LAST_ACTIVE_ADMIN": return "At least one active admin is required.";
      case "ACCOUNT_DISABLED": return "Reactivate this account before creating a link.";
      case "ADMIN_REQUIRED": return "User management requires an admin account.";
      case "CLIENT_ORIGIN_REQUIRED": return "Configure the application URL before issuing account links.";
    }
  }
  return "Could not complete the request. Try again.";
}

async function reload() {
  loading.value = true;
  loadFailed.value = false;
  error.value = "";
  try {
    accounts.value = await listAccounts();
  } catch (cause) {
    loadFailed.value = true;
    error.value = describeError(cause);
  } finally {
    loading.value = false;
  }
}

async function perform(action: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await action();
  } catch (cause) {
    error.value = describeError(cause);
  } finally {
    busy.value = false;
  }
}

function showLink(result: AccountLink, name: string) {
  link.value = result;
  linkName.value = name;
  copied.value = false;
}

function addAccount() {
  return perform(async () => {
    const result = await createAccount(loginName.value, role.value);
    showLink(result.link, result.account.loginName);
    loginName.value = "";
    role.value = "user";
    await reload();
  });
}

function setRole(user: ManagedAccount) {
  const updatedRole = user.role === "admin" ? "user" : "admin";
  if (!window.confirm(t("Change the role for {name} to {role}?", { name: user.loginName, role: t(updatedRole === "admin" ? "Admin" : "User") }))) return;
  return perform(async () => {
    await updateAccount(user.id, { role: updatedRole });
    if (linkName.value === user.loginName) link.value = undefined;
    await reload();
  });
}

function setEnabled(user: ManagedAccount) {
  const enabled = user.status === "disabled";
  if (!enabled && !window.confirm(t("Deactivate {name} and sign them out?", { name: user.loginName }))) return;
  return perform(async () => {
    await updateAccount(user.id, { enabled });
    if (linkName.value === user.loginName) link.value = undefined;
    await reload();
  });
}

function issueLink(user: ManagedAccount) {
  if (user.status === "active" && !window.confirm(t("Create a reset link for {name}? Share it only after verifying their identity.", { name: user.loginName }))) return;
  return perform(async () => showLink(await createAccountLink(user.id), user.loginName));
}

async function copyLink() {
  if (!link.value) return;
  try {
    await navigator.clipboard.writeText(link.value.url);
    copied.value = true;
  } catch {
    linkInput.value?.focus();
    linkInput.value?.select();
  }
}

onMounted(() => {
  dialog.value?.showModal();
  void reload();
});
</script>

<style scoped>
dialog {
  width: min(100% - 2rem, 42rem);
  max-height: calc(100dvh - 2rem);
  padding: 1.25rem;
  border: 1px solid var(--border);
  border-radius: .8rem;
  background: var(--card);
  color: var(--text);
}
dialog::backdrop { background: rgb(0 0 0 / 45%); }
header { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
h2 { margin: 0; font-size: 1.2rem; }
.create-account { display: grid; gap: .45rem; margin-top: 1rem; }
label { font-weight: 600; }
input, select, button {
  min-height: 2.3rem;
  padding: .4rem .65rem;
  border: 1px solid var(--border);
  border-radius: .45rem;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}
button { justify-self: start; cursor: pointer; }
button.primary { color: white; background: #0b4da2; border-color: #0b4da2; }
.accounts { padding: 0; margin: 1rem 0 0; list-style: none; }
.account-row {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: .5rem;
  padding: .7rem 0;
  border-top: 1px solid var(--border);
}
.account-identity { display: grid; gap: .2rem; overflow-wrap: anywhere; }
.account-identity span, .issued-link p { font-size: .85rem; color: var(--muted); }
.account-actions { display: flex; gap: .35rem; flex-wrap: wrap; }
.account-actions button { min-height: 2rem; font-size: .85rem; }
.issued-link {
  display: grid;
  gap: .35rem;
  margin-top: 1rem;
  padding: .7rem;
  border: 1px solid var(--border);
  border-radius: .55rem;
}
.issued-link p { margin: 0; }
.admin-error { color: var(--danger); }
</style>
