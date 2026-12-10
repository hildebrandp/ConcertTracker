import { computed, readonly, ref, watch } from "vue";
import de from "./locales/de";

export type Language = "en" | "de";

const storageKey = "concert-tracker:language";
const currentLanguage = ref<Language>(localStorage.getItem(storageKey) === "de" ? "de" : "en");

export const language = readonly(currentLanguage);
const locale = computed(() => currentLanguage.value === "de" ? "de-DE" : "en-GB");

watch(currentLanguage, (value) => {
  document.documentElement.lang = value;
  localStorage.setItem(storageKey, value);
}, { immediate: true, flush: "sync" });

export function setLanguage(value: Language) {
  currentLanguage.value = value;
}

export function t(message: string | null | undefined, values?: Record<string, string | number>) {
  if (!message) return "";
  const translated = currentLanguage.value === "de" && Object.prototype.hasOwnProperty.call(de, message)
    ? de[message] ?? message
    : message;
  if (!values) return translated;
  return translated.replace(/\{(\w+)\}/g, (placeholder, key: string) => String(values[key] ?? placeholder));
}

const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  dateStyle: "medium", timeZone: "UTC",
}));
const longDateFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  dateStyle: "full", timeZone: "UTC",
}));
const currencyFormat = computed(() => new Intl.NumberFormat(locale.value, {
  style: "currency", currency: "EUR",
}));
const relativeDayFormat = computed(() => new Intl.RelativeTimeFormat(locale.value));

export function formatDate(value: string | null | undefined, long = false) {
  if (!value) return "-";
  const date = new Date(value.slice(0, 10));
  if (Number.isNaN(date.getTime())) return value;
  return (long ? longDateFormat : dateFormat).value.format(date);
}

export function formatCurrency(value: number | null | undefined) {
  return value == null ? "-" : currencyFormat.value.format(value);
}

export function formatRelativeDays(days: number) {
  return relativeDayFormat.value.format(days, "day");
}
