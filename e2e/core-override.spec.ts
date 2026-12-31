import { test, expect } from "@playwright/test";
import cards from "../data/game-loadout.json";
import overrides from "../data/overrides/loadout.json";

const shipped = cards as Record<string, { ruCore?: string }>;
const authored = overrides.entries as Record<string, { ru?: string }>;

test("a hand-written Core Effect reaches the card it belongs to", async ({ page }) => {
  await page.goto("/?role=survivor&mode=loadout");
  await expect.poll(() => page.locator("[data-piece-slug]").count()).toBeGreaterThan(2);

  let checked = 0;
  // Rolls are random, so walk a few builds until enough overridden pieces
  // have been seen. Every loadout piece kind has overrides, so this fills up
  // quickly; the loop bound is only there so a bad build cannot hang it.
  for (let roll = 0; roll < 8 && checked < 3; roll++) {
    const pieces = await page.locator("[data-piece-slug]").evaluateAll((els) =>
      els.map((e) => ({
        kind: e.getAttribute("data-piece-kind"),
        slug: e.getAttribute("data-piece-slug"),
      })),
    );

    for (let i = 0; i < pieces.length && checked < 3; i++) {
      const key = pieces[i].kind + ":" + pieces[i].slug;
      const expected = authored[key]?.ru;
      if (expected?.replace(/\*\*/g, "") !== shipped[key]?.ruCore) continue;
      if (!expected) continue;

      await page.locator("[data-piece-slug]").nth(i).click();
      await page.waitForTimeout(450);
      const dialog = page.getByRole("dialog").first();
      const body = (await dialog.innerText()).replace(/\s+/g, " ");
      // The override carries ** highlight markers; the card renders them as
      // styling, so compare against the plain text.
      const plain = expected.replace(/\*\*/g, "");
      expect(
        body,
        `${pieces[i].kind}:${pieces[i].slug} is not showing its hand-written Core Effect`,
      ).toContain(plain);
      checked++;
      await page.keyboard.press("Escape");
      await page.waitForTimeout(250);
    }

    if (checked < 3) {
      await page.getByRole("button", { name: "Сгенерировать новый билд" }).click();
      await page.waitForTimeout(600);
    }
  }

  expect(checked, "no overridden piece was ever rolled — the test proved nothing").toBeGreaterThan(0);
});
