<template>
  <div ref="root" class="account-menu" @keydown.esc.stop="close(true)" @focusout="closeIfFocusLeaves">
    <button ref="trigger" class="account-trigger" type="button" :aria-expanded="open" @click="open = !open">
      <span class="avatar" aria-hidden="true">{{ accountName.slice(0, 1).toUpperCase() }}</span>
      <span class="account-name">{{ accountName }}</span>
      <span class="chevron" aria-hidden="true">⌄</span>
    </button>
    <div v-if="open" class="account-panel">
      <button class="item" type="button" role="switch" :aria-checked="darkMode" @click="emit('toggle-dark-mode')">
        {{ t('Dark mode') }} <span class="switch" aria-hidden="true"></span>
      </button>
      <button class="item" type="button" @click="act('user-settings')">{{ t('User settings') }}</button>
      <button class="item" type="button" @click="act('general-settings')">{{ t('General settings') }}</button>
      <button v-if="admin" class="item" type="button" @click="act('account-administration')">{{ t('User management') }}</button>
      <button class="item sign-out" type="button" :disabled="signingOut" @click="emit('sign-out')">
        {{ signingOut ? t('Signing out…') : t('Sign out') }}
      </button>
      <p v-if="logoutError" class="error" role="alert">{{ t(logoutError) }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from "../i18n";
import { onMounted, onUnmounted, ref } from "vue";

defineProps<{ accountName: string; admin?: boolean; darkMode: boolean; signingOut: boolean; logoutError: string }>();
const emit = defineEmits<{
  "toggle-dark-mode": [];
  "user-settings": [];
  "general-settings": [];
  "account-administration": [];
  "sign-out": [];
}>();

const open = ref(false);
const root = ref<HTMLDivElement>();
const trigger = ref<HTMLButtonElement>();

function close(restoreFocus = false) {
  if (!open.value) return;
  open.value = false;
  if (restoreFocus) trigger.value?.focus();
}

function act(event: "user-settings" | "general-settings" | "account-administration") {
  close(true);
  if (event === "user-settings") emit("user-settings");
  else if (event === "general-settings") emit("general-settings");
  else emit("account-administration");
}

function closeIfFocusLeaves(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !root.value?.contains(event.relatedTarget)) close();
}

function onOutsidePointer(event: PointerEvent) {
  if (event.target instanceof Node && !root.value?.contains(event.target)) close();
}

onMounted(() => document.addEventListener("pointerdown", onOutsidePointer));
onUnmounted(() => document.removeEventListener("pointerdown", onOutsidePointer));
</script>

<style scoped>
.account-menu { position: relative; }
.account-trigger {
  display: flex;
  align-items: center;
  gap: .55rem;
  max-width: 100%;
  padding: .3rem .6rem .3rem .35rem;
  border: 1px solid var(--border);
  border-radius: 2rem;
  background: var(--card);
  color: var(--text);
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}
.account-name { max-width: 11rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.avatar {
  display: grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  flex: 0 0 1.85rem;
  border-radius: 50%;
  background: #0b4da2;
  color: white;
  font-size: .85rem;
}
.chevron { color: var(--muted); line-height: 1; }
.account-panel {
  position: absolute;
  inset: calc(100% + .4rem) 0 auto auto;
  z-index: 20;
  width: min(14rem, calc(100vw - 2rem));
  padding: .3rem;
  border: 1px solid var(--border);
  border-radius: .65rem;
  background: var(--card);
  box-shadow: 0 8px 26px rgb(0 0 0 / 14%);
}
.item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 2.5rem;
  padding: .45rem .65rem;
  border: 0;
  border-radius: .35rem;
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.item:hover, .item:focus-visible { background: var(--bg); }
.sign-out { color: var(--danger); }
.switch {
  position: relative;
  width: 1.85rem;
  height: 1rem;
  border-radius: 1rem;
  background: var(--muted);
}
.switch::after {
  content: "";
  position: absolute;
  top: .125rem;
  left: .125rem;
  width: .75rem;
  height: .75rem;
  border-radius: 50%;
  background: white;
}
[aria-checked="true"] .switch { background: #0b4da2; }
[aria-checked="true"] .switch::after { left: .975rem; }
.error { margin: .35rem .65rem; color: var(--danger); font-size: .85rem; }
@media (max-width: 720px) {
  .account-panel { inset-inline: 0 auto; }
}
</style>
