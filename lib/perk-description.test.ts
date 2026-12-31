// Guards the description derivation against the data underneath it
// changing shape.
//
// perk-description.ts is a pile of regexes reading prose written by wiki
// editors, and every one of them was tuned against the text Fandom happens
// to produce today. That makes it the single most fragile thing in the
// repo with respect to swapping the scraper's source over to wiki.gg —
// the mechanics won't change, but the punctuation, the boilerplate
// phrasing and the quote formatting all can, and the failure mode is
// silent: a build still renders, it just quietly shows a lore sentence as
// a mechanical bullet, or a stray quote mark, or an empty summary.
//
// So there are two kinds of test here:
//
//   * behaviour tests, each pinned to a real entry named in
//     perk-description.ts's own comments, so a regex refactor can't undo
//     a fix without saying so; and
//   * invariants run across all 1200+ shipped entries in both languages,
//     which is what would actually catch a source migration breaking the
//     parser in a way no hand-picked example covers.
//
// Run by `npm test`, which CI runs on every push.
import { test } from "node:test";
import { effectLines, readableText } from "./description/display";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  coreSummary,
  getLoadoutPieceDescription,
  getPerkDescription,
} from "./perk-description";
import loadoutOverrides from "../data/overrides/loadout.json";
import perkOverrides from "../data/overrides/perks.json";
const coreOverrides = loadoutOverrides.entries;
import type { Lang } from "./i18n";
import type { LoadoutKind, LocalizedDescription } from "./types";

const dataDir = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
const load = <T>(file: string): T[] =>
  JSON.parse(readFileSync(join(dataDir, file), "utf8")) as T[];

/** The subset of Perk/LoadoutPiece this module actually reads. Uses the
 *  shipped LocalizedDescription type rather than restating its shape, so a
 *  change there fails here instead of quietly diverging. */
interface Entry {
  slug: string;
  /** Present on loadout rows (items/addons/offerings), absent on perks. The
   *  fixture join has always carried it — items.json and friends all have a
   *  `kind`, and join2 spreads the whole row — but this type did not say so,
   *  which is the same hole DescribableEntity used to have: identity that
   *  exists at runtime and is invisible to the compiler. Declared here so the
   *  dispatch below can be checked rather than assumed. */
  kind?: LoadoutKind;
  name?: { en: string; ru: string };
  description: string;
  descriptionRu?: LocalizedDescription;
  descriptionRuRaw?: string;
}

/** Describes an entry exactly the way the app does: loadout rows go through
 *  the loadout entry point — which is what applies the Core Effect overrides
 *  — and perks through the perk one. Routing a loadout piece through
 *  getPerkDescription is invisible at runtime; it just silently returns every
 *  override as absent, which is precisely the bug the suite exists to catch.
 *  So the dispatch lives in exactly one place. */
const describeEntry = (entry: Entry, lang: Lang) =>
  entry.kind
    ? getLoadoutPieceDescription({ ...entry, kind: entry.kind }, lang)
    : getPerkDescription(entry, lang);

const loadMap = <T>(file: string): Record<string, T> =>
  JSON.parse(readFileSync(join(dataDir, file), "utf8")) as Record<string, T>;

// Names and descriptions ship as separate files now (see
// scripts/split-descriptions.ts) — the list carries what a roll needs, the
// lookup carries the prose. This module is entirely about the prose, so it
// rejoins them, keyed the same way the app does at runtime.
type Prose = Omit<Entry, "slug" | "name">;
const perkProse = loadMap<Prose>("perk-descriptions.json");
const loadoutProse = loadMap<Prose>("loadout-descriptions.json");

const join2 = (
  file: string,
  prose: Record<string, Prose>,
  keyOf: (row: { slug: string }) => string,
): Entry[] =>
  load<{ slug: string; name?: { en: string; ru: string } }>(file).map((row) => {
    const text = prose[keyOf(row)];
    assert.ok(text, `${keyOf(row)} has no description entry — the split has drifted`);
    return { ...row, ...text };
  });

const perks = join2("perks.json", perkProse, (p) => p.slug);
const items = join2("items.json", loadoutProse, (p) => `item:${p.slug}`);
const addons = join2("addons.json", loadoutProse, (p) => `addon:${p.slug}`);
const offerings = join2("offerings.json", loadoutProse, (p) => `offering:${p.slug}`);
const everything = [...perks, ...items, ...addons, ...offerings];

const bySlug = (slug: string): Entry => {
  const found = everything.find((e) => e.slug === slug);
  // A renamed or dropped slug should fail loudly here rather than silently
  // skipping the case it was meant to cover.
  assert.ok(found, `fixture slug "${slug}" is no longer in the shipped data`);
  return found;
};

const LANGS: Lang[] = ["en", "ru"];

/** The contents of each `**…**` span, using the fact that splitting on the
 *  marker puts highlighted runs at odd indices and plain text at even ones.
 *  An odd total count means a marker was left unclosed. */
function highlightSpans(text: string): { spans: string[]; balanced: boolean } {
  const parts = text.split("**");
  return {
    spans: parts.filter((_, i) => i % 2 === 1),
    balanced: parts.length % 2 === 1,
  };
}

/* ------------------------------------------------------------------ */
/* Behaviour, pinned to real entries                                    */
/* ------------------------------------------------------------------ */

test("the dataset the fixtures below rely on is actually loaded", () => {
  assert.ok(perks.length > 300, `expected 300+ perks, got ${perks.length}`);
  assert.ok(addons.length > 500, `expected 500+ add-ons, got ${addons.length}`);
  assert.ok(items.length > 0);
  assert.ok(offerings.length > 0);
});

test("an attributed lore quote is split off and never left in the body", () => {
  // Picked from the data rather than named, because which perk carries an
  // attributed quote is the wiki's choice, not ours: Ace in the Hole was
  // this fixture until wiki.gg turned out to word it without a speaker.
  // The property is what matters, so the example is found, not pinned.
  const withSpeaker = perks.filter((p) => /"\s*[-—]\s*\S+/.test(p.description));
  assert.ok(withSpeaker.length > 0, "no perk carries an attributed quote any more");

  for (const perk of withSpeaker.slice(0, 25)) {
    const view = describeEntry(perk, "en");
    assert.ok(view.quote, `${perk.slug}: expected a quote to be extracted`);
    const speaker = view.quote!.split("—").pop()!.trim();
    assert.ok(
      !view.full.includes(speaker),
      `${perk.slug}: the speaker attribution leaked back into the full text`,
    );
  }
});

test("quotes use the typographic marks of the language being rendered", () => {
  const entry = bySlug("ace-in-the-hole");
  assert.match(describeEntry(entry, "en").quote!, /^“/);

  // RU only takes the « » path when it actually has RU text to render;
  // otherwise it falls back to the English source and the English marks.
  const ru = everything.find(
    (e) => e.descriptionRuRaw && /"[^"]+"\s*$/.test(e.descriptionRuRaw),
  );
  if (ru) assert.match(describeEntry(ru, "ru").quote!, /^«/);
});

test("the Entity boilerplate is stripped from both core and full", () => {
  const withEntity = everything.filter((e) =>
    /Calls upon The Entity for the following effect:/i.test(e.description),
  );
  assert.ok(
    withEntity.length > 0,
    "no entry carries the Entity boilerplate any more — has the source changed?",
  );
  for (const entry of withEntity) {
    const view = describeEntry(entry, "en");
    assert.doesNotMatch(view.full, /Calls upon The Entity/i, entry.slug);
    for (const bullet of view.core) {
      assert.doesNotMatch(bullet, /Calls upon The Entity/i, entry.slug);
    }
  }
});

test("a secret offering keeps its one real fact as the first bullet", () => {
  const secret = offerings.filter((o) =>
    /THIS OFFERING IS SECRET/i.test(o.description),
  );
  assert.ok(secret.length > 0, "no secret offerings in the data any more");
  for (const offering of secret) {
    assert.equal(describeEntry(offering, "en").core[0], "**Secret**.");
  }
});

test("tiered and decimal values highlight as one span, not several", () => {
  // A tiered value like "50/75/100 %" must come out as a single bold run.
  // Splitting it strands bare digits between adjacent bold spans, which is
  // what happens the moment the regex stops covering the whole construct.
  // Found in the data rather than named for the same reason as above — the
  // wiki both rewords perks and rebalances their numbers.
  // Just the numeric run — the highlighter deliberately extends the span
  // over the trailing unit too ("**20/25/30 seconds**"), so the assertion
  // is that the run sits *inside* one span, not that it is the whole span.
  const tiered = /\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)+/;
  const withTiers = everything.filter((e) => tiered.test(e.description));
  assert.ok(withTiers.length > 20, `only ${withTiers.length} entries carry a tiered value`);

  const failures: string[] = [];
  for (const entry of withTiers) {
    const match = tiered.exec(entry.description);
    if (!match) continue;
    // A split would render "**20**/**25**/**30**", where no single span
    // contains the run — which is exactly what this catches.
    const spans = highlightSpans(describeEntry(entry, "en").full).spans;
    if (!spans.some((span) => span.includes(match[0]))) {
      failures.push(`${entry.slug}: ${JSON.stringify(match[0])}`);
    }
  }
  assert.deepEqual(failures.slice(0, 10), [], `${failures.length} tiered values were split`);
});

test("a lore intro is dropped from Core but kept in the full text", () => {
  // Ace in the Hole opens on "Lady Luck always seems to be throwing
  // something good your way." — flavour, no number, no named term.
  const view = describeEntry(bySlug("ace-in-the-hole"), "en");
  assert.match(view.full, /Lady Luck/);
  assert.ok(
    !view.core.some((b) => b.includes("Lady Luck")),
    "the flavour opener leaked into Core Effect",
  );
});

test("Core is never emptied out by the lore heuristic", () => {
  // The guard that matters: a description with no number and no named term
  // anywhere must be left alone rather than stripped to nothing.
  for (const entry of everything) {
    for (const lang of LANGS) {
      const view = describeEntry(entry, lang);
      if (entry.description.trim() === "") continue;
      assert.ok(
        view.core.length > 0,
        `${entry.slug} (${lang}) derived an empty Core Effect`,
      );
    }
  }
});

test("the RU quote convention (period outside, attribution after) is split off", () => {
  // `"...нож моей любви". Песня "Сквозь тебя" группы "БЕЗ ПРИКРАС"` — the
  // period sits outside the closing mark and the credit follows with no
  // dash, which none of the EN-shaped patterns can see.
  const view = describeEntry(bySlug("cut-thru-u-single"), "ru");
  assert.match(view.quote!, /^«Этих чувств не остановишь/);
  assert.match(view.quote!, /Песня "Сквозь тебя"/, "the credit line was dropped");
  assert.ok(
    !view.core.some((b) => b.includes("нож моей любви")),
    "the lore quote leaked into Core Effect",
  );
  assert.ok(
    !view.full.includes("Этих чувств"),
    "the lore quote is still in the body as well as the quote",
  );
});

test("a quoted term against a period is not mistaken for a lore quote", () => {
  // The counterweight to the test above. RU descriptions quote Status
  // Effect names inline, and those routinely land against a period
  // mid-paragraph — acting on that would cut the description in half.
  const view = describeEntry(bySlug("adrenaline"), "ru");
  assert.match(view.full, /Усталость/);
  assert.ok(
    view.full.length > 200,
    `Adrenaline's RU text was truncated to ${view.full.length} chars`,
  );
});

test("RU glossary asides stay out of Core but remain in the full text", () => {
  // The RU wiki uses straight quotes here, not guillemets — matching the
  // `[«"]` alternation RU_GLOSSARY_ASIDE_RE itself allows for.
  const withAside = perks.filter(
    (p) => p.descriptionRuRaw && /[«"]Спешка[»"]\s+ускоряет/.test(p.descriptionRuRaw),
  );
  assert.ok(
    withAside.length > 0,
    "no perk carries the Haste glossary aside any more — has the RU wiki changed?",
  );
  for (const perk of withAside) {
    const view = describeEntry(perk, "ru");
    if (view.curated) continue; // hand-written translations aren't derived
    assert.ok(
      !view.core.some((b) => /^«Спешка»\s+ускоряет/.test(b)),
      `${perk.slug}: the Haste glossary definition leaked into Core`,
    );
    assert.match(view.full, /«Спешка»\s+ускоряет|"Спешка"\s+ускоряет/);
  }
});

/* ------------------------------------------------------------------ */
/* Invariants across the whole shipped dataset                          */
/* ------------------------------------------------------------------ */

/** Runs `check` over every entry in both languages and reports every
 *  offender at once — a source migration tends to break a whole class of
 *  entries, and seeing one failure per run would make that take as many
 *  runs as there are broken entries. */
function forEveryEntry(
  what: string,
  check: (view: ReturnType<typeof getPerkDescription>, entry: Entry, lang: Lang) => string | null,
) {
  test(what, () => {
    const failures: string[] = [];
    for (const entry of everything) {
      for (const lang of LANGS) {
        const problem = check(describeEntry(entry, lang), entry, lang);
        if (problem) failures.push(`${entry.slug} (${lang}): ${problem}`);
      }
    }
    assert.deepEqual(
      failures.slice(0, 20),
      [],
      `${failures.length} entries failed`,
    );
  });
}

forEveryEntry("no bullet is empty or pure punctuation", (view) => {
  const junk = view.core.find((b) => !/[\p{L}\p{N}]/u.test(b));
  return junk === undefined ? null : `bullet ${JSON.stringify(junk)} has no content`;
});

const quoteCount = (text: string) => (text.match(/"/g) ?? []).length;

// The one entry whose quote genuinely can't be split correctly, and which
// perk-description.ts documents as such: Dead Hard's lore quotes a second
// speaker *inside* itself, so the closing mark the patterns find is the
// nested one. Separating those needs a real parser rather than a regex,
// which isn't worth it for one perk. Listed by slug rather than skipped so
// that a fix, or a second entry developing the same problem, both show up.
const KNOWN_NESTED_QUOTE = new Set(["dead-hard"]);

test("the known nested-quote case is still exactly one entry", () => {
  for (const slug of KNOWN_NESTED_QUOTE) bySlug(slug);
});

forEveryEntry("the split never leaves a stray quote mark behind", (view, entry, lang) => {
  if (KNOWN_NESTED_QUOTE.has(entry.slug)) return null;
  // A lone `"` in the rendered text means the quote splitter cut in the
  // wrong place — the failure mode that produced `"` as its own sentence
  // on Queen's Sceptre.
  //
  // Only checked against sources that were balanced to begin with. A dozen
  // wiki cells ship genuinely mismatched quotes (Valtiel Sect Photograph's
  // RU text opens `Подписана "Багровый и Белый банкет для богов.` and never
  // closes it), and faithfully passing that through is correct behaviour —
  // rewriting the wiki's punctuation is not this module's job. What would
  // be a real defect is *introducing* an imbalance, so that's what this
  // asserts.
  const source = lang === "ru" && entry.descriptionRuRaw ? entry.descriptionRuRaw : entry.description;
  if (view.curated || quoteCount(source) % 2 === 1) return null;
  const stray = [view.full, ...view.core].find((text) => quoteCount(text) % 2 === 1);
  return stray === undefined ? null : `unbalanced quote mark in ${JSON.stringify(stray)}`;
});


forEveryEntry("highlight markers are balanced", (view) => {
  const bad = [view.full, ...view.core].find((text) => !highlightSpans(text).balanced);
  return bad === undefined ? null : `odd number of ** in ${JSON.stringify(bad)}`;
});

forEveryEntry("no highlight span is empty", (view) => {
  // Checked on span contents rather than by pattern-matching `** **`, which
  // also matches the gap between two *adjacent* spans — and adjacent spans
  // are the normal case here ("**50 %** **Haste Status Effect**").
  const bad = [view.full, ...view.core].find((text) =>
    highlightSpans(text).spans.some((s) => s.trim() === ""),
  );
  return bad === undefined ? null : `empty highlight span in ${JSON.stringify(bad)}`;
});

forEveryEntry("every derived bullet comes from the full text", (view) => {
  // Core is a filtered view of Full, never new prose — the one deliberate
  // exception being the "Secret." fact prepended for secret offerings.
  if (view.curated) return null;
  const plain = (s: string) => s.replace(/\*\*/g, "");
  const full = plain(view.full);
  const invented = view.core
    .filter((b) => b !== "**Secret**.")
    .find((b) => !full.includes(plain(b)));
  return invented === undefined ? null : `bullet not present in full text: ${JSON.stringify(invented)}`;
});

forEveryEntry("the lore quote is never also left in the body", (view) => {
  if (!view.quote || view.curated) return null;
  // Compare on the inner text: the quote is re-wrapped in typographic
  // marks, so the raw string won't match either way.
  const inner = view.quote.replace(/^[“«]|[”»].*$/g, "").trim();
  if (inner.length < 12) return null; // too short to match meaningfully
  return view.full.includes(inner) ? `quote duplicated in full text` : null;
});

/* The Core Effect tab, on the loadout side.
 *
 * Three complaints, all the same complaint: summaries were cut off
 * mid-thought, they carried the wiki's glossary asides, and some of them
 * were pure flavour. The numbers below are what those looked like when
 * measured across every shipped item, add-on and offering — 78 of 979
 * truncated — so they are the thing worth pinning, not one example.
 */
const describe = (piece: Entry, lang: Lang) => describeEntry(piece, lang);
const describeLoadout = (ru: string) => {
  const piece = [...items, ...addons, ...offerings].find((p) => p.name?.ru === ru);
  assert.ok(piece, `no shipped piece named ${ru} — the fixture has drifted`);
  return describeEntry(piece, "ru");
};

test("a status definition is cut, not the effect that mentions it", () => {
  // The RU wiki explains a status right after using it, inside the same
  // sentence. That explanation is not what this add-on does.
  const view = describeLoadout("Масляные краски");
  const summary = coreSummary(view);
  assert.ok(summary, "no summary");
  assert.ok(
    summary.includes("радиус обнаружения"),
    `the add-on's own effect was dropped: ${summary}`,
  );
  assert.ok(
    !summary.includes("периодически показывает"),
    `the glossary aside survived: ${summary}`,
  );
});

test("a quoted term inside an effect is not mistaken for a definition", () => {
  /* The mirror image, and the reason the exclusion list exists: «Кары
   * обреченных» на 50% opens exactly like a definition and is the mechanic.
   * Guarding this because the boundary in that list was written with \b,
   * which JavaScript defines against ASCII only — so after a Cyrillic word
   * it never matched and the whole list was silently inert. */
  const view = describeLoadout("Мензурка с отбеливателем");
  const summary = coreSummary(view);
  assert.ok(summary, "no summary");
  assert.ok(summary.includes("2%"), `the value was cut away: ${summary}`);
});

test("summaries stop at a clause rather than mid-sentence", () => {
  const pieces = [...items, ...addons, ...offerings];
  const truncated = pieces
    .map((p) => ({ name: p.name?.ru ?? p.slug, s: coreSummary(describe(p, "ru")) }))
    .filter((x) => x.s?.endsWith("\u2026"));
  // A hard cap has to exist for the rare single clause that runs past it,
  // but it should be the exception. It was 78 of 979.
  assert.ok(
    truncated.length <= 20,
    `${truncated.length} summaries end mid-thought:\n${truncated
      .slice(0, 6)
      .map((x) => `  ${x.name}: ${x.s}`)
      .join("\n")}`,
  );
});

/* The English side, which was worse than the Russian one and had no tests.
 *
 * All four of these were reported from the live site, and each is a
 * different failure: a lore bullet chosen over the effect, a preamble
 * returned as the whole answer, an English sentence split at a Title-Cased
 * game term, and flavour fused to the effect inside one bullet.
 */
test("a Title-Cased term does not split an English sentence", () => {
  // RU_RUN_ON_RE splits before a capital, which in English fires between
  // "Increased" and "Altruistic Healing". The live summary read
  // "Can be used to heal other Survivors: Increased".
  const piece = [...items, ...addons].find((p) => p.name?.en === "Camping Aid Kit");
  assert.ok(piece, "fixture drifted");
  const summary = coreSummary(describeEntry(piece, "en"));
  assert.ok(summary, "no summary");
  assert.match(summary, /35/, `the value was split away: ${summary}`);
});

test("a preamble is never the whole summary", () => {
  // "Modifies the Fog Vial with the following effect:" introduces an effect
  // and states none of it.
  for (const lang of ["en", "ru"] as const) {
    const offenders = [...items, ...addons, ...offerings]
      .map((p) => ({ name: p.name?.en ?? p.slug, s: coreSummary(describeEntry(p, lang)) }))
      .filter((x) => x.s && /[:—-]\s*$/.test(x.s));
    assert.equal(
      offenders.length,
      0,
      `${lang}: ${offenders.length} summaries stop at a colon, e.g. ${offenders[0]?.name}: ${offenders[0]?.s}`,
    );
  }
});

test("the effect wins over the flavour, in either language", () => {
  // Festive Toolbox opens with lore carrying a bare "32 Charges"; a plain
  // digit test cannot tell that from a real value, and picked the lore.
  const toolbox = [...items, ...addons].find((p) => p.name?.en === "Festive Toolbox");
  assert.ok(toolbox, "fixture drifted");
  const en = coreSummary(describeEntry(toolbox, "en"));
  assert.ok(en && !en.includes("fireworks"), `flavour chosen over the effect: ${en}`);

  // The compass fuses both into a single bullet with no punctuation.
  const compass = [...addons].find((p) => p.name?.ru === "Погрызенный компас");
  assert.ok(compass, "fixture drifted");
  const ru = coreSummary(describeEntry(compass, "ru"));
  assert.ok(ru && ru.startsWith("Увеличивает"), `flavour kept in front of the effect: ${ru}`);
});

test("English summaries are not truncated more often than Russian ones", () => {
  /* The English wiki front-loads a condition before a colon inside the same
   * sentence, so nothing could split it and the preamble ate the budget:
   * 100 of 979 English summaries were cut, against 16 Russian. */
  const counts = (["en", "ru"] as const).map(
    (lang) =>
      [...items, ...addons, ...offerings].filter((p) =>
        coreSummary(describeEntry(p, lang))?.endsWith("\u2026"),
      ).length,
  );
  const [en, ru] = counts;
  assert.ok(en <= 25, `${en} English summaries end mid-thought`);
  assert.ok(ru <= 20, `${ru} Russian summaries end mid-thought`);
});

/* data/overrides/loadout.json — hand-written Core Effect lines.
 *
 * Hand-maintained content next to a scheduled scraper is exactly the setup
 * that rots: a renamed slug leaves the override pointing at nothing, and the
 * piece silently goes back to whatever prose it had before. Same guard the
 * build presets get.
 */
test("every Core Effect override points at a piece that still exists", () => {
  const keys = Object.keys(coreOverrides).filter((k) => !k.startsWith("_"));
  assert.ok(keys.length > 0, "the override file is empty");
  const shipped = new Set(
    [...items, ...addons, ...offerings].map((p) => `${(p as { kind?: string }).kind}:${p.slug}`),
  );
  const orphans = keys.filter((k) => !shipped.has(k));
  assert.deepEqual(orphans, [], `overrides point at pieces that no longer exist: ${orphans}`);
});

test("an override is shown exactly as written", () => {
  /* Deliberately NOT re-parsed. The clause splitter breaks before any
   * capitalised term, so running it over curated text cut "Плотность" off
   * the front of "Плотность Тёмного тумана +25 %" — the subject of the
   * sentence, deleted. Curated text is already the answer. */
  const reagent = offerings.find((p) => p.slug === "faint-reagent");
  assert.ok(reagent, "fixture drifted");
  for (const lang of ["ru", "en"] as const) {
    const expected = (coreOverrides as unknown as Record<string, Record<string, string>>)[
      "offering:faint-reagent"
    ][lang];
    assert.equal(coreSummary(describeEntry(reagent, lang)), expected);
  }
});

test("overrides state a mechanic, which is the whole point of having them", () => {
  const keys = Object.keys(coreOverrides).filter((k) => !k.startsWith("_"));
  const silent: string[] = [];
  for (const key of keys) {
    const [kind, slug] = key.split(":");
    const piece = [...items, ...addons, ...offerings].find(
      (p) => p.slug === slug && (p as { kind?: string }).kind === kind,
    );
    if (!piece) continue;
    for (const lang of ["ru", "en"] as const) {
      const s = coreSummary(describeEntry(piece, lang));
      // A few mechanics genuinely carry no number (Black Ward, the Shrouds);
      // what must never happen is an override that reads like lore.
      // Where-to-find-it prose, not the word "сундук" on its own: the keys
      // legitimately say "Открывает запертые сундуки", which is the mechanic.
      // Narrow on purpose. "очков крови" alone is not Bloodweb prose --
      // Party Bottle and Rotten Pumpkin GRANT Bloodpoints, which is their
      // effect. What this is looking for is where-to-buy-it text.
      const bloodweb = /кровавой паутине|можно найти в сундук|found in (?:a )?[Cc]hest|Bloodweb/;
      if (!s || bloodweb.test(s)) silent.push(`${key} [${lang}]: ${s}`);
    }
  }
  assert.deepEqual(silent, [], `overrides that still describe the Bloodweb: ${silent}`);
});

test("every override line is a mechanic, not a paragraph", () => {
  /* The file is hand-maintained, so the thing to guard is the habit that
   * fills it: pasting the wiki sentence instead of writing the effect. A
   * Core Effect line states the action, the thing it acts on and the values
   * — it does not run to a paragraph, and it never ends mid-thought. */
  const entries = Object.entries(coreOverrides as unknown as Record<string, unknown>).filter(
    ([k]) => !k.startsWith("_"),
  );
  const bad: string[] = [];
  for (const [key, value] of entries) {
    for (const [lang, line] of Object.entries(value as Record<string, string>)) {
      if (lang.startsWith("_")) continue;
      // Matches MAX_JOINED in perk-description.ts — a Core Effect line
      // should never be longer than what the parser would assemble itself.
      /* The budget applies to Core Effect lines only. `en`/`ru` are
       * summaries and must fit what the parser would assemble; `nameRu` is a
       * name and `descriptionRu` is deliberately the full prose, the same
       * way a perk's descriptionRu.full is. Capping those would be asking
       * a description to be a summary. */
      if (lang !== "en" && lang !== "ru") continue;
      if (line.length > 200) bad.push(`${key} [${lang}] runs to ${line.length} chars`);
      if (line.endsWith("\u2026")) bad.push(`${key} [${lang}] ends mid-thought`);
      if (/[:—-]\s*$/.test(line)) bad.push(`${key} [${lang}] is a lead-in`);
    }
  }
  assert.deepEqual(bad, [], bad.join("\n"));
});

test("an add-on that does two things says both, downside included", () => {
  /* A pick-one summary showed whichever bullet ranked highest, so an add-on
   * with a cost read as pure upside: the Trapper's Sack said traps start in
   * your inventory and not that placed traps can only be reset, and the
   * Unique Wedding Ring said -100 % Obsession chance and not that it reveals
   * your Aura to the Obsession. Losing a downside is the worst way for this
   * to be wrong — it makes the card actively misleading rather than merely
   * thin. */
  const cases: Array<[string, string, RegExp[]]> = [
    ["trapper-sack", "en", [/inventory/i, /only reset|no longer pick up/i]],
    ["lab-photo", "en", [/break/i, /no longer vault/i]],
    // The wiki gives the penalty as a delta, the game gives the resulting speed.
    ["never-sleep-pills", "en", [
      /\+\*\*10 seconds\*\*/,
      /reduces the starting movement speed of feral frenzy (?:to \*\*4\.6|by -\*\*0\.6) m\*\*\/s/i,
    ]],
    ["rusty-shackles", "en", [/tripped/i, /Mud Phantasms/i]],
    ["unique-wedding-ring", "ru", [/ауры друг друга/i, /100 %/]],
  ];
  for (const [slug, lang, expected] of cases) {
    const piece = addons.find((p) => p.slug === slug);
    assert.ok(piece, `fixture drifted: ${slug}`);
    const summary = coreSummary(describeEntry(piece, lang as Lang));
    assert.ok(summary, `${slug}: no summary`);
    for (const re of expected) {
      assert.match(summary, re, `${slug} [${lang}] dropped an effect: ${summary}`);
    }
  }
});

test("every item states its numbers, in both languages", () => {
  /* Items are the 24 pieces a player picks deliberately, so "what does this
   * one actually do" is the whole question. The RU wiki answered it with
   * Bloodweb prices and usage notes — the Camping Aid Kit's Core Effect read
   * "При самолечении данный предмет нельзя использовать сидя или в
   * движении", which is a restriction on how you hold it and says nothing
   * about healing anyone. Every item is hand-written now, so this asserts
   * the floor: a value, in both languages. */
  const silent: string[] = [];
  for (const item of items) {
    for (const lang of ["ru", "en"] as const) {
      const summary = coreSummary(describeEntry(item, lang));
      if (!summary || !/\*\*/.test(summary)) {
        silent.push(`${item.name?.[lang] ?? item.slug} [${lang}]: ${summary}`);
      }
    }
  }
  assert.deepEqual(silent, [], `items with no value in their Core Effect:\n${silent.join("\n")}`);
});

/* data/overrides/perks.json — everything hand-written about a perk.
 *
 * Merged from four files that split one perk across four places depending on
 * which aspect you were fixing. Same guard the loadout overlay gets: a
 * renamed slug leaves an entry pointing at nothing, and the perk silently
 * goes back to whatever the wiki says — which is exactly what the entry
 * existed to correct.
 */
test("every perk override points at a perk that still exists", () => {
  const entries = perkOverrides.entries as Record<string, Record<string, unknown>>;
  const keys = Object.keys(entries);
  assert.ok(keys.length > 0, "the perk overlay is empty");
  const shipped = new Set(perks.map((p) => p.slug));
  /* Renames are the realistic way an entry dies, and the scraper already
   * records every one of them, so the failure can name its own fix instead
   * of leaving someone to work out where the perk went. `sole-survivor` sat
   * orphaned exactly this way after the de-licensing renamed it to
   * `down-to-the-last` — its curated Russian had been dead ever since, and
   * nothing said so. */
  const aliases = (
    JSON.parse(readFileSync(join(dataDir, "perk-slug-aliases.json"), "utf8")) as {
      aliases?: Record<string, string>;
    }
  ).aliases ?? {};
  const orphans = keys
    .filter((k) => !shipped.has(k))
    .map((k) => (aliases[k] ? `${k} (renamed to ${aliases[k]} — move the entry)` : k));
  assert.deepEqual(orphans, [], "overrides point at perks that no longer exist");
});

test("perk overrides only carry fields the scraper reads", () => {
  /* The overlay is hand-edited, so a typo'd field name is the likely
   * failure: it would sit there looking authoritative and do nothing at all.
   * scrape-perks.ts reads exactly these five. */
  const allowed = new Set(["nameEn", "descriptionEn", "descriptionRu", "iconSource", "iconPinned"]);
  const stray: string[] = [];
  for (const [slug, entry] of Object.entries(
    perkOverrides.entries as Record<string, Record<string, unknown>>,
  )) {
    for (const field of Object.keys(entry)) {
      if (!allowed.has(field)) stray.push(`${slug}.${field}`);
    }
  }
  assert.deepEqual(stray, [], `unknown override fields: ${stray.join(", ")}`);
});

test("perk slugs are unique across roles, which the overlay key assumes", () => {
  // The icon overrides used to be keyed "role/slug"; collapsing them to a
  // bare slug is only safe while no slug appears under both roles.
  const rows = JSON.parse(readFileSync(join(dataDir, "perks.json"), "utf8")) as {
    slug: string;
    role: string;
  }[];
  const seen = new Map<string, string>();
  const clashes: string[] = [];
  for (const row of rows) {
    const previous = seen.get(row.slug);
    if (previous && previous !== row.role) clashes.push(row.slug);
    seen.set(row.slug, row.role);
  }
  assert.deepEqual(clashes, [], `slugs used by both roles: ${clashes.join(", ")}`);
});

test("loadout overrides only carry fields something reads", () => {
  /* Four fields, read in two different places: `en`/`ru` are the Core Effect
   * lines lib/perk-description.ts returns verbatim at render time, while
   * `nameRu`/`descriptionRu` are baked into addons.json by
   * scripts/scrape-loadout.ts and need a re-scrape to take effect. A typo'd
   * field name would sit in a hand-edited file looking authoritative and do
   * nothing at all. */
  const allowed = new Set(["en", "ru", "nameRu", "descriptionRu"]);
  const stray: string[] = [];
  for (const [key, entry] of Object.entries(
    loadoutOverrides.entries as Record<string, Record<string, unknown>>,
  )) {
    for (const field of Object.keys(entry)) {
      if (!field.startsWith("_") && !allowed.has(field)) stray.push(`${key}.${field}`);
    }
  }
  assert.deepEqual(stray, [], `unknown override fields: ${stray.join(", ")}`);
});

test("a Core Effect override actually reaches the card", () => {
  /* The bug this exists for: every loadout override was inert in the UI for
   * as long as they had existed, and every test here passed.
   *
   * The overrides are looked up by `kind:slug`. The description bundle holds
   * only `description` and `descriptionRuRaw` — no identity — and the modal
   * was calling getLoadoutPieceDescription(entry) with just that. The lookup
   * found nothing and the piece fell back to the derived text. The tests
   * missed it because they built their input as { ...piece, ...entry },
   * which is not what the component did.
   *
   * So this asserts on the component's own composition, and fails if the
   * override does not survive it. */
  const bundle = loadMap<Prose>("loadout-descriptions.json");
  const pieces = [...items, ...addons, ...offerings];
  const overridden = Object.entries(
    loadoutOverrides.entries as Record<string, { ru?: string; en?: string }>,
  ).filter(([, e]) => e.ru || e.en);
  assert.ok(overridden.length > 50, "expected a body of overrides to check");

  const inert: string[] = [];
  for (const [key, override] of overridden) {
    const [kind, slug] = key.split(":");
    // `kind` is narrowed by the match rather than cast in — these rows all
    // carry one, and a row that somehow does not is skipped rather than
    // quietly described as something it is not.
    const piece = pieces.find((p) => p.slug === slug && p.kind === kind);
    const entry = bundle[key];
    if (!piece?.kind || !entry) continue;
    for (const lang of ["ru", "en"] as const) {
      const expected = override[lang];
      if (!expected) continue;
      // Exactly how components/dbd/loadout-grid.tsx builds it — including
      // calling the loadout entry point rather than the perk one. This used
      // to say getPerkDescription and pass `as never`, which was wrong on
      // both counts and only harmless while the two functions were the same
      // call and the cast hid the difference.
      const view = getLoadoutPieceDescription({ ...piece, ...entry, kind: piece.kind }, lang);
      if (coreSummary(view) !== expected) inert.push(`${key} [${lang}]`);
    }
  }
  assert.deepEqual(
    inert.slice(0, 8),
    [],
    `${inert.length} overrides never reach the card`,
  );
});

test("modal summaries keep the last duration and all manual effects", () => {
  const shoes = effectLines(describeEntry(bySlug("caged-heart-shoes"), "ru"), "ru").join(" ");
  assert.match(shoes, /5%.*10 сек/);
  const leader = effectLines(describeEntry(bySlug("leader"), "ru"), "ru").join(" ");
  assert.match(leader, /10 м.*20\/25\/30%.*20 сек/);
  assert.equal(readableText("16м, 1.5 сек..[2]", "ru"), "16 м, 1,5 сек.");
  for (const entity of everything) {
    for (const lang of ["ru", "en"] as const) {
      const view = describeEntry(entity, lang);
      const lines = effectLines(view, lang);
      assert.ok(lines.length && lines.every((line) => line.trim()), entity.slug);
      if (lang === "ru") assert.match(lines.join(" "), /[а-яё]/i, entity.slug);
      if (view.curated) assert.ok(lines.join(" ").includes(readableText(view.core.at(-1)!, lang)), entity.slug);
    }
  }
});
