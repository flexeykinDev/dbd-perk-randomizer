"use client";

// The dialog itself: chrome, three tabs, and the wiring between them.
//
// It used to be all of that *plus* every appearance dial, the drag maths,
// the Twitch form, and the build constructor — around 1,500 lines with two
// dozen useState calls before the first line of markup. The tabs were
// already the seam; this just follows it. State that belongs to one tab now
// lives in a hook next to it (lib/use-obs-overlay-options.ts,
// lib/use-build-constructor.ts), and what's left here is the part that is
// genuinely about the modal: which tab is showing, and which props reach
// which panel.
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Copy, ExternalLink, Maximize2, MonitorPlay, X } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/cn";
import { useT, type Lang } from "@/lib/i18n";
import { getCharacterPortrait } from "@/lib/perks";
import type { LoadoutPiece, Perk, PerkRole, PieceVisibility } from "@/lib/types";
import { pasteCommandFor, useBuildConstructor } from "@/lib/use-build-constructor";
import { useCopyFeedback } from "@/lib/use-copy-feedback";
import { track } from "@/lib/track";
import { useObsPublishStatus, type ObsPublishState } from "@/lib/use-obs-mode";
import { useModal } from "@/lib/use-modal";
import { previewPiecesFor, useObsOverlayOptions } from "@/lib/use-obs-overlay-options";
import type { TwitchSettings } from "@/lib/use-twitch-settings";
import type { ObsHold } from "@/lib/use-obs-hold";
import { ObsAppearancePanel } from "./obs-appearance-panel";
import { ObsConstructorPanel } from "./obs-constructor-panel";
import { ObsHoldControl } from "./obs-hold-control";
import { ObsLayoutBookmarks } from "./obs-layout-bookmarks";
import { ObsPreviewCanvas } from "./obs-preview-canvas";
import { ObsTwitchPanel } from "./obs-twitch-panel";

export type { PieceVisibility };

/** Same dot vocabulary as the Twitch panel, for the Firebase link that
 *  feeds OBS's own browser profile. */
const PUBLISH_STATE_DOT: Record<ObsPublishState, string> = {
  off: "bg-muted",
  syncing: "bg-status-pending animate-pulse",
  synced: "bg-status-ok",
  error: "bg-red-500",
};

const PUBLISH_STATE_LABEL: Record<ObsPublishState, { ru: string; en: string }> = {
  off: { ru: "Ожидание первого билда", en: "Waiting for the first build" },
  syncing: { ru: "Отправка…", en: "Sending…" },
  synced: { ru: "Оверлей получает билды", en: "Overlay is receiving builds" },
  error: {
    ru: "Не доходит до оверлея в OBS",
    en: "Not reaching the overlay in OBS",
  },
};

/** "5 s ago" / "2 min ago" — deliberately coarse. The exact second doesn't
 *  matter; what matters mid-stream is whether this says seconds or minutes. */
function formatAgo(timestamp: number, lang: Lang): string {
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 60) return lang === "ru" ? `${seconds} с назад` : `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return lang === "ru" ? `${minutes} мин назад` : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return lang === "ru" ? `${hours} ч назад` : `${hours}h ago`;
}

type PanelTab = "overlay" | "twitch" | "constructor";

export function ObsOverlayModal({
  open,
  onClose,
  perks,
  mode,
  loadoutPieces,
  language,
  role,
  character,
  pieceVisibility,
  onPieceVisibilityChange,
  twitch,
  hold,
  presentation = "dialog",
}: {
  open: boolean;
  onClose: () => void;
  perks: Perk[];
  /** Which build the live preview should mirror — matches whatever's being
   *  published to the overlay (see randomizer-board.tsx's publish effect),
   *  so the preview never shows something the real overlay wouldn't. */
  mode: "perks" | "loadout" | "all";
  loadoutPieces: LoadoutPiece[];
  language: Lang;
  role: PerkRole;
  /** The build's character, if one is known — see randomizer-board.tsx's
   *  `shareCharacter`. Drives the draggable portrait badge. */
  character?: string | null;
  pieceVisibility: PieceVisibility;
  onPieceVisibilityChange: (kind: keyof PieceVisibility, value: boolean) => void;
  /** The whole settings object from useTwitchSettings, rather than its
   *  eighteen fields as eighteen props. */
  twitch: TwitchSettings;
  /** Owned by the board, because the publish effect it gates lives there. */
  hold: ObsHold;
  /** "dialog" is the board's way in: a card over a dimmed page, dismissed
   *  with Escape. "page" is #/stream, where this IS the page — no backdrop
   *  to dim, no width to cap, and no close button, because the surface
   *  around it already carries the way back.
   *
   *  The panels below do not change. Rendering them twice was the obvious
   *  alternative and the wrong one: thirty-one controls kept in step by
   *  hand is thirty-one chances to drift. */
  presentation?: "dialog" | "page";
}) {
  const t = useT();
  const titleId = useId();
  const descId = useId();
  const publishStatus = useObsPublishStatus();
  // This one already had the role and the labelling; the hook adds the
  // Escape key and focus handling it was missing, and keeps all eight
  // dialogs behaving the same way.
  const { attachCard, dialogProps } = useModal({ open, onClose, labelledBy: titleId });
  const isPage = presentation === "page";
  const [panelTab, setPanelTab] = useState<PanelTab>("overlay");
  const [obsSetupOpen, setObsSetupOpen] = useState(false);

  const options = useObsOverlayOptions(open);
  const copy = useCopyFeedback();
  const constructor = useBuildConstructor(role, twitch.pasteCommand);

  const { pieces, slotCount } = previewPiecesFor({
    mode,
    perks,
    loadoutPieces,
    visibility: pieceVisibility,
  });

  // The !paste command that hands out whatever build is on screen right
  // now — built from the same short numeric IDs the Share links use, so a
  // streamer can read it out or pin it verbatim instead of going and
  // copying numbers out of a Share link.
  const pasteCommandForBuild = pasteCommandFor(perks, twitch.pasteCommand);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          transition={{ duration: 0.14 }}
          initial={{ opacity: 0, pointerEvents: "none" }}
          animate={{ opacity: 1, pointerEvents: "auto" }}
          exit={{ opacity: 0, pointerEvents: "none" }}
          onClick={isPage ? undefined : onClose}
          className={cn(
            isPage
              ? "w-full"
              : "fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm",
          )}
        >
          <motion.div
            initial={isPage ? false : { opacity: 0, scale: 0.99, y: 4 }}
            animate={isPage ? undefined : { opacity: 1, scale: 1, y: 0 }}
            exit={isPage ? undefined : { opacity: 0, scale: 0.99, y: 4 }}
            transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
            onClick={(e) => e.stopPropagation()}
            ref={attachCard}
            {...dialogProps}
            data-panel={panelTab}
            aria-describedby={descId}
            className={cn(
              isPage
                /* Wide, because that was the whole argument for a page. The
                   dialog caps at max-w-lg to stay dismissible on a phone;
                   here the 31 controls get the room they were cramped out
                   of, and the two-column split below lets the preview sit
                   beside the settings instead of under them. */
                ? "obs-editor mx-auto w-full max-w-5xl px-4 pb-16"
                : "modal-card obs-editor w-full overflow-y-auto border border-border bg-surface shadow-2xl",
            )}
          >
            <div aria-live="polite" className="sr-only">
              {copy.announcement}
            </div>

            <div className="obs-top">
            {!isPage && (
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                  <MonitorPlay className="size-4.5" />
                </span>
                <div>
                  {/* A heading, not a styled <p>. This dialog is the only
                      place in the app with <h3> section headings (the panels
                      below), and with a <p> here they hung off the page's
                      <h1> with no <h2> in between — a skipped level, which is
                      what a screen reader navigating by heading actually
                      trips over. Tailwind's preflight drops the default
                      heading size and weight, so this looks identical. */}
                  <h2 id={titleId} className="font-semibold text-foreground">
                    {t({ ru: "Оверлей для OBS", en: "OBS Overlay" })}
                  </h2>
                  <p id={descId} className="text-hint text-muted">
                    {mode === "loadout"
                      ? t({
                          ru: "Прозрачный фон, только карточки экипировки",
                          en: "Transparent background, loadout cards only",
                        })
                      : mode === "all"
                        ? t({
                            ru: "Прозрачный фон, перки и экипировка вместе",
                            en: "Transparent background, perks and loadout together",
                          })
                        : t({
                            ru: "Прозрачный фон, только карточки перков",
                            en: "Transparent background, perk cards only",
                          })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t({ ru: "Закрыть", en: "Close" })}
                className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
              >
                <X className="size-4" />
              </button>
            </header>
            )}

            {/* Tabs rather than one long scroll: the Twitch form and the
                constructor are each occasional and opt-in, and inline they
                were most of what made this modal feel overwhelming (user
                feedback: "too much content", and the constructor being
                "very deep hidden"). */}
            <div
              className="mt-3 flex items-center gap-4 border-b border-border text-control"
              role="tablist"
            >
              {(["overlay", "twitch", "constructor"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={panelTab === tab}
                  tabIndex={panelTab === tab ? 0 : -1}
                  onKeyDown={(event) => {
                    const tabs = Array.from(event.currentTarget.parentElement!.querySelectorAll("button"));
                    const index = tabs.indexOf(event.currentTarget);
                    const next = {
                      ArrowRight: (index + 1) % tabs.length,
                      ArrowLeft: (index + tabs.length - 1) % tabs.length,
                      Home: 0,
                      End: tabs.length - 1,
                    }[event.key];
                    if (next === undefined) return;
                    event.preventDefault();
                    tabs[next].focus();
                    tabs[next].click();
                  }}
                  onClick={(event) => {
                    event.currentTarget.closest(".modal-card")?.scrollTo(0, 0);
                    setPanelTab(tab);
                  }}
                  className={cn(
                    "min-h-11 border-b-2 font-medium transition-colors",
                    panelTab === tab
                      ? "border-foreground text-foreground"
                      : "border-transparent text-muted hover:text-foreground",
                  )}
                >
                  {tab === "overlay"
                    ? t({ ru: "Оверлей", en: "Overlay" })
                    : tab === "twitch"
                      ? t({ ru: "Twitch чат", en: "Twitch chat" })
                      : t({ ru: "Конструктор", en: "Constructor" })}
                </button>
              ))}
            </div>

            </div>
            {panelTab === "overlay" && (
              <div className="obs-workspace">
                <div className="min-w-0">
                {/* The job, first and said out loud.

                    This block used to be third, under a connection-status line
                    and a possible error about a connection nobody had made
                    yet. The one thing someone opens this dialog to do is get a
                    URL into OBS, so the URL is the first thing in it and Copy
                    is a labelled button rather than a 36px icon — the step
                    everything else here depends on should not be the smallest
                    control on screen. */}
                <p className="mt-4 text-meta font-medium text-foreground">
                  {t({
                    ru: "Ссылка для источника «Браузер» в OBS",
                    en: "URL for the OBS Browser source",
                  })}
                </p>
                <div className="obs-link mt-2 flex flex-wrap items-center gap-2">
                  <code
                    data-testid="obs-overlay-url"
                    className="min-w-0 flex-1 basis-full truncate rounded-lg border border-border bg-background px-3 py-2 text-meta text-foreground sm:basis-auto"
                  >
                    {options.url}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      track({ name: "obs_link_copied" });
                      copy.copy(
                        "overlay-url",
                        options.url,
                        t({ ru: "Ссылка скопирована", en: "Link copied" }),
                      );
                    }}
                    className="tap flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-control font-semibold text-accent-foreground transition-transform hover:scale-105 active:scale-95"
                  >
                    {copy.isCopied("overlay-url") ? (
                      <Check className="size-4" />
                    ) : (
                      <Copy className="size-4" />
                    )}
                    {copy.isCopied("overlay-url")
                      ? t({ ru: "Скопировано", en: "Copied" })
                      : t({ ru: "Скопировать", en: "Copy link" })}
                  </button>
                  <a
                    href={options.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => track({ name: "obs_overlay_opened" })}
                    aria-label={t({ ru: "Открыть в новой вкладке", en: "Open in a new tab" })}
                    title={t({ ru: "Открыть оверлей в новой вкладке", en: "Open the overlay in a new tab" })}
                    className="tap flex size-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    <ExternalLink className="size-4" />
                  </a>
                </div>

                {/* Below the link, not above it. This is feedback about a
                    connection the streamer has only just been given the means
                    to make, and it used to lead the panel — a grey or red dot
                    over a URL nobody has pasted yet reads as "broken" rather
                    than "not started".

                    It still matters once they have pasted it: a failed write
                    is otherwise invisible, because the preview keeps updating
                    over BroadcastChannel regardless, so everything looks fine
                    while the Browser Source on stream sits frozen. */}
                <p className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-hint text-muted">
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      PUBLISH_STATE_DOT[publishStatus.state],
                    )}
                  />
                  {t(PUBLISH_STATE_LABEL[publishStatus.state])}
                  {publishStatus.lastSyncedAt !== null && (
                    <span className="opacity-70">
                      · {formatAgo(publishStatus.lastSyncedAt, language)}
                    </span>
                  )}
                </p>
                {publishStatus.state === "error" && (
                  <p className="mt-1 text-meta text-red-400">
                    {t({
                      ru: "Проверьте интернет и блокировщики. Оверлей в той же вкладке браузера продолжит работать.",
                      en: "Check your connection and any blockers. An overlay in this same browser keeps working.",
                    })}
                  </p>
                )}

                {/* The roomier view of this same panel.

                    It used to be a second pill in the board's toolbar, beside
                    the one that opens this dialog — two controls in the same
                    row leading to the same three tabs, which is not a choice
                    so much as a question the row could not answer. Here it is
                    plainly what it is: the thing you are already looking at,
                    with space to work in, for the person configuring on a
                    second monitor rather than glancing mid-match.

                    Hidden when this IS the page, because a link to where you
                    already are is the clearest possible way to say nothing. */}
                {!isPage && (
                  <a
                    href="#/stream"
                    onClick={onClose}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1.5 text-hint font-medium text-muted transition-colors hover:border-border hover:bg-surface-hover hover:text-foreground"
                  >
                    <Maximize2 className="size-3.5" />
                    {t({
                      ru: "На весь экран",
                      en: "Open on a full page",
                    })}
                  </a>
                )}

                <ObsPreviewCanvas
                  options={options}
                  pieces={pieces}
                  slotCount={slotCount}
                  language={language}
                  character={character}
                  characterPortrait={character ? getCharacterPortrait(character) : undefined}
                />

                <ObsLayoutBookmarks options={options} />

                </div>
                <div className="min-w-0">
                <ObsHoldControl hold={hold} />

                <ObsAppearancePanel
                  options={options}
                  mode={mode}
                  pieceVisibility={pieceVisibility}
                  onPieceVisibilityChange={onPieceVisibilityChange}
                />

                <div className="mt-4 rounded-xl border border-border bg-background/60 p-3.5">
                  {/* Closed by default — reference material someone checks
                      once while setting up their Browser Source, not
                      something worth a permanent block of vertical space
                      every time the modal opens. */}
                  <button
                    type="button"
                    onClick={() => setObsSetupOpen((v) => !v)}
                    aria-expanded={obsSetupOpen}
                    className="flex w-full items-center justify-between text-control font-semibold tracking-wide text-muted uppercase transition-colors hover:text-foreground"
                  >
                    {t({ ru: "Настройка в OBS", en: "OBS setup" })}
                    <ChevronDown
                      className={cn(
                        "size-3.5 shrink-0 normal-case transition-transform",
                        obsSetupOpen && "rotate-180",
                      )}
                    />
                  </button>
                  {obsSetupOpen && (
                    <ol className="mt-2 list-inside list-decimal space-y-1 text-control text-muted">
                      <li>
                        {t({
                          ru: "Источники → плюс → «Браузер»",
                          en: "Sources → plus → “Browser”",
                        })}
                      </li>
                      <li>
                        {t({ ru: "Вставь ссылку выше в поле URL", en: "Paste the link above into URL" })}
                      </li>
                      <li>
                        {t({ ru: "Ширина", en: "Width" })}:{" "}
                        <b className="text-foreground">{options.canvasWidth}</b> ·{" "}
                        {t({ ru: "Высота", en: "Height" })}:{" "}
                        <b className="text-foreground">{options.canvasHeight}</b>
                      </li>
                      <li>
                        {t({
                          ru: "Сними галочку «Закрывать источник, когда не виден» — иначе синхронизация с основной вкладкой прервётся",
                          en: "Uncheck “Shutdown source when not visible” — otherwise it stops syncing with the main tab",
                        })}
                      </li>
                    </ol>
                  )}
                </div>

                <p className="mt-3 text-hint text-muted">
                  {t({
                    ru: "Держи основную вкладку сайта открытой — оверлей просто зеркалит то, что на ней сгенерировано.",
                    en: "Keep the main site tab open — the overlay just mirrors whatever build is showing there.",
                  })}
                </p>
                </div>
              </div>
            )}

            {panelTab === "twitch" && (
              <ObsTwitchPanel
                twitch={twitch}
                copy={copy}
                pasteCommandForBuild={pasteCommandForBuild}
                onOpenConstructor={() => setPanelTab("constructor")}
              />
            )}

            {panelTab === "constructor" && (
              <ObsConstructorPanel
                constructor={constructor}
                copy={copy}
                language={language}
                pasteEnabled={twitch.pasteEnabled}
              />
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
