"use client";

import { SlidersHorizontal } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useT } from "@/lib/i18n";

export function SetupDisclosure({
  open,
  onToggle,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const t = useT();
  const reduced = useReducedMotion();

  return (
    <div className="contents">
      <button
        type="button"
        onClick={onToggle}
        aria-label={t({ ru: "Сколько перков, персонаж, пулы, оверлей", en: "Perk count, character, pools, overlay" })}
        aria-expanded={open}
        aria-controls="setup-panel"
        className="tap flex items-center gap-1.5 rounded-full border border-transparent px-3 py-1.5 text-control font-medium text-muted transition-colors hover:border-border hover:bg-surface-hover hover:text-foreground"
      >
        <SlidersHorizontal
          aria-hidden
          className="size-4"
        />
        {t({
          ru: "Настройки",
          en: "Settings",
        })}
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id="setup-panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="setup-body">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
