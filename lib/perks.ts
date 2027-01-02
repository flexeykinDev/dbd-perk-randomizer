import gameNames from "@/data/game-names.json";
import perksData from "@/data/perks.json";
import metaData from "@/data/meta.json";
import charactersData from "@/data/characters.json";
import slugAliasData from "@/data/perk-slug-aliases.json";
import { GENERAL_CHARACTER, type Perk, type PerkRole, type PerksMeta } from "./types";
import { available } from "./availability";
import { createSeededRandom, shuffle } from "./seeded-random";
import { pickCoherentPerks, type CoherenceLevel } from "./coherence";

/* Filtered once, here, rather than at each call site. Everything downstream -
   the roll, the pool, search, stats, teachables, the character list - reads
   this array, so a Chapter that is in the data but not in the game is simply
   not a thing the rest of the app can see. Anything that got this wrong at one
   of a dozen call sites would be a build telling someone to run a perk they
   cannot own, which is the whole hazard. Nothing server-rendered depends on
   the contents (the footer's counts come from meta.json), so re-evaluating
   this in the browser against the visitor's own date cannot desync hydration -
   which is what lets an already-deployed build pick up a Chapter on the day. */
export const perks: Perk[] = available(perksData as Perk[]).map(x => ({ ...x, name: (gameNames as Record<string, typeof x.name>)[x.slug] ?? x.name }));
export const perksMeta: PerksMeta = metaData as PerksMeta;
const characterPortraits: Record<string, string> = charactersData;

export function getCharacterPortrait(character: string): string | undefined {
  return characterPortraits[character];
}

const perksBySlug = new Map(perks.map((perk) => [perk.slug, perk]));

/** Retired slug -> current one, for perks the game has renamed. See
 *  data/perk-slug-aliases.json, which the scraper maintains. */
const slugAliases: Record<string, string> = (
  slugAliasData as { aliases?: Record<string, string> }
).aliases ?? {};

const NEW_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export function getPerksByRole(role: PerkRole): Perk[] {
  return perks.filter((perk) => perk.role === role);
}

/** Looks a perk up by slug, following a rename if the game has since given
 *  it a different name.
 *
 *  The fallback exists because slugs are durable identifiers here: they sit
 *  in share links (via perk IDs), in the saved pool and favourites in
 *  localStorage, and in build history. When a licence lapses the game
 *  renames the perk — Decisive Strike is now Will to Live — and without
 *  this every link and saved pool naming the old one would silently lose
 *  that perk. */
export function getPerkBySlug(slug: string): Perk | undefined {
  const perk = perksBySlug.get(slug);
  if (perk) return perk;
  const renamed = slugAliases[slug];
  return renamed ? perksBySlug.get(renamed) : undefined;
}

/** Every character with at least one teachable perk for `role`. Perks
 *  belonging to everybody (GENERAL_CHARACTER) are deliberately excluded —
 *  that isn't a character a "Random Character" roll could land on, and
 *  guaranteeing "its" teachables would mean nothing. */
export function getCharactersForRole(role: PerkRole): string[] {
  return [...new Set(perks.filter((p) => p.role === role && p.character !== GENERAL_CHARACTER).map((p) => p.character))].sort();
}

export function getTeachablePerks(role: PerkRole, character: string): Perk[] {
  return perks.filter((p) => p.role === role && p.character === character);
}

export function isNewPerk(perk: Perk): boolean {
  return Date.now() - new Date(perk.addedAt).getTime() < NEW_WINDOW_MS;
}

export function getAvailablePool(
  role: PerkRole,
  excludedSlugs?: ReadonlySet<string>,
): Perk[] {
  const fullPool = getPerksByRole(role);
  if (!excludedSlugs || excludedSlugs.size === 0) return fullPool;
  return fullPool.filter((perk) => !excludedSlugs.has(perk.slug));
}

// How many extra "tickets" a favorited perk gets in the weighted draw below
// — e.g. 4x means a favorited perk is roughly 4x as likely to be picked as
// a non-favorited one on any given slot, without ever *guaranteeing* it
// appears (it's still possible to roll a build with none of your favorites,
// same as a real loot table — a hard guarantee would make "favorite everything"
// behave identically to "favorite nothing", which defeats the point).
export const FAVORITE_WEIGHT = 4;

export function getRandomPerks(
  role: PerkRole,
  count: number,
  excludedSlugs?: ReadonlySet<string>,
  random: () => number = Math.random,
  favoriteSlugs?: ReadonlySet<string>,
  /** How much the draw should favour perks that fit what it has already
   *  picked — see lib/coherence.ts. 0 is this function's original behaviour
   *  and takes the original code path, so an untouched setting cannot have
   *  changed what any existing seed produces. */
  coherence: CoherenceLevel = 0,
): Perk[] {
  if (count <= 0) return [];
  // Never pull from outside the caller's excluded-respecting pool, even when
  // it's smaller than `count` — silently topping up from excluded perks
  // would defeat the entire point of excluding them. Callers should check
  // getAvailablePool().length themselves beforehand (see randomizer-board.tsx's
  // `poolExhausted`) and show an explicit "not enough perks" state instead of
  // calling this with a pool too small to fill the request.
  const pool = getAvailablePool(role, excludedSlugs);

  if (coherence !== 0) {
    // Favourites still apply: they become the base weight each candidate is
    // measured from, rather than a second mechanism fighting the first.
    return pickCoherentPerks(pool, count, coherence, random, (perk) =>
      favoriteSlugs?.has(perk.slug) ? FAVORITE_WEIGHT : 1,
    );
  }

  if (!favoriteSlugs || favoriteSlugs.size === 0) {
    return shuffle(pool, random).slice(0, count);
  }

  // Weighted-without-replacement via ticket duplication: give each favorited
  // perk multiple entries in the array before shuffling, then walk the
  // shuffle taking the first *unique* slug seen until `count` is reached —
  // a favorited perk's extra tickets just raise the odds one of its copies
  // lands early, they can't make it appear twice in the result.
  const weighted: Perk[] = [];
  for (const perk of pool) {
    const copies = favoriteSlugs.has(perk.slug) ? FAVORITE_WEIGHT : 1;
    for (let i = 0; i < copies; i++) weighted.push(perk);
  }

  const picked: Perk[] = [];
  const seen = new Set<string>();
  for (const perk of shuffle(weighted, random)) {
    if (seen.has(perk.slug)) continue;
    seen.add(perk.slug);
    picked.push(perk);
    if (picked.length === count) break;
  }
  return picked;
}

/** Same draw as getRandomPerks, but first guarantees up to `count` of
 *  `character`'s own teachable perks (still respecting exclusions — a
 *  teachable the player has manually excluded is never force-included),
 *  then fills any remaining slots the normal random way. `character: null`
 *  falls straight through to getRandomPerks, so callers don't need a
 *  separate branch for "no character selected." */
export function getRandomPerksWithTeachables(
  role: PerkRole,
  count: number,
  character: string | null,
  excludedSlugs?: ReadonlySet<string>,
  random: () => number = Math.random,
  favoriteSlugs?: ReadonlySet<string>,
  coherence: CoherenceLevel = 0,
): Perk[] {
  if (!character)
    return getRandomPerks(role, count, excludedSlugs, random, favoriteSlugs, coherence);

  const pool = getAvailablePool(role, excludedSlugs);
  const guaranteed = shuffle(
    pool.filter((p) => p.character === character),
    random,
  ).slice(0, count);
  const remaining = count - guaranteed.length;
  if (remaining <= 0) return guaranteed;

  const extraExcluded = new Set(excludedSlugs ?? []);
  for (const perk of guaranteed) extraExcluded.add(perk.slug);
  /* The guaranteed teachables are placed first and the rest fills around
     them, so coherence measures the filler against what the character has
     already put in the build — which is the behaviour you would want from
     both settings at once. */
  const rest = getRandomPerks(role, remaining, extraExcluded, random, favoriteSlugs, coherence);
  return shuffle([...guaranteed, ...rest], random);
}

/** Deterministic build for Daily Challenge / shared custom seeds. Always
 *  shuffles the *full* role pool (ignoring personal exclusions and Battle
 *  Royale progress) and slices the first `count` — that way the same seed
 *  gives every player the same build regardless of their local pool
 *  settings, and changing `count` only reveals more of the same order
 *  instead of reshuffling. */
export function getSeededPerks(role: PerkRole, count: number, seedString: string): Perk[] {
  const fullPool = getPerksByRole(role);
  const random = createSeededRandom(`${seedString}:${role}`);
  return shuffle(fullPool, random).slice(0, count);
}
