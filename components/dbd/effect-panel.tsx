import { useState } from "react";
import { autoHighlight } from "@/lib/description/parse";
import type { PerkRole } from "@/lib/types";
import { Highlighted } from "./highlighted-text";

export function EffectPanel({ text, core, role, language }: {
  text: string;
  core?: string;
  role: PerkRole;
  language: "ru" | "en";
}) {
  const [full, setFull] = useState(false);
  const ru = language === "ru";
  const labels = ru ? ["Кратко", "Подробно"] : ["Core Effect", "Full Text"];
  const lines = (core ?? text).split("\n").reduce<string[]>((result, line) => {
    if (result.at(-1)?.endsWith(":")) result[result.length - 1] += " " + line;
    else result.push(line);
    return result;
  }, []);
  return (
    <section className="detail-effect" aria-label={ru ? "Описание эффекта" : "Effect description"}>
      <div className="detail-tabs sticky top-0 z-10 flex gap-6 border-b border-border bg-surface text-control font-medium">
        {labels.map((label, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={full === (index === 1)}
            onClick={(event) => {
              event.currentTarget.closest(".modal-scroll")?.scrollTo(0, 0);
              setFull(index === 1);
            }}
            className="min-h-11 border-b-2 border-transparent px-1 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent aria-pressed:border-foreground aria-pressed:text-foreground"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4 text-[0.975rem] leading-relaxed text-foreground [overflow-wrap:anywhere]">
        {full ? (
          <p className="whitespace-pre-line"><Highlighted text={autoHighlight(text)} role={role} /></p>
        ) : (
          <ul className="space-y-3">
            {lines.map((text, i) => (
              <li key={i} className="flex gap-3">
                <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-muted" />
                <span className="min-w-0"><Highlighted text={autoHighlight(text)} role={role} /></span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
