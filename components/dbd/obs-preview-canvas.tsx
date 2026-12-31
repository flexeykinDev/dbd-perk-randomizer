"use client";

import { RotateCcw } from "lucide-react";
import { withBasePath } from "@/lib/asset-path";
import { getCharacterName } from "@/lib/character-name";
import { cn } from "@/lib/cn";
import { useT, type Lang } from "@/lib/i18n";
import {
  type ObsOverlayOptions,
  type PreviewPiece,
} from "@/lib/use-obs-overlay-options";

/** The draggable stand-in for the real Browser Source: a checkerboard (or
 *  dark) canvas at the configured aspect ratio, with one movable thumbnail
 *  per slot. Dragging here is what writes the positions encoded into the
 *  overlay link, so this is the only place the layout can be set. */
export function ObsPreviewCanvas({
  options,
  pieces,
  slotCount,
  language,
  character,
  characterPortrait,
}: {
  options: ObsOverlayOptions;
  pieces: PreviewPiece[];
  slotCount: number;
  language: Lang;
  character?: string | null;
  characterPortrait?: string;
}) {
  const t = useT();
  const {
    attachPreview,
    iconPx: baseIcon,
    characterPx: baseCharacter,
    nameMaxWidthPx: baseNameWidth,
    background,
    showNames,
    canvasWidth,
    canvasHeight,
    resetLayout,
    slotPositionAt,
    dragSlot,
    dragCharacter,
    resizeCharacter,
    characterPositionOrDefault,
  } = options;
  // Scale canvas pixels with the actual preview width, including after zoom.
  const projected = (px: number) => String(100 * px / canvasWidth) + "cqw";
  const characterPx = projected(baseCharacter);
  const nameMaxWidthPx = projected(baseNameWidth);

  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center justify-between gap-2"><h3 className="text-meta font-medium text-muted">
        {t({ ru: "Превью — перетащи иконки", en: "Preview — drag the icons" })}
      </h3>
        <button
          type="button"
          onClick={resetLayout}
          className="flex min-h-9 items-center gap-1 text-meta text-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
        >
          <RotateCcw className="size-3" />
          {t({ ru: "Сбросить", en: "Reset" })}
        </button>

      </div>

      <div
        ref={attachPreview}
        className={cn(
          "relative mx-auto w-full touch-none overflow-hidden rounded-xl border border-border bg-[repeating-conic-gradient(#8884_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]",
          // The checkerboard means "transparent". Any skin paints its own
          // ground, so the checker would show through a lie.
          background !== "transparent" && "bg-none",
          background === "dark" && "bg-[#0b0c0f]",
          background === "vortex" && "bg-[#0a0c10]",
          background === "slots" && "bg-[#14171d]",
        )}
        style={{
          aspectRatio: canvasWidth / canvasHeight,
          containerType: "inline-size",
          maxWidth: String(50 * canvasWidth / canvasHeight) + "dvh",
        }}
      >
        {Array.from({ length: slotCount }, (_, index) => {
          const piece = pieces[index];
          const pos = slotPositionAt(index);
          const kind = piece?.slug.split(":")[0];
          const iconPx = projected(baseIcon * (kind === "addon" ? 0.82 : kind === "item" ? 1.15 : 1));
          return (
            <div
              key={piece?.slug ?? `placeholder-${index}`}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (e.buttons !== 1) return;
                dragSlot(index, e.clientX, e.clientY);
              }}
              className="absolute flex -translate-x-1/2 -translate-y-1/2 cursor-grab flex-col items-center gap-1 active:cursor-grabbing"
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
            >
              <span
                className="flex items-center justify-center rounded-lg border-2 border-white/25 bg-black/70 p-0.5 shadow-lg"
                style={{ width: "calc(" + iconPx + " + 4px)", height: "calc(" + iconPx + " + 4px)" }}
              >
                {piece ? (
                  // eslint-disable-next-line @next/next/no-img-element -- tiny drag-preview thumbnail, next/image is overkill here
                  <img
                    src={withBasePath(piece.icon)}
                    alt={piece.name[language]}
                    width={baseIcon}
                    height={baseIcon}
                    style={{ width: iconPx, height: iconPx, objectFit: "cover" }}
                    className="rounded pointer-events-none select-none"
                    draggable={false}
                  />
                ) : (
                  <span
                    className="pointer-events-none block rounded bg-white/10"
                    style={{ width: iconPx, height: iconPx }}
                  />
                )}
              </span>
              {showNames && piece && (
                <span
                  className="line-clamp-2 pointer-events-none inline-block rounded-md bg-black/70 px-1.5 py-0.5 text-center text-micro leading-tight font-bold break-words text-white"
                  style={{ maxWidth: nameMaxWidthPx, fontSize: projected(12 * options.scale / 100), padding: projected(3) }}
                >
                  {piece.name[language]}
                </span>
              )}
            </div>
          );
        })}

        {character && characterPortrait && (
          <div
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return;
              dragCharacter(e.clientX, e.clientY);
            }}
            // Scrolling to resize needs a live preventDefault on the wheel
            // event itself — React's onWheel is passive by default, which
            // can't stop the page behind the modal from also scrolling.
            onWheel={(e) => {
              e.preventDefault();
              resizeCharacter(e.deltaY);
            }}
            title={t({
              ru: "Перетащи, чтобы переместить; крути колесо мыши, чтобы изменить размер",
              en: "Drag to move; scroll to resize",
            })}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 cursor-grab flex-col items-center gap-1 active:cursor-grabbing"
            style={{
              left: `${characterPositionOrDefault.x}%`,
              top: `${characterPositionOrDefault.y}%`,
            }}
          >
            <span
              className="flex items-center justify-center overflow-hidden rounded-full border-2 border-white/25 bg-black/70 shadow-lg"
              style={{ width: "calc(" + characterPx + " + 4px)", height: "calc(" + characterPx + " + 4px)" }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny drag-preview thumbnail, next/image is overkill here */}
              <img
                src={withBasePath(characterPortrait)}
                alt={getCharacterName(character, language)}
                width={baseCharacter}
                height={baseCharacter}
                style={{ width: characterPx, height: characterPx, objectFit: "cover" }}
                className="pointer-events-none select-none"
                draggable={false}
              />
            </span>
          </div>
        )}
      </div>

      <p className="mt-1.5 text-hint text-muted">
        {t({
          ru: "После перемещения значков скопируйте ссылку заново.",
          en: "Copy the link again after moving the icons.",
        })}
      </p>
    </div>
  );
}
