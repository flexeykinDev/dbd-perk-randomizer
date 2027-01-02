import { test } from "node:test";
import assert from "node:assert/strict";
import { act, renderHook } from "@testing-library/react";
import { useTwitchSettings, type TwitchSettings } from "./use-twitch-settings";

const interruptions: Record<string, (settings: TwitchSettings) => void> = {
  disconnect: (settings) => settings.setEnabled(false),
  "channel switch": (settings) => settings.setChannel("another"),
  "vote toggle off": (settings) => settings.setVoteEnabled(false),
};

for (const [name, interrupt] of Object.entries(interruptions)) {
  test(`${name} cancels the current chat vote without rerolling`, (t) => {
    localStorage.clear();
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const original = globalThis.WebSocket;
    const sockets: Socket[] = [];
    class Socket {
      constructor() { sockets.push(this); }
      onmessage!: (event: { data: string }) => void;
      close() {}
    }
    globalThis.WebSocket = Socket as unknown as typeof WebSocket;
    t.after(() => {
      globalThis.WebSocket = original;
      localStorage.clear();
    });
    const onVoteEnd = t.mock.fn();
    const props = { mounted: true, onVoteEnd, onReroll: () => {}, onPaste: () => {} };
    const { result, unmount } = renderHook(() => useTwitchSettings(props));
    t.after(unmount);
    act(() => {
      result.current.setChannel("local");
      result.current.setEnabled(true);
      result.current.setVoteEnabled(true);
    });
    act(() => sockets[0].onmessage({
      data: "@mod=1 :mod!mod@host PRIVMSG #local :!vote\r\n:viewer!viewer@host PRIVMSG #local :1",
    }));
    assert.equal(result.current.vote.ballots.size, 1);
    act(() => interrupt(result.current));
    assert.equal(result.current.vote.endsAt, 0);
    act(() => t.mock.timers.tick(60_000));
    assert.equal(onVoteEnd.mock.callCount(), 0);
  });
}
