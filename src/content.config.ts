import { defineCollection, reference } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { existsSync } from 'node:fs';

/**
 * Data model
 *
 *   competitions   — a league (Premier League, …)
 *   seasons        — a calendar season (2026-27, …)
 *   leagueSeasons  — one competition in one season: which teams took part
 *   teams          — a club, independent of league or season
 *   players        — a person. `id` is a random 6-char code issued once by
 *                    scripts/import-raw.mjs and never changed; the URL is `${slug}-${id}`
 *   squads         — one team's squad list for one season in one competition.
 *                    Each entry is a squad-number assignment: (player, number, status).
 *
 * Everything is generated from data-raw/ by `npm run import`, apart from teams,
 * competitions, seasons and leagueSeasons, which are edited by hand.
 */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const position = z.enum(['GK', 'DF', 'MF', 'FW']);

const competitions = defineCollection({
  loader: file('src/data/competitions.json'),
  schema: z.object({
    id: z.string(),
    name: z.string(),
    shortName: z.string(),
    country: z.string(),
    tier: z.number().int(),
  }),
});

const seasons = defineCollection({
  loader: file('src/data/seasons.json'),
  schema: z.object({
    id: z.string().regex(/^\d{4}-\d{2}$/),
    label: z.string(),
    startYear: z.number().int(),
    endYear: z.number().int(),
    current: z.boolean().default(false),
  }),
});

const leagueSeasons = defineCollection({
  loader: file('src/data/league-seasons.json'),
  schema: z.object({
    id: z.string(),
    competition: reference('competitions'),
    season: reference('seasons'),
    teams: z.array(reference('teams')),
    promoted: z.array(reference('teams')).default([]),
    notes: z.string().optional(),
  }),
});

const teams = defineCollection({
  loader: file('src/data/teams.json'),
  schema: z.object({
    id: z.string(),
    name: z.string(),
    shortName: z.string(),
    code: z.string().length(3),
    founded: z.number().int().optional(),
    stadium: z.string().optional(),
    city: z.string().optional(),
    colors: z.object({ primary: hex, secondary: hex }),
    /** English Wikipedia article title, used by the collector scripts. */
    wiki: z.string().optional(),
    /** Folder name under public/badges/, e.g. "england". */
    country: z.string(),
    /** Path under public/, e.g. "/badges/england/arsenal.svg". Build fails if the file is missing. */
    badge: z
      .string()
      .refine((p) => existsSync(`public${p}`), { error: (iss) => `Badge file not found: public${iss.input}` })
      .optional(),
  }),
});

const players = defineCollection({
  loader: file('src/data/players.json'),
  schema: z.object({
    id: z.string().regex(/^[2-9a-z]{6}$/),
    name: z.string(),
    slug: z.string(),
    nationality: z.string(),
    position,
    dateOfBirth: z.string().optional(),
    /** English Wikipedia article title: the most reliable way to tell same-named players apart. */
    wiki: z.string().optional(),
  }),
});

const squads = defineCollection({
  loader: glob({ pattern: '**/*.json', base: 'src/data/squads' }),
  schema: z.object({
    season: reference('seasons'),
    competition: reference('competitions'),
    team: reference('teams'),
    asOf: z.string().optional(),
    source: z.url().optional(),
    verified: z.boolean().default(false),
    captain: reference('players').optional(),
    entries: z.array(
      z.object({
        number: z.number().int().min(1).max(99).nullable(),
        player: reference('players'),
        /** squad: in the squad (end of season, or played that season). loaned-out: out on loan. left: left during the season. */
        status: z.enum(['squad', 'loaned-out', 'left']),
        /** squad: on loan FROM this club. loaned-out: on loan TO this club. left: moved TO this club. */
        otherClub: z.string().optional(),
        /** Set when otherClub is a team we have a page for. */
        otherTeam: reference('teams').optional(),
      }),
    ),
  }),
});

export const collections = { competitions, seasons, leagueSeasons, teams, players, squads };
