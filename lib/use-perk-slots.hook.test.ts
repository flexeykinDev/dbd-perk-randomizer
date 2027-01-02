import { test } from "node:test";
import assert from "node:assert/strict";
import { StrictMode } from "react";
import { act, renderHook } from "@testing-library/react";
import { getPerksByRole, getTeachablePerks } from "./perks";
import { usePerkSlots } from "./use-perk-slots";
import type { Perk } from "./types";

function options(basePerks: Perk[], perkCount = 4) {
  const role = basePerks[0].role;
  const combinedExcluded = new Set(getPerksByRole(role)
    .filter((p) => !basePerks.includes(p)).map((p) => p.slug));
  return {
    basePerks, perkCount, role, combinedExcluded,
    fixedBuild: false, favoriteSlugs: new Set<string>(),
    selectedCharacter: null as string | null, guaranteeTeachables: false,
  };
}

function setup(initialProps: ReturnType<typeof options>) {
  return renderHook(usePerkSlots, { initialProps, wrapper: StrictMode });
}

const survivors = getPerksByRole("survivor");
const killers = getPerksByRole("killer");

test("a five-card pool can replace each slot without moving its neighbours", () => {
  const pool = survivors.slice(0, 5);
  const { result } = setup(options(pool));
  for (const slot of [0, 2, 1, 3, 0]) {
    const expected = [...result.current.perks];
    expected[slot] = pool.find((p) => !expected.includes(p))!;
    act(() => result.current.rerollSlot(slot));
    assert.deepEqual(result.current.perks, expected);
  }
});

test("a pin displacing another card in the last Battle Royale round leaves four distinct perks", () => {
  const [a, b, c, d] = survivors;
  const { result, rerender } = setup(options([a, b, c, d]));
  act(() => result.current.togglePin(0, a.slug));
  rerender(options([b, a, c, d]));
  assert.deepEqual(result.current.perks, [a, b, c, d]);
  act(() => result.current.rerollSlot(1));
  assert.deepEqual(result.current.perks, [a, b, c, d]);
});

test("an inactive pin allows rerolls after role changes or retirement", () => {
  const { result, rerender } = setup(options(survivors.slice(0, 5)));
  act(() => result.current.togglePin(0, survivors[0].slug));
  for (const pool of [killers.slice(0, 5), survivors.slice(1, 6)]) {
    rerender(options(pool));
    act(() => result.current.rerollSlot(0));
    assert.equal(result.current.perks[0], pool[4]);
  }
  rerender(options(survivors.slice(0, 5)));
  assert.equal(result.current.perks[0], survivors[0]);
});

test("repinning at a smaller count cannot duplicate an old pin when all slots return", () => {
  const [a, b, c, d] = survivors;
  const { result, rerender } = setup(options([a, b, c, d]));
  act(() => result.current.togglePin(3, d.slug));
  rerender(options([d, a, b], 2));
  act(() => result.current.togglePin(0, d.slug));
  rerender(options([a, b, c, d]));
  assert.equal(result.current.perks[0], d);
  assert.equal(new Set(result.current.perks).size, 4);
  assert.deepEqual(result.current.pinnedPerkSlots, { 0: d.slug });
});

test("a non-teachable pin leaves room for all three guaranteed teachables", () => {
  const character = survivors.find((p) => getTeachablePerks("survivor", p.character).length === 3)!.character;
  const own = getTeachablePerks("survivor", character);
  const [pin, extra] = survivors.filter((p) => p.character !== character);
  const { result, rerender } = setup(options([pin, ...own]));
  act(() => result.current.togglePin(0, pin.slug));
  rerender({ ...options([...own, extra, pin]), guaranteeTeachables: true, selectedCharacter: character });
  assert.equal(result.current.perks[0], pin);
  assert.deepEqual(new Set(result.current.perks.slice(1)), new Set(own));
});
