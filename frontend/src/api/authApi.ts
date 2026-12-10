import axios from "axios";
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
  AuthenticationResponseJSON,
} from "@simplewebauthn/browser";
import { http } from "./http";

export type Account = { id: number; loginName: string; role: "user" | "admin"; passkeyEnabled?: boolean; totpEnabled?: boolean; trustedDevice?: boolean };

export type MfaChallenge =
  | { token: string; purpose: "register"; options: PublicKeyCredentialCreationOptionsJSON }
  | { token: string; purpose: "authenticate"; options: PublicKeyCredentialRequestOptionsJSON; totpAvailable?: boolean }
  | { token: string; purpose: "totp"; totpAvailable: true };

type LoginResult =
  | { kind: "authenticated"; account: Account }
  | { kind: "password-change" }
  | { kind: "mfa"; challenge: MfaChallenge };

export async function getCurrentAccount(): Promise<Account> {
  const { data } = await http.get<Account>("/auth/me");
  return data;
}

export async function signIn(loginName: string, password: string, rememberMe = false): Promise<LoginResult> {
  try {
    const { data } = await http.post<Account>("/auth/login", { loginName, password, rememberMe });
    return { kind: "authenticated", account: data };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 403) {
      const data = error.response.data;
      if (data?.code === "PASSWORD_CHANGE_REQUIRED") {
        return { kind: "password-change" };
      }
      if (data?.code === "MFA_REQUIRED" && typeof data.token === "string"
          && (data.purpose === "totp" || (data.options && (data.purpose === "register" || data.purpose === "authenticate")))) {
        return { kind: "mfa", challenge: data };
      }
    }
    throw error;
  }
}

export async function changeInitialPassword(loginName: string, currentPassword: string, newPassword: string) {
  await http.post("/auth/initial-password", { loginName, currentPassword, newPassword });
}

export async function verifyPasskey(
  token: string,
  response: RegistrationResponseJSON | AuthenticationResponseJSON,
  rememberMe = false,
): Promise<Account> {
  const { data } = await http.post<Account>("/auth/mfa/verify", { token, response, rememberMe });
  return data;
}

export async function signOut() {
  await http.post("/auth/logout");
}

export async function changePassword(currentPassword: string, newPassword: string) {
  await http.post("/auth/account/password", { currentPassword, newPassword });
}

export async function beginPasskeySetup(password: string): Promise<Extract<MfaChallenge, { purpose: "register" }>> {
  const { data } = await http.post<Extract<MfaChallenge, { purpose: "register" }>>("/auth/account/passkey", { password });
  return data;
}

export async function generateRecoveryCodes(password: string): Promise<string[]> {
  const { data } = await http.post<{ codes: string[] }>("/auth/account/recovery-codes", { password });
  return data.codes;
}

export async function recoverPasskey(
  token: string,
  code: string,
): Promise<Extract<MfaChallenge, { purpose: "register" }>> {
  const { data } = await http.post<Extract<MfaChallenge, { purpose: "register" }>>("/auth/mfa/recover", { token, code });
  return data;
}

export type SensitiveAction = "clear_concerts" | "replace_backup";
type ConfirmationResult = { kind: "confirmed" }
  | { kind: "mfa"; challenge: Exclude<MfaChallenge, { purpose: "register" }> };

export async function confirmSensitiveAction(password: string, action: SensitiveAction): Promise<ConfirmationResult> {
  try {
    await http.post("/auth/reauthenticate", { password, action });
    return { kind: "confirmed" };
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const data = error.response?.data;
      if (error.response?.status === 403 && data?.code === "MFA_REQUIRED"
          && typeof data.token === "string" && (data.purpose === "totp" || (data.purpose === "authenticate" && data.options))) {
        return { kind: "mfa", challenge: data };
      }
    }
    throw error;
  }
}

export async function beginTotp(password: string): Promise<{ secret: string; qr: string }> {
  return (await http.post("/auth/account/totp", { password })).data;
}

export async function finishTotp(code: string) {
  await http.post("/auth/account/totp/confirm", { code });
}

export async function verifyTotp(token: string, code: string, trustDevice = false, rememberMe = false): Promise<Account> {
  return (await http.post<Account>("/auth/mfa/totp", { token, code, trustDevice, rememberMe })).data;
}

export async function revokeTrustedDevices(): Promise<{ requiresLogin: boolean }> {
  return (await http.post("/auth/account/trusted-devices/revoke")).data;
}
