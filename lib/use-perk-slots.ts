"use client";

import { useCallback, useMemo, useState } from "react";
import { getPerkBySlug, getRandomPerks, getTeachablePerks } from "./perks";
import { playSound } from "./sound";
import type { Perk, PerkRole } from "./types";

/**
 * Layers the player's per-slot choices over a freshly rolled build.
 *
 * Two opposite gestures share one mechanism here. A pin says "never change
 * this"; a single-slot reroll says "change *only* this". Both are
 * slot-keyed rather than sets of slugs, because both are statements about
 * a position: a set would let a pinned perk drift to a different slot on
 * the next roll, which reads as the pin having failed.
 *
 * The property everything here exists to protect is that touching one slot
 * never moves another. That rules out the obvious implementation — drop
 * the fixed slots and deal the rest out in order — because removing a slot
 * from that sequence shunts every later slot along by one, so pinning slot
 * 1 would visibly reroll slots 2-4. Instead each slot takes the roll's
 * perk at its own index and fixed slots overwrite in place, which is
 * inherently position-stable.
 *
 * Lives outside the board component because it is the board's single
 * largest self-contained mechanism and none of it is presentational: it
 * takes a roll and some state, and returns the build to render.
 */
export function usePerkSlots({
  basePerks,
  perkCount,
  role,
  fixedBuild,
  guaranteeTeachables,
  selectedCharacter,
  combinedExcluded,
  favoriteSlugs,
}: {
  /** The raw roll. Deliberately does NOT depend on pins, which is what
   *  makes pinning a no-op on the other slots rather than a reroll. */
  basePerks: Perk[];
  perkCount: number;
  role: PerkRole;
  /** True for a shared or seeded build — fixed by definition, so neither
   *  pins nor rerolls apply and the roll is passed straight through. */
  fixedBuild: boolean;
  guaranteeTeachables: boolean;
  selectedCharacter: string | null;
  combinedExcluded: ReadonlySet<string>;
  favoriteSlugs: ReadonlySet<string>;
}) {
  // Which slot holds which pinned perk, as slot index -> slug. Slot-keyed
  // rather than a flat set of slugs because a pin means "this perk stays
  // *here*" — a set would let a pinned perk drift to a different position
  // on the next roll, which reads as the pin having failed.
  //
  // Deliberately not part of the share URL. A shared link describes a
  // finished build, and the recipient sees exactly those four perks either
  // way; pins only change what *their* next reroll does, which isn't
  // something the sender was expressing. Keeping them out also means every
  // link already in circulation keeps working untouched.
  const [pinnedPerkSlots, setPinnedPerkSlots] = useState<
    Record<number, string>
  >({});

  // Slots the player has rerolled individually, as slot index -> slug.
  // Separate from pins because they mean opposite things: a pin says "never
  // change this", a single-slot reroll says "change *only* this". Cleared by
  // a full regenerate, which supersedes them.
  const [slotOverrides, setSlotOverrides] = useState<Record<number, string>>({});
  // A slot edit can free a displaced card that would otherwise move a
  // neighbour on recomputation. Keep that layout only for this exact draw.
  const [edited, setEdited] = useState<{ draw: Perk[]; cards: Perk[] } | null>(null);

  /** A slot-keyed map is only usable here if the perk it names is still
   *  eligible. Pins and single-slot rerolls both survive in state across
   *  role, perk-count and pool changes so they come back when you switch
   *  away and return — they simply don't apply while they point outside the
   *  current build. `combinedExcluded` is the important one: Battle Royale
   *  retires perks as they're rolled and Manage Pool can remove one
   *  directly, and neither a pin nor a reroll may outrank that, or the
   *  build shows a perk the player just took out of it. */
  const resolveSlotMap = useCallback(
    (map: Record<number, string>) => {
      const out = new Map<number, Perk>();
      for (const [slot, slug] of Object.entries(map)) {
        const i = Number(slot);
        if (i >= perkCount) continue;
        const perk = getPerkBySlug(slug);
        if (!perk || perk.role !== role || combinedExcluded.has(perk.slug))
          continue;
        out.set(i, perk);
      }
      return out;
    },
    [perkCount, role, combinedExcluded],
  );

  /** The build actually shown: the roll from above, with pinned and
   *  individually-rerolled slots layered over it. Shared and seeded builds
   *  skip the whole thing — those are fixed by definition.
   *
   *  The one property everything here exists to protect is that touching
   *  one slot never moves another. That rules out the obvious
   *  implementation (drop the fixed slots, deal the rest out in order):
   *  removing a slot from that sequence shunts every later slot along by
   *  one, so pinning slot 1 would visibly reroll slots 2-4. Instead each
   *  slot takes the roll's perk *at its own index* and fixed slots
   *  overwrite in place, which is inherently position-stable. */
  const perks = useMemo(() => {
    if (fixedBuild || basePerks.length === 0) return basePerks;

    if (edited?.draw === basePerks) return edited.cards;

    const out: (Perk | undefined)[] = new Array(perkCount);
    const claimed = new Set<string>();
    function assign(slot: number, perk: Perk) {
      if (out[slot] || claimed.has(perk.slug)) return;
      out[slot] = perk;
      claimed.add(perk.slug);
    }

    // Pins take priority even if an old override on a different slot
    // becomes eligible again when the count increases.
    for (const [slot, perk] of resolveSlotMap(pinnedPerkSlots)) assign(slot, perk);
    for (const [slot, perk] of resolveSlotMap(slotOverrides)) assign(slot, perk);

    // Pick the winners from every unclaimed card, including those displaced
    // by a pin. In a pool of exactly four there are no spare cards.
    const available = basePerks.filter((p) => !claimed.has(p.slug));
    const character = guaranteeTeachables ? selectedCharacter : null;
    const candidates = character
      ? [...available.filter((p) => p.character === character),
          ...available.filter((p) => p.character !== character)]
      : available;
    const winners = new Set(candidates.slice(0, perkCount - claimed.size));
    const ordered = basePerks.filter((p) => winners.has(p));
    for (let i = 0; i < perkCount; i++) {
      if (winners.has(basePerks[i])) assign(i, basePerks[i]);
    }
    const displaced = ordered.filter((p) => !claimed.has(p.slug));
    for (let i = 0; i < perkCount; i++) {
      if (!out[i] && displaced.length) assign(i, displaced.shift()!);
    }
    return out.filter((p): p is Perk => !!p);
  }, [
    edited,
    slotOverrides,
    basePerks,
    pinnedPerkSlots,
    perkCount,
    resolveSlotMap,
    fixedBuild,
    guaranteeTeachables,
    selectedCharacter,
  ]);

  /** Reroll a visible slot without moving the others, even if its
   *  replacement is in the reserve part of this draw. */
  const rerollSlot = useCallback(
    (slot: number) => {
      if (fixedBuild || !perks[slot]) return;
      if (pinnedPerkSlots[slot] === perks[slot].slug) return;

      // Reserve only visible cards. The hidden tail of the draw can be
      // the entire remaining pool after exclusions or Battle Royale.
      const blocked = new Set(combinedExcluded);
      for (const p of perks) blocked.add(p.slug);

      // With "guarantee teachables" on, rerolling a slot that holds one of
      // the character's perks should hand back another of *their* perks —
      // otherwise the shortcut quietly erodes the guarantee one press at a
      // time. Falls through to the general pool once they're all in the
      // build already, which is the best the guarantee can do.
      const character = guaranteeTeachables ? selectedCharacter : null;
      let replacement: Perk | undefined;
      if (character && perks[slot]?.character === character) {
        const spare = getTeachablePerks(role, character).filter(
          (p) => !blocked.has(p.slug),
        );
        replacement = spare[Math.floor(Math.random() * spare.length)];
      }
      replacement ??= getRandomPerks(
        role,
        1,
        blocked,
        Math.random,
        favoriteSlugs,
      )[0];
      if (!replacement) return; // pool has nothing left to offer

      playSound("deal");
      const cards = [...perks];
      cards[slot] = replacement;
      setEdited({ draw: basePerks, cards });
      const slug = replacement.slug;
      setSlotOverrides((prev) => ({ ...prev, [slot]: slug }));
    },
    [
      fixedBuild,
      pinnedPerkSlots,
      combinedExcluded,
      basePerks,
      perks,
      guaranteeTeachables,
      selectedCharacter,
      role,
      favoriteSlugs,
    ],
  );

  const togglePin = useCallback((slot: number, slug: string) => {
    if (fixedBuild || perks[slot]?.slug !== slug) return;
    const unpin = pinnedPerkSlots[slot] === slug;
    setEdited({ draw: basePerks, cards: perks });
    if (unpin) setSlotOverrides((prev) => ({ ...prev, [slot]: slug }));
    setPinnedPerkSlots((prev) => {
      const next = { ...prev };
      // A dormant pin can refer to this perk at a higher slot count.
      for (const key of Object.keys(next)) {
        if (next[Number(key)] === slug) delete next[Number(key)];
      }
      if (!unpin) next[slot] = slug;
      return next;
    });
  }, [basePerks, fixedBuild, perks, pinnedPerkSlots]);

  const clearSlotOverrides = useCallback(() => {
    setSlotOverrides({});
    setEdited(null);
  }, []);

  return { perks, pinnedPerkSlots, togglePin, rerollSlot, clearSlotOverrides };
}
