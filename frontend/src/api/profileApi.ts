import { http } from "./http";

export interface UserProfile {
  fullName: string | null;
  matchParticipantName: boolean;
}

export async function getUserProfile(): Promise<UserProfile> {
  const { data } = await http.get<UserProfile>("/profile");
  return data;
}

export async function updateUserProfile(fullName: string, matchParticipantName: boolean): Promise<UserProfile> {
  const { data } = await http.patch<UserProfile>("/profile", { fullName, matchParticipantName });
  return data;
}

export interface SharedConcert {
  name: string;
  date: string;
  venueName: string | null;
  city: string | null;
  bands?: string[];
  lineup?: Array<{ name: string; mainAct: boolean }>;
}

export interface SharedConcertProfile {
  profileName: string;
  concerts: SharedConcert[];
}

export async function getConcertShare() {
  const { data } = await http.get<{ token: string | null }>("/profile/concert-share");
  return data.token;
}

export async function enableConcertShare() {
  const { data } = await http.put<{ token: string | null }>("/profile/concert-share");
  return data.token;
}

export async function disableConcertShare() {
  await http.delete("/profile/concert-share");
}

export async function getSharedConcerts(token: string, signal: AbortSignal) {
  const { data } = await http.post<SharedConcertProfile>("/shared-concerts", { token }, { signal });
  return data;
}
