import { http } from "./http";

interface LinkedArtist {
  name: string;
  url?: string;
}

export interface LiveSetlist {
  id: string;
  eventDate: string;
  sourceUrl: string;
  artist: LinkedArtist;
  venue: { name: string; url?: string; city?: string };
  info?: string;
  sets: Array<{
    name?: string;
    encore?: number;
    songs: Array<{
      name: string;
      info?: string;
      tape?: boolean;
      cover?: LinkedArtist;
      guest?: LinkedArtist;
    }>;
  }>;
}

export async function searchSetlists(eventBandId: number, signal: AbortSignal) {
  const { data } = await http.get<{ results: LiveSetlist[] }>(
    `/eventBands/${eventBandId}/setlist-search`,
    { signal },
  );
  return data.results;
}
