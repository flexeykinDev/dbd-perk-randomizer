import { test, expect } from "@playwright/test";

test("the OBS entrance preview follows hover and replays the selected animation on demand", async ({ page }) => {
  await page.goto("/?role=killer");
  await expect(page.locator("[data-perk-card]")).toHaveCount(4);
  await page.getByRole("button", { name: /Оверлей OBS/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  const preview = page.getByTestId("entrance-preview");
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute("data-entrance", "rise");

  await page.getByTestId("obs-entrance-flip").hover();
  await expect(preview).toHaveAttribute("data-entrance", "flip");

  await page.getByTestId("obs-entrance-flip").click();
  const cards = preview.locator("span[class*='rounded-md']");
  await expect(cards).toHaveCount(3);
  await page.waitForTimeout(1300);
  await preview.getByRole("button", { name: "Повторить" }).click();
  await expect(preview).toHaveAttribute("data-entrance", "flip");
  let moved = false;
  for (let i = 0; i < 40 && !moved; i++) {
    const transforms = await cards.evaluateAll((els) =>
      els.map((el) => getComputedStyle(el as HTMLElement).transform),
    );
    if (transforms.some((tr) => tr !== "none" && tr !== "matrix(1, 0, 0, 1, 0, 0)")) moved = true;
    await page.waitForTimeout(60);
  }
  expect(moved, "the preview never animated — it is a static row of squares").toBe(true);
});
