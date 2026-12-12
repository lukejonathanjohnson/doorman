// Resident Advisor's site talks to a GraphQL endpoint that answers without a key.
// It is the only source here with city-wide listings, but RA's terms (§4.4) forbid
// automated access without written permission, so it ships disabled. Read the
// README before turning it on, and never redistribute what it returns.
import { get } from '../http.ts';
import type { Event } from '../types.ts';

const QUERY = `query GET_EVENT_LISTINGS($filters: FilterInputDtoInput, $pageSize: Int, $page: Int) {
  eventListings(filters: $filters, pageSize: $pageSize, page: $page) {
    data { id listingDate event {
      id title date startTime endTime contentUrl attending isTicketed cost
      venue { id name address location { latitude longitude } }
      artists { id name } genres { id name }
    } }
    totalResults
  }
}`;

const PAGE_SIZE = 50;

export async function listings(
  areaId: number,
  from: string,
  to: string,
  maxPages: number,
): Promise<{ events: Event[]; total: number }> {
  const events: Event[] = [];
  let total = 0;
  for (let page = 1; page <= maxPages; page++) {
    const body = JSON.stringify({
      operationName: 'GET_EVENT_LISTINGS',
      variables: {
        filters: {
          areas: { eq: areaId },
          listingDate: { gte: `${from}T00:00:00.000Z`, lte: `${to}T23:59:59.999Z` },
        },
        pageSize: PAGE_SIZE,
        page,
      },
      query: QUERY,
    });
    const text = await get('https://ra.co/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Referer: 'https://ra.co/events/uk/london' },
      body,
    });
    const res = JSON.parse(text);
    if (res.errors?.length) throw new Error(`RA GraphQL: ${res.errors[0].message}`);
    const list = res.data.eventListings;
    total = list.totalResults;
    for (const row of list.data) {
      const e = row.event;
      if (!e) continue;
      const cost = parseFloat(String(e.cost ?? '').replace(/[^0-9.]/g, ''));
      events.push({
        id: `ra:${e.id}`,
        sources: [{ source: 'ra', id: e.id, url: `https://ra.co${e.contentUrl}` }],
        title: e.title,
        start: e.startTime ?? e.date,
        end: e.endTime ?? null,
        date: String(row.listingDate ?? e.date).slice(0, 10),
        venue: {
          name: e.venue?.name ?? 'Unknown venue',
          address: e.venue?.address?.replace(/;\s*/g, ', ') ?? null,
          lat: e.venue?.location?.latitude ?? null,
          lng: e.venue?.location?.longitude ?? null,
        },
        venueOfInterest: null,
        artists: (e.artists ?? []).map((a: any) => a.name),
        tags: (e.genres ?? []).map((g: any) => String(g.name).toLowerCase()),
        priceFrom: Number.isFinite(cost) ? cost : null,
        status: null,
        description: null,
        attending: e.attending ?? null,
        announced: null,
        tasteMatches: [],
        firstSeen: '',
        isNew: false,
      });
    }
    if (page * PAGE_SIZE >= total) break;
  }
  return { events, total };
}
