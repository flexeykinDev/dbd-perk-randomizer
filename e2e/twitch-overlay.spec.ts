import { expect, test, type WebSocketRoute } from "@playwright/test";

test("a replayed Twitch message after reconnect leaves the board and OBS in sync", async ({ page, context }) => {
  const joins: WebSocketRoute[] = [];
  let replies = 0;
  // Keep the entire IRC session inside Playwright. No channel is contacted.
  await context.routeWebSocket(/irc-ws\.chat\.twitch\.tv/, socket => {
    socket.onMessage(line => {
      if (line === "JOIN #local_test") joins.push(socket);
      if (line === "PONG :tmi.twitch.tv") replies++;
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem("dbd-randomizer:twitch-channel", "local_test");
    localStorage.setItem("dbd-randomizer:twitch-enabled", "1");
    // The reconnect delay outlasts this cooldown, so only the ID can suppress replay.
    localStorage.setItem("dbd-randomizer:twitch-cooldown-sec", "1");
  });
  await page.goto("/?role=survivor&mode=perks");
  const board = page.locator('[data-perk-card] img[src*="/perks/"]');
  const names = () => board.evaluateAll(images => images.map(img => img.getAttribute("alt")));
  await expect(board).toHaveCount(4);
  await expect.poll(() => joins.length).toBe(1);
  const before = await names();
  const overlay = await context.newPage();
  await overlay.goto("/?obs=1");
  const shown = () => overlay.locator('img[src*="/perks/"]').evaluateAll(
    images => images.map(img => img.getAttribute("alt")),
  );
  await expect.poll(shown).toEqual(before);
  const command = "@id=one :viewer!viewer@host PRIVMSG #local_test :!reroll";
  joins[0].send(command);
  await expect.poll(shown).not.toEqual(before);
  await expect(board).toHaveCount(4);
  const rolled = await names();
  expect(rolled).not.toEqual(before);
  await expect.poll(shown).toEqual(rolled);

  joins[0].send(":tmi.twitch.tv RECONNECT");
  await expect.poll(() => joins.length, { timeout: 10000 }).toBe(2);
  joins[1].send(command + "\r\nPING :tmi.twitch.tv");
  await expect.poll(() => replies).toBe(1);
  expect(await names()).toEqual(rolled);
  expect(await shown()).toEqual(rolled);
  joins[1].send(command.replace("id=one", "id=two"));
  await expect.poll(names).not.toEqual(rolled);
  await expect(board).toHaveCount(4);
  await expect.poll(shown).toEqual(await names());
});
