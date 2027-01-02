"use client";

import { useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Copy, Users, Dices, Info, Lock, LockOpen, X } from "lucide-react";
import type { Perk } from "@/lib/types";
import { withBasePath } from "@/lib/asset-path";
import { isKeyboardFocused } from "@/lib/focus";
import { isNewPerk, getCharacterPortrait } from "@/lib/perks";
import { ROLE_COLOR } from "@/lib/role-color";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { getCharacterName } from "@/lib/character-name";
import { useDescription } from "@/lib/descriptions";
import { useModal } from "@/lib/use-modal";
import { wrongDataUrl } from "@/lib/repo";
import { EffectPanel } from "./effect-panel";
import { entranceFor, type CardEntrance } from "./card-entrance";
import {
  CORNER_BUTTON,
  CORNER_BUTTON_BASE,
  CORNER_BUTTON_IDLE,
} from "./card-affordance";


/* The reroll button carries its keyboard digit, so it is a pill on pointer
   devices rather than a circle. Back to a plain circle under
   `pointer: coarse`: a phone has no number row, so the digit would be a
   label for something the visitor cannot do. */
const REROLL_BUTTON = cn(
  CORNER_BUTTON_BASE,
  CORNER_BUTTON_IDLE,
  "w-auto min-w-6 gap-0.5 px-1.5 pointer-coarse:w-10 pointer-coarse:min-w-10 pointer-coarse:gap-0 pointer-coarse:px-0",
);

export function PerkGrid({
  perks,
  language,
  loading = false,
  emptyMessage,
  onCopy,
  pinnedSlots,
  onTogglePin,
  onRerollSlot,
  entrance = "classic",
}: {
  perks: Perk[];
  language: "en" | "ru";
  loading?: boolean;
  emptyMessage?: string;
  onCopy: (perk: Perk) => void;
  /** Slot index -> pinned slug. Omitted where pinning doesn't apply (a
   *  shared or seeded build), which also hides the padlocks. */
  pinnedSlots?: Record<number, string>;
  onTogglePin?: (slot: number, slug: string) => void;
  onRerollSlot?: (slot: number) => void;
  /** How a card arrives — see card-entrance.ts. The three grid skins differ
   *  in this and in nothing else. */
  entrance?: CardEntrance;
}) {
  const reduced = useReducedMotion();
  const t = useT();
  const [detailPerk, setDetailPerk] = useState<Perk | null>(null);

  if (loading) {
    return (
      <div className="fog-cards grid min-h-[220px] w-full max-w-4xl grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="aspect-square animate-pulse rounded-2xl border border-border bg-surface"
          />
        ))}
      </div>
    );
  }

  if (perks.length === 0) {
    return (
      <div className="flex min-h-[220px] w-full max-w-md items-center justify-center rounded-2xl border border-dashed border-border p-6 text-center text-meta text-muted">
        {emptyMessage ?? t({ ru: "Пусто", en: "Nothing here" })}
      </div>
    );
  }

  return (
    <>
      {/* w-full max-w-4xl (not just content-sized) — the parent's flex
          `items-center` shrinks a bare grid down to exactly 4 cards' natural
          width, leaving most of the page as empty margin on anything wider
          than a phone (measured ~130px cards on a 1280px-wide viewport).
          Letting the grid claim real width and scaling the card art with it
          (see the icon's responsive size-* below) is what actually uses the
          space instead of just centering a small island in it. */}
      <div className="fog-cards grid min-h-[220px] w-full max-w-4xl grid-cols-2 gap-4 sm:grid-cols-4">
        <AnimatePresence mode="popLayout">
          {perks.map((perk, index) => {
            const roleColor = ROLE_COLOR[perk.role];
            const face = getCharacterPortrait(perk.character);
            const isPinned = pinnedSlots?.[index] === perk.slug;
            return (
              <motion.div
                key={perk.slug}
                // Which of the three entrances this skin uses — see
                // card-entrance.ts. Everything else about the card is shared,
                // which is the point: a skin here is how the build arrives,
                // never what the card is.
                {...entranceFor(reduced ? "minimal" : entrance, index)}
                role="button"
                tabIndex={0}
                // Marks the card itself for the e2e suite, which has to tell
                // the live build apart from the outgoing cards AnimatePresence
                // keeps mounted through their exit transition.
                data-perk-card="1"
                data-entrance={entrance}
                data-slot={index}
                onClick={() => setDetailPerk(perk)}
                onKeyDown={(e) => {
                  // Only when the card was reached by keyboard. Clicked, it
                  // keeps focus afterwards, and this handler was then eating
                  // every Space the player meant as a reroll and reopening
                  // the description instead. See lib/focus.ts.
                  if (!isKeyboardFocused(e.currentTarget)) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setDetailPerk(perk);
                  }
                }}
                aria-label={t({ ru: "Описание:", en: "Description:" }) + " " + perk.name[language]}
                className={cn(
                  /* Depth, not decoration.

                     Four of these are the largest thing on the board and they
                     sat perfectly flat on the page, which is why the board read
                     as a utility rather than as a result. A shadow gives them a
                     surface to sit on; hovering deepens it and lifts the card
                     a single pixel, which is enough to say "this one responds"
                     without anything moving that a neighbour would notice.

                     Shadow and translate are not layout, so none of this
                     touches the grid height the whole page's stability now
                     depends on — verified at 220px desktop and 354px phone,
                     constant across rolls. No glow and no glass: the shadow is
                     black at low alpha, which is what a dark surface actually
                     does. */
                  "group relative flex cursor-pointer flex-col items-center gap-2 rounded-2xl border bg-surface p-3 text-center shadow-sm shadow-black/25 transition-[background-color,border-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-px hover:bg-surface-hover hover:shadow-lg hover:shadow-black/35 focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none",
                  /* The card's edge carries the role instead of the neutral
                     border every other surface uses. Four of these in a row
                     is the largest thing on the board, so it is the cheapest
                     place to say which side you are playing — and it costs
                     no layout, only a border colour. */
                  roleColor.edge,
                  roleColor.hoverBorder,
                  /* A pinned card is marked on the CARD, not only by the
                     padlock in its corner.
                     
                     The padlock is 24px in a corner and, as the comment on it
                     says, was "the only thing on screen saying why this slot
                     stopped changing when you rerolled". That is a lot to ask
                     of one small icon: the question a player has after
                     hitting Generate is "which ones did I hold?", and
                     answering it meant reading four corners. A role-coloured
                     edge answers it across the whole row at a glance.
                     
                     Role colour rather than the site accent, because that is
                     already this card's colour vocabulary — the same tokens
                     its hover border and glow use.
                     
                     A RING, not a border colour. Hover already tints the
                     border, so colouring the border here made a pinned card
                     and a hovered one look the same; a ring sits outside the
                     border and is a different property, so the two states
                     stay legible together. Not merged through tailwind-merge
                     either — cn is a plain join, so two classes setting the
                     same property would resolve by stylesheet order rather
                     than by intent. */
                  isPinned && cn("ring-2", roleColor.ring),
                )}
              >
                <span className="fog-index" aria-hidden>{String(index + 1).padStart(2, "0")}</span>
                {isNewPerk(perk) && (
                  <span
                    className={cn(
                      "absolute -top-2 -left-2 z-10 rounded-full px-2 py-0.5 text-micro font-bold text-background shadow",
                      perk.role === "survivor" ? "bg-role-survivor" : "bg-role-killer",
                    )}
                  >
                    {t({ ru: "НОВОЕ", en: "NEW" })}
                  </span>
                )}

                {/* Per-card controls, grouped in one row rather than three
                    separately-positioned buttons so they can't drift into
                    each other as the card resizes. */}
                <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1">
                  {onRerollSlot && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRerollSlot(index);
                      }}
                      disabled={isPinned}
                      // The digit used to live only here, in a tooltip on a
                      // button that is itself only revealed on hover: you
                      // had to hover the card, wait for the button to fade
                      // in, hover the button, then wait out the browser's
                      // own tooltip delay. Four steps to discover a
                      // shortcut, which in practice means nobody did. It is
                      // drawn in the button now; this stays for the longer
                      // phrasing, since a bare "1" reads as a count as
                      // easily as a key.
                      title={t({
                        ru: `Перебросить этот перк — клавиша ${index + 1}`,
                        en: `Reroll this perk — press ${index + 1}`,
                      })}
                      aria-label={t({
                        ru: "Перебросить этот перк",
                        en: "Reroll this perk",
                      })}
                      className={REROLL_BUTTON}
                    >
                      <Dices className="size-3.5 shrink-0" />
                      {/* aria-hidden: the button is already named, and a
                          screen reader announcing "Reroll this perk 1"
                          would sound like a count. */}
                      <span
                        aria-hidden
                        className="text-micro leading-none font-semibold tabular-nums pointer-coarse:hidden"
                      >
                        {index + 1}
                      </span>
                    </button>
                  )}

                  {onTogglePin && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePin(index, perk.slug);
                      }}
                      aria-pressed={isPinned}
                      aria-label={
                        isPinned
                          ? t({ ru: "Открепить перк", en: "Unpin perk" })
                          : t({ ru: "Закрепить перк", en: "Pin perk" })
                      }
                      className={cn(
                        CORNER_BUTTON_BASE,
                        // A pinned slot keeps its padlock visible at all
                        // times — it isn't a hover affordance like the info
                        // button, it's the only thing on screen saying why
                        // this slot stopped changing when you rerolled.
                        isPinned
                          ? "bg-accent text-accent-foreground opacity-100"
                          : CORNER_BUTTON_IDLE,
                      )}
                    >
                      {isPinned ? (
                        <Lock className="size-3.5" />
                      ) : (
                        <LockOpen className="size-3.5" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDetailPerk(perk);
                    }}
                    aria-label={
                      t({ ru: "Описание:", en: "Description:" }) + " " + perk.name[language]
                    }
                    className={CORNER_BUTTON}
                  >
                    <Info className="size-3.5" />
                  </button>

                  {/* Copy, which used to be a full-width labelled button at
                      the foot of the card. The word appeared five times in
                      one view — four cards plus "Copy full build" — and each
                      card spent about a third of its height saying it.

                      stopPropagation is load-bearing and was on the old
                      button too: the card body opens the description, and
                      without this, copying would open it as well. See
                      lib/focus.ts for why that distinction is delicate.

                      Named after the perk rather than just "Copy": four
                      buttons on screen all announcing "Copy" tell a screen
                      reader nothing about which one. Same shape the Info
                      button beside it already uses. */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCopy(perk);
                    }}
                    aria-label={
                      t({ ru: "Копировать:", en: "Copy:" }) + " " + perk.name[language]
                    }
                    className={CORNER_BUTTON}
                  >
                    <Copy className="size-3.5" />
                  </button>
                </div>

                {/* eslint-disable-next-line @next/next/no-img-element -- next/image ignores basePath for unoptimized runtime src, see lib/asset-path.ts */}
                <img
                  src={withBasePath(perk.icon)}
                  alt={perk.name[language]}
                  width={112}
                  height={112}
                  className="size-24 rounded-xl icon-art object-cover transition-transform group-hover:scale-105 sm:size-28 lg:size-32"
                />
                {/* Two lines' worth of room, whether the name needs it or not.

                    On a phone the grid is two columns and a long name wraps:
                    measured on a Pixel 7, the grid is 315px when every name
                    fits one line and 335px when any one of the four does not.
                    That 20px moved every control below the build — Generate,
                    the whole export row, Pool stats, the trailer — on roughly
                    half of all rolls, which is the "everything jumps" that the
                    theme line was only part of.

                    This was scoped to below `sm` at first, on the grounds that
                    the grid's own min-h-[220px] absorbed the difference higher
                    up. It does, until it does not: that 220 is a fixed pixel
                    value while everything inside the card is rem, so at the
                    2560 breakpoint's 20px root the content is already 226px
                    and the slack is gone. Measured there, a wrapped name took
                    the grid from 226 to 251 and moved ten elements down the
                    page. Reserving the line everywhere is one rule instead of
                    a rule plus an exception that silently expires.
                
                    2.4375rem rather than the tidier `2lh`: rem scales with the
                    root font, which is exactly how the large-screen steps in
                    globals.css make everything else bigger, and it needs no
                    opinion about which browsers have shipped `lh`. Measured,
                    the two agree — 39px at a 16px root, 49px at 2560's 20px
                    one. */}
                <span className="fog-perk-name">
                  {perk.name[language]}
                </span>
                <span className="fog-origin">
                  {face ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={withBasePath(face)} className="character-face" alt="" />
                  ) : <Users className="size-4 shrink-0" aria-hidden />}
                  {getCharacterName(perk.character, language)}
                </span>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <PerkDetailModal
        perk={detailPerk}
        language={language}
        onCopy={onCopy}
        onClose={() => setDetailPerk(null)}
      />
    </>
  );
}

/** Exported so the canvas presentations can open the same description a
 *  grid card opens — a stage must not come with a lesser perk modal of
 *  its own. */
export function PerkDetailModal({
  perk,
  language,
  onCopy,
  onClose,
}: {
  perk: Perk | null;
  language: "en" | "ru";
  onCopy: (perk: Perk) => void;
  onClose: () => void;
}) {
  const t = useT();
  const portrait = perk && getCharacterPortrait(perk.character);
  const roleColor = perk ? ROLE_COLOR[perk.role] : null;
  const { attachCard, dialogProps } = useModal({
    open: perk !== null,
    onClose,
    label: perk ? perk.name[language] : undefined,
  });

  return (
    <AnimatePresence>
      {perk && roleColor && (
        <motion.div
          initial={{ opacity: 0, pointerEvents: "none" }}
          animate={{ opacity: 1, pointerEvents: "auto" }}
          exit={{ opacity: 0, pointerEvents: "none" }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
            ref={attachCard}
            {...dialogProps}
            className="modal-card detail-card flex w-full flex-col overflow-hidden border border-border bg-surface text-left shadow-2xl"
          >
            <div className="detail-heading relative shrink-0">
              <button
                type="button"
                onClick={onClose}
                aria-label={t({ ru: "Закрыть", en: "Close" })}
                className="absolute top-2 right-2 flex size-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
              >
                <X className="size-5" />
              </button>

              <div className="flex items-center gap-3 pr-9">
                <span className="shrink-0 rounded-lg bg-background/70">
                  {/* eslint-disable-next-line @next/next/no-img-element -- next/image ignores basePath for unoptimized runtime src, see lib/asset-path.ts */}
                  <img
                    src={withBasePath(perk.icon)}
                    alt={perk.name[language]}
                    width={56}
                    height={56}
                    className="size-12 icon-art object-cover sm:size-14"
                  />
                </span>
                <div>
                  <p className="text-lg leading-tight font-semibold tracking-tight text-foreground">
                    {perk.name[language]}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-meta">
                    <span className={cn("font-medium", roleColor.text)}>
                      {perk.role === "survivor"
                        ? t({ ru: "Выживший", en: "Survivor" })
                        : t({ ru: "Убийца", en: "Killer" })}
                    </span>
                    <span className="flex items-center gap-1.5 text-muted">
                      {portrait && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={withBasePath(portrait)} className="character-face" alt={t({ru:"Персонаж",en:"Character"})} />
                      )}
                      {getCharacterName(perk.character, language)}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            <div className="modal-scroll min-h-0 flex-1">
              <PerkDescriptionPanel key={perk.slug} perk={perk} language={language} />
              {/* Bottom breathing room lives on the scroll region, not as a
                  margin on the last child — a margin there collapses out of
                  the scroll height and the final line sits flush against
                  the action row. */}
              <div className="h-6" aria-hidden />
            </div>

            {/* Stays put while the body scrolls: on a short screen this is
                the one control that must never be the thing scrolled off. */}
            <div className="detail-actions flex shrink-0 flex-wrap items-center justify-between border-t border-border">
              <button
                type="button"
                onClick={() => onCopy(perk)}
                className="flex min-h-10 items-center gap-2 text-control font-medium text-foreground hover:underline"
              >
                <Copy className="size-3.5" />
                {t({ ru: "Копировать", en: "Copy" })}
              </button>
              {/* The only route from a wrong number to the form that fixes
                  it. It belongs here rather than in the footer because this
                  is where the error is seen: the reporter is already looking
                  at the perk, and arrives at a form with its name filled in.
                  Quiet on purpose — it is the rarest thing in this card and
                  must not compete with Copy. */}
              <a
                href={wrongDataUrl(perk.name[language])}
                target="_blank"
                rel="noreferrer"
                className="block py-2 text-xs text-muted underline decoration-dotted underline-offset-4 transition-colors hover:text-foreground"
              >
                {t({ ru: "Сообщить об ошибке", en: "Report an error" })}
              </a>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Holds the modal's height steady for the moment before the description
 *  bundle lands, so the card doesn't jump once text arrives. Shared by the
 *  perk and loadout panels via their own copies — they render different
 *  shapes around it but want the same placeholder. */
export function DescriptionSkeleton() {
  return (
    <div className="mt-4 space-y-2" aria-hidden>
      <div className="h-6 w-40 animate-pulse rounded-full bg-surface" />
      <div className="h-3.5 w-full animate-pulse rounded bg-surface" />
      <div className="h-3.5 w-11/12 animate-pulse rounded bg-surface" />
      <div className="h-3.5 w-4/6 animate-pulse rounded bg-surface" />
    </div>
  );
}

/** Mirrors the game's own "core effect vs full text" description toggle.
 *  Keyed by perk.slug from the caller so switching perks resets the tab. */
function PerkDescriptionPanel({
  perk,
  language,
}: {
  perk: Perk;
  language: "en" | "ru";
}) {
  const entry = useDescription("perks", perk.slug);

  if (!entry) return <DescriptionSkeleton />;
  return <EffectPanel text={entry[language]} role={perk.role} language={language} core={language === "ru" ? entry.ruCore : entry.enCore} />;
}
