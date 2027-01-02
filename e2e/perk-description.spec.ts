import { expect, test } from "@playwright/test";
import descriptions from "../data/game-perks.json";
import { perks } from "./perk-data";

// This perk has six item-specific effects. The last must remain reachable
// between the sticky tabs and the fixed action row on a short screen.
const slug = "best-gift-ever";
const entry = descriptions[slug];
const perk = perks.find((p) => p.slug === slug)!;

for (const language of ["ru", "en"] as const) {
  for (const viewport of [{ width: 320, height: 568 }, { width: 1280, height: 800 }]) {
    test(`perk summary and full text in ${language} at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript((lang) => localStorage.setItem("dbd-randomizer:language", lang), language);
      await page.goto(`/?role=survivor&mode=perks&perks=${slug}`);
      await page.locator("[data-perk-card]").filter({ hasText: perk.name[language] }).click();

      const dialog = page.getByRole("dialog");
      const body = dialog.locator(".modal-scroll");
      const brief = dialog.getByRole("button", { name: language === "ru" ? "Кратко" : "Core Effect" });
      const full = dialog.getByRole("button", { name: language === "ru" ? "Подробно" : "Full Text" });
      const summary = entry[language === "ru" ? "ruCore" : "enCore"].split("\n");

      async function checkLayout() {
        await expect.poll(() => body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await expect(dialog).toBeInViewport({ ratio: 0.99 });
      }

      await expect(brief).toHaveAttribute("aria-pressed", "true");
      await expect(body.locator("p")).toHaveText(summary);
      await checkLayout();
      await full.click();
      await expect(full).toHaveAttribute("aria-pressed", "true");
      await expect(body.locator("p")).toHaveText(entry[language]);
      await checkLayout();
      await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await expect.poll(() => body.evaluate((el) =>
        el.querySelector("p")!.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom,
      )).toBeLessThanOrEqual(1);
      await expect(brief).toBeInViewport();
      await brief.click();
      await expect(body.locator("p")).toHaveText(summary);
      await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBe(0);
    });
  }
}
