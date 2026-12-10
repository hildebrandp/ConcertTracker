export function normalizeSearchName(name: string) {
  return name.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ß/g, "ss");
}
