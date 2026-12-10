import { http } from "./http";

export interface SystemInfo {
  backendVersion: string;
  databaseSizeBytes?: number | null;
}

type PublishedRelease =
  | { status: "published"; version: string }
  | { status: "unversioned" | "unavailable" };

export type SystemUpdates = Record<"frontend" | "backend", PublishedRelease>;

export async function getSystemInfo(): Promise<SystemInfo> {
  const { data } = await http.get<SystemInfo>("/settings/system");
  return data;
}

export async function getSystemUpdates(): Promise<SystemUpdates> {
  const { data } = await http.get<SystemUpdates>("/settings/updates");
  return data;
}
