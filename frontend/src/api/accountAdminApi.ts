import { http } from "./http";
import type { Account } from "./authApi";

export type ManagedAccount = Account & { status: "pending" | "active" | "disabled" };
export type AccountLink = { url: string; purpose: "activate" | "reset"; expiresInMinutes: number };

export async function listAccounts() {
  const { data } = await http.get<ManagedAccount[]>("/auth/admin/accounts");
  return data;
}

export async function createAccount(loginName: string, role: Account["role"]) {
  const { data } = await http.post<{ account: ManagedAccount; link: AccountLink }>("/auth/admin/accounts", { loginName, role });
  return data;
}

export async function updateAccount(id: number, change: { role: Account["role"] } | { enabled: boolean }) {
  await http.patch(`/auth/admin/accounts/${id}`, change);
}

export async function createAccountLink(id: number) {
  const { data } = await http.post<AccountLink>(`/auth/admin/accounts/${id}/link`);
  return data;
}

export async function redeemAccountLink(token: string, password: string) {
  await http.post("/auth/account/redeem-link", { token, password });
}
