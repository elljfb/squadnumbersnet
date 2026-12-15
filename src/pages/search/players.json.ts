import type { APIRoute } from 'astro';
import { playersWithPages, playerHistory, url } from '../../lib/data';

/**
 * Player search index for /players/, built at build time. Rows are compact arrays to keep the
 * file small: [name, url, club short name, number or null, league name].
 * Roughly 100 bytes a player, so ~1 MB for 10,000 players (much less once the host compresses it).
 */
export const GET: APIRoute = async () => {
  const players = await playersWithPages();
  const rows = await Promise.all(
    players.map(async (p) => {
      const history = await playerHistory(p.id);
      const now = history.find((a) => a.status === 'squad') ?? history[0];
      return [p.name, url.player(p), now?.team.shortName ?? '', now?.number ?? null, now?.competition.name ?? ''];
    }),
  );
  return new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json' } });
};
