import test from "node:test";
import assert from "node:assert/strict";
import skills from "../data/game-perks.json";
import equipment from "../data/game-loadout.json";
import perks from "../data/perks.json";
import addons from "../data/addons.json";
import items from "../data/items.json";
import offerings from "../data/offerings.json";

test("every inventory key has bilingual game text with resolved values", () => {
  assert.deepEqual(Object.keys(skills).sort(), perks.map(p => p.slug).sort());
  assert.deepEqual(Object.keys(equipment).sort(), [...addons, ...items, ...offerings].map(p => p.kind + ":" + p.slug).sort());
  for (const [key, card] of Object.entries({ ...skills, ...equipment })) {
    assert.match(card.ru, /[а-яё]/i, key);
    assert.match(card.en, /[a-z]/i, key);
    for (const text of Object.values(card)) assert.doesNotMatch(text, /[{}]|@#|<\/?\w/, key);
  }
  assert.match(skills.leader.ruCore, /20 сек/);
});
