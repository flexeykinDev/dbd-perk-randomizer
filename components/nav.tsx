"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useIsObsMode } from "@/lib/use-obs-mode";
import { ClockLink } from "./clock-link";
import { ThemeToggle } from "./theme-toggle";
import { LanguageToggle } from "./language-toggle";

const HUB_URL = "https://flexeykindev.github.io/Vortex-Hub/";

export function Nav() {
  const t = useT();
  const isObsMode = useIsObsMode();

  if (isObsMode) return null;

  return (
    <header className="fog-nav border-b border-border/60">
      {/* Tighter on a phone. This bar was 137px of an 844px screen — a sixth
          of the first view, for a wordmark and three controls — because the
          padding and the gap were both tuned at desktop width. */}
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-4 py-1.5 sm:gap-3 sm:py-2.5">
        {/* `tap` on both: these are the first two things a thumb reaches for,
            and they measured 20px and 34px tall on a phone. The utility only
            applies under `pointer: coarse`, so the desktop nav is unchanged. */}
        <Link
          href="/"
          className="tap flex items-center gap-2 text-control font-semibold text-foreground"
        >
          <svg width="32" height="36" viewBox="0 0 32 36" aria-hidden fill="currentColor" className="text-accent">
            <path d="M3 32 7 6l5-3-3 15 1 1-3 11zm8 3 4-28 5-6-2 16-2 1-1 13zm9-4 3-24 5-3-1 9-2 2-1 13z"/>
            <path d="m0 12 32 10-3 3L1 15z"/>
          </svg>
          <span className="fog-brand">DBD <b>Randomizer</b></span>
        </Link>
        <div className="flex items-center gap-2">
          <a
            href={HUB_URL}
            className="tap flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-control font-medium text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            {t({ ru: "Vortex Hub", en: "Vortex Hub" })}
          </a>
          <ClockLink />
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </nav>
    </header>
  );
}
