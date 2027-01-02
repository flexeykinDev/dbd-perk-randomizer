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

test("perk briefs preserve each numeric value and tier sequence", () => {
  const values = (text: string) => new Set(text.replaceAll(",", ".").match(/\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)*/g));
  for (const [slug, entry] of Object.entries(skills)) {
    for (const lang of ["ru", "en"] as const) {
      const brief = lang === "ru" ? entry.ruCore : entry.enCore;
      assert.ok(brief.trim(), slug);
      assert.deepEqual(values(brief), values(entry[lang]), slug + " " + lang);
    }
  }
});

function quantities(text: string) {
  const pattern = /(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)*)(?:-|\s*)(%|сек\p{L}*|seconds?|s|метр\p{L}*|metres?|meters?|м|m)(?!\p{L})/giu;
  return new Set(Array.from(text.replace(/ (?:и|или) более метр/g, " метр").replaceAll(",", ".").matchAll(pattern), ([, value, unit]) =>
    value + (unit === "%" ? "%" : /^[sс]/i.test(unit) ? "s" : "m")));
}

test("perk summaries agree on units across languages", () => {
  for (const [slug, card] of Object.entries(skills)) {
    assert.deepEqual(quantities(card.ruCore), quantities(card.enCore), slug);
    assert.deepEqual(quantities(card.ru), quantities(card.en), slug + " full");
  }
  assert.equal(skills["cull-the-weak"].ru.match(/на 33% быстрее/g)?.length, 2);
});

test("perk descriptions retain conditions and usable button labels", () => {
  for (const [slug, card] of Object.entries(skills)) {
    assert.doesNotMatch(card.ru, /кнопка активной способности|нажмите использовать предмет/i, slug);
  }
  assert.match(skills.hyperfocus.ruCore, /лечения или ремонта/);
  assert.match(skills.hyperfocus.enCore, /healing or repairs/);
  assert.doesNotMatch(skills["dark-arrogance"].ru, /промаха/);
  assert.match(skills["mad-grit"].ru, /сокращается на 100%/);
});

test("add-on briefs agree across languages on numerical values", () => {
  const values = (s: string) => new Set(s.replaceAll(",", ".").match(/\d+(?:\.\d+)?/g));
  for (const [slug, item] of Object.entries(equipment)) {
    if (!slug.startsWith("addon:")) continue;
    assert.ok("ruCore" in item && typeof item.ruCore === "string" && item.ruCore.trim(), slug);
    assert.ok("enCore" in item && typeof item.enCore === "string" && item.enCore.trim(), slug);
    const ru = item.ruCore;
    const en = item.enCore;
    assert.deepEqual(values(ru), values(en), slug);
    assert.deepEqual(quantities(ru), quantities(en), slug);
    // Both formulations express the same final radius relative to the base.
    const fullEn = slug === "addon:order-of-inquisition"
      ? item.en.replace("50% larger", "150% of the normal radius")
      : item.en;
    assert.deepEqual(quantities(item.ru), quantities(fullEn), slug + " full");
    for (const text of Object.values(item)) {
      assert.doesNotMatch(text, /tokensThird|markedWhenever|жетонаТретье|%Increases/, slug);
    }
  }
  assert.match(equipment["addon:order-of-inquisition"].ruCore, /Священного света/);
  assert.match(equipment["addon:order-of-inquisition"].enCore, /Divine Light/);
});

test("add-on summaries retain exceptions and trigger conditions", () => {
  assert.match(equipment["addon:burning-man-painting"].ruCore, /При промахе/);
  assert.match(equipment["addon:sheep-block"].ruCore, /Увеличивает время перезарядки/);
  assert.match(equipment["addon:face-mask"].ruCore, /видит ауры коробок Пилы/);
  assert.match(equipment["addon:iridescent-button"].ruCore, /нельзя ослепить/);
  assert.match(equipment["addon:julie-s-mix-tape"].ruCore, /после оглушения шкала силы/);
  assert.match(equipment["addon:punctured-eyeball"].ruCore, /раненый.*ослабленный.*галлюцинацию/i);
});
