/**
 * Squad lists from Italian and French Wikipedia club-season articles, for seasons English Wikipedia
 * doesn't cover. Rows have the same shape as parseSquads() in squad-wikitext.mjs, except that `wiki`
 * is the player's article on *that* Wikipedia: the collector maps it to the English one.
 *
 * Italian ("Juventus Football Club 1995-1996", section "Rosa"):
 *   {{Calciatore in rosa|n=10|nazione=ITA|nome=[[Alessandro Del Piero]]|ruolo=A|altro=c}}
 *   Players who left during the season are written in italics: n=''9'' / nome=''Roberto Cau''.
 *
 * French ("Saison 1996-1997 du Racing Club de Lens", section "Effectif professionnel"):
 *   {{Feff joueur |num=14 |prénom=Jean-Guy |nom=Wallemme |capitaine=oui |pos=D |nat=FRA}}
 *   The article is "<prénom> <nom>", or complet=…, with dab=… for "(football)"-style disambiguation.
 */
import { stripNoise, templates, params, parseName, clean, toPosition } from './squad-wikitext.mjs';
import { nationalityFrom } from './nationalities.mjs';

const IT_POSITIONS = { P: 'GK', D: 'DF', C: 'MF', A: 'FW' };

/** French positions, as Modèle:Feff joueur groups them. */
function frPosition(raw) {
  const p = clean(raw).toUpperCase();
  if (/^(G|GB|GK|GARDIEN)/.test(p)) return 'GK';
  if (/^(D|DC|DG|DD|AR|AD|AG|ARD|ARG|L|LAC|SAC|DEF|DF)$/.test(p) || /^DÉFENSEUR|^LATÉRAL/.test(p)) return 'DF';
  if (/^(M|MF|MD|MG|ML|MLD|MLG|MO|MOC|MOD|MOG|MOF|MOFF|MDF|MDÉF|MIL)$/.test(p) || /^MILIEU/.test(p)) return 'MF';
  if (/^(A|AC|AIL|AIG|AID|AI|SS|SA|FW|CF|AV|ATT|AT)$/.test(p) || /^AILIER|^ATTAQUANT/.test(p)) return 'FW';
  return undefined;
}

/** Number 1–99 from a template field, or null. */
function numberOf(raw) {
  const n = clean(raw ?? '').replace(/[^\d]/g, '');
  return n && Number(n) >= 1 && Number(n) <= 99 ? Number(n) : null;
}

/** The section a squad template sits under, from the nearest heading that classifies (walking up the outline). */
function sectionFinder(text, classify) {
  const headings = [...text.matchAll(/^(={2,6})\s*(.*?)\s*\1\s*$/gm)].map((m) => ({ index: m.index, level: m[1].length, text: clean(m[2]) }));
  return (index) => {
    const before = headings.filter((h) => h.index < index);
    let level = Infinity;
    for (let i = before.length - 1; i >= 0; i--) {
      const h = before[i];
      if (h.level >= level) continue;
      level = h.level;
      const c = classify(h.text);
      if (c) return c;
    }
    return 'squad'; // these templates are only used for squads
  };
}

const classifyIt = (h) => {
  if (/primavera|giovanil|femminil|allievi|berretti|riserve|under[- ]?\d|staff|dirigen|organigramma/i.test(h)) return 'skip';
  if (/cedut|partit|uscit/i.test(h)) return 'left';
  if (/prestito/i.test(h)) return 'loaned-out';
  if (/rosa|squadra|giocatori/i.test(h)) return 'squad';
  return undefined;
};

const classifyFr = (h) => {
  if (/réserve|reserve|jeunes|formation|féminin|amateur|cfa|national 2|u-?\d{2}|moins de/i.test(h)) return 'skip';
  if (/départ|parti|transf[ée]r[ée]s?|quitt/i.test(h)) return 'left';
  if (/prêt|pret/i.test(h)) return 'loaned-out';
  // "Effectif et encadrement" is the squad; a heading only about staff isn't.
  if (/effectif|joueurs|équipe première/i.test(h)) return 'squad';
  if (/staff|encadrement|dirigeant/i.test(h)) return 'skip';
  return undefined;
};

function finish(rows) {
  // Same player twice under one heading (e.g. listed again after a number change): keep the first.
  const seen = new Set();
  const unique = rows.filter((r) => { const k = (r.wiki ?? r.name).toLowerCase() + '|' + r.section; if (seen.has(k)) return false; seen.add(k); return true; });
  const inSquad = new Set(unique.filter((r) => r.section === 'squad').map((r) => (r.wiki ?? r.name).toLowerCase()));
  const final = unique.filter((r) => r.section === 'squad' || !inSquad.has((r.wiki ?? r.name).toLowerCase()));
  return { rows: final, captain: final.find((r) => r.captain && r.section === 'squad')?.name };
}

/** Italian Wikipedia: {{Calciatore in rosa}}. */
export function parseSquadsIt(wikitext) {
  const text = stripNoise(wikitext);
  const sectionAt = sectionFinder(text, classifyIt);
  const rows = [];
  const warnings = [];
  for (const t of templates(text)) {
    const p = params(t.body);
    if (!/^calciatore in rosa$/i.test(p._name)) continue;
    let section = sectionAt(t.index);
    if (section === 'skip') continue;
    const rawName = p.nome ?? '';
    // Italics on the name or number: left the club during the season.
    if (section === 'squad' && (/^\s*''/.test(rawName) || /^\s*''/.test(p.n ?? ''))) section = 'left';
    const { name, wiki } = parseName(rawName.replace(/'{2,}/g, ''));
    if (!name) continue;
    const ruolo = clean(p.ruolo ?? '').toUpperCase();
    const position = (ruolo.length === 1 ? IT_POSITIONS[ruolo] : undefined) ?? toPosition(ruolo) ?? IT_POSITIONS[ruolo.charAt(0)];
    if (!position) { warnings.push(`unknown position "${p.ruolo}" for ${name}, skipped`); continue; }
    const [nationality, natOk] = nationalityFrom(clean(p.nazione ?? ''));
    const altro = clean(p.altro ?? '').toLowerCase();
    rows.push({ section, number: numberOf(p.n), name, wiki, position, nationality, natOk, captain: altro === 'c' || altro === 'capitano' });
  }
  return { ...finish(rows), warnings };
}

/** French Wikipedia: {{Feff joueur}}. */
export function parseSquadsFr(wikitext) {
  const text = stripNoise(wikitext);
  const sectionAt = sectionFinder(text, classifyFr);
  const rows = [];
  const warnings = [];
  for (const t of templates(text)) {
    const p = params(t.body);
    if (!/^feff joueur$/i.test(p._name)) continue;
    const section = sectionAt(t.index);
    if (section === 'skip') continue;
    const first = clean(p['prénom'] ?? p.prenom ?? '');
    const last = clean(p.nom ?? '');
    const name = [first, last].filter(Boolean).join(' ');
    if (!name) continue;
    const yes = (v) => /^(oui|yes|o|1)$/i.test(clean(v ?? ''));
    const dab = clean(p.dab ?? '');
    const wiki = yes(p.nolink) ? undefined : clean(p.complet ?? '') || (dab ? `${name} (${dab})` : name);
    const position = frPosition(p.pos ?? '');
    if (!position) { warnings.push(`unknown position "${p.pos}" for ${name}, skipped`); continue; }
    const [nationality, natOk] = nationalityFrom(clean(p.nat ?? ''));
    rows.push({ section, number: numberOf(p.num), name, wiki, position, nationality, natOk, captain: yes(p.capitaine) });
  }
  if (!rows.length) {
    const fallback = parseFrLists(text);
    if (fallback.length) { warnings.push(`no Feff templates; read ${fallback.length} players from a hand-written list`); rows.push(...fallback); }
  }
  return { ...finish(rows), warnings };
}

/**
 * Older French articles write the squad by hand under "Effectif", grouped by position headers:
 *   '''Gardiens'''
 *   * {{FRA-d}} 1 [[Lionel Cappone]]
 * or as small tables:
 *   !colspan="3"| Gardiens
 *   | 16|| [[Fichier:Flag of France.svg|20px]] [[Teddy Richert]]
 * or as one table with a position in every row.
 */
function parseFrLists(text) {
  const head = [...text.matchAll(/^(={2,4})\s*(.*?)\s*\1\s*$/gm)].find((h) => /effectif/i.test(clean(h[2])) && !/réserve|jeunes|féminin/i.test(h[2]));
  if (!head) return [];
  const level = head[1].length;
  const rest = text.slice(head.index + head[0].length);
  const end = rest.search(new RegExp(`^={2,${level}}[^=]`, 'm'));
  const body = end < 0 ? rest : rest.slice(0, end);
  const rows = [];
  let position;
  const labelled = (text) => {
    const l = text.toLowerCase();
    if (/gardien/.test(l)) return 'GK';
    if (/défenseur|defenseur/.test(l)) return 'DF';
    if (/milieu/.test(l)) return 'MF';
    if (/attaquant/.test(l)) return 'FW';
    return undefined;
  };
  const add = (number, nameCell, natRaw, pos) => {
    const { name, wiki } = parseName(nameCell);
    if (!name || !pos) return;
    const [nationality, natOk] = nationalityFrom(natRaw);
    rows.push({ section: 'squad', number: numberOf(number), name, wiki, position: pos, nationality, natOk, captain: false });
  };
  for (const line of body.split('\n')) {
    const bullet = line.match(/^\*\s*(?:\{\{\s*([A-Z]{3})-d\s*\}\}\s*)?(\d{1,2})\s*(\[\[[^\]]+\]\])/);
    if (bullet) { add(bullet[2], bullet[3], bullet[1] ?? '', position); continue; }
    if (/^\|\s*\d{1,2}\s*\|\|/.test(line)) {
      const [num, nameCell, ...others] = line.slice(1).split('||');
      // Some tables give each row its own position and country: "|9||[[Kevin Gameiro]]||Attaquant||…||{{France}}".
      const own = others.map((c) => labelled(clean(c))).find(Boolean);
      const flag = nameCell.match(/Flag[ _]of[ _](?:the[ _])?([^.\]|]+)\.svg/i)?.[1].replace(/_/g, ' ').replace(/ \(.*\)$/, '');
      const country = others.map((c) => c.trim().match(/^\{\{\s*([^{}|\d]+?)\s*\}\}$/)?.[1]).find((c) => c && nationalityFrom(c)[1]);
      add(num, nameCell, flag ?? country ?? '', own ?? position);
      continue;
    }
    position = (!/\[\[/.test(line) || /^!/.test(line) ? labelled(clean(line)) : undefined) ?? position;
  }
  return rows;
}

export const PARSERS = { it: parseSquadsIt, fr: parseSquadsFr };
