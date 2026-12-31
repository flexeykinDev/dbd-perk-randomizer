"use client";

import { useEffect } from "react";
import { MotionConfig } from "framer-motion";
import { VideoEmbed } from "@/components/video-embed";
import { RandomizerBoard } from "@/components/dbd/randomizer-board";
import dynamic from "next/dynamic";
import version from "@/data/game-version.json";
import { perksMeta } from "@/lib/perks";
import { useLanguage, useT } from "@/lib/i18n";
import { useIsObsMode } from "@/lib/use-obs-mode";
import { useIsEmbedMode } from "@/lib/use-embed-mode";
import { useIsStreamMode } from "@/lib/use-stream-mode";
import { registerServiceWorker } from "@/lib/register-sw";
import { printConsoleBranding } from "@/lib/console-branding";
import { currentTrailer } from "@/lib/trailer";

const ObsOverlay = dynamic(() => import("@/components/dbd/obs-overlay").then(m => m.ObsOverlay));
const EmbedView = dynamic(() => import("@/components/dbd/embed-view").then(m => m.EmbedView));
const StreamView = dynamic(() => import("@/components/dbd/stream-view").then(m => m.StreamView));

export function RandomizerContent() {
  const t = useT();
  const { lang } = useLanguage();
  const isObsMode = useIsObsMode();
  const isEmbedMode = useIsEmbedMode();
  const isStreamMode = useIsStreamMode();

  useEffect(() => {
    // Not in an embed. The service worker is for the installed app, and
    // registering it from an iframe on a stranger's page would start
    // caching this origin for a visitor who never came here. The manifest's
    // start_url is "/" and carries no hash, so it was never at risk of
    // pointing at the embed.
    if (!isEmbedMode) registerServiceWorker();
    printConsoleBranding();
  }, [isEmbedMode]);
  const updatedAt = new Date(perksMeta.scrapedAt).toLocaleDateString(
    lang === "ru" ? "ru-RU" : "en-US",
    { year: "numeric", month: "long", day: "numeric" },
  );

  // Resolved per render rather than once at import, so a tab left open
  // across midnight picks up the new chapter's trailer on its next render.
  const trailer = currentTrailer();

  if (isObsMode) return <ObsOverlay />;
  if (isEmbedMode) return <EmbedView />;
  // After the overlay and the embed: those two are what a Browser Source
  // and an iframe load, and neither may ever resolve to a setup page.
  if (isStreamMode) return <StreamView />;

  return (
    /* framer-motion is driven by JS and never sees the CSS media query, so
       the card entrances, the stage reveals and every AnimatePresence in the
       app would keep springing. `reducedMotion="user"` makes the library
       honour the system preference everywhere at once — the alternative was
       a useReducedMotion call in each of a dozen components, which is a rule
       somebody forgets on the thirteenth. */
    <MotionConfig reducedMotion="user">
    <div className="dbd-home mx-auto flex max-w-4xl flex-col items-center text-center">
      <div className="mb-5 mt-3 flex w-full items-end justify-between text-left sm:mt-8 sm:mb-8">
        <div>
          <div className="text-[11px] font-semibold tracking-[.22em] text-muted uppercase">Dead by Daylight</div>
          <h1 className="mt-1 text-[clamp(1.7rem,5vw,2.7rem)] leading-tight font-bold tracking-tight">
            {t({ ru: "Случайный билд", en: "Random build" })}
          </h1>
        </div>
        <a href="https://dbd.tricky.lol/api/versions" target="_blank" rel="noreferrer"
          className="mb-1 text-xs text-muted hover:underline" title={updatedAt}>
          {t({ ru: "Патч", en: "Patch" })} {version}
        </a>
      </div>
      <RandomizerBoard />

      {/* Below the board, not above it.
       *
       * The trailer is a 16:9 block that filled the first screen, and it put
       * the build and the Generate button underneath it: measured, the cards
       * started at 841px and Generate at 1115px, so on a 1366x768 laptop you
       * landed on this page and could see neither. The one thing people come
       * here to do was never on screen.
       *
       * It is still here, still collapsible, still remembers being hidden —
       * it just comes after the thing the page is for. */}
      <details className="mt-8 w-full border-t border-border pt-4">
        <summary className="cursor-pointer text-control text-muted">{t({ru:"Трейлер и данные",en:"Trailer and sources"})}</summary>
        <a href={perksMeta.sourceUrl} className="my-4 block text-meta text-muted underline">DBD Wiki · {updatedAt}</a>
        {/* Picked by date, so release morning swaps it with no deploy. */}
        <VideoEmbed src={trailer.embedUrl} title={trailer.title} />
      </details>
    </div>
    </MotionConfig>
  );
}
