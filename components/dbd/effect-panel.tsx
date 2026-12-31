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
    <section className="mt-4" aria-label={ru ? "Описание эффекта" : "Effect description"}>
      <div className="flex rounded-xl border border-border bg-background/50 p-1 text-control font-medium">
        {labels.map((label, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={full === (index === 1)}
            onClick={() => setFull(index === 1)}
            className="min-h-10 flex-1 rounded-lg px-2 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3 text-control leading-relaxed text-foreground [overflow-wrap:anywhere]">
        {full ? (
          <p className="whitespace-pre-line"><Highlighted text={autoHighlight(text)} role={role} /></p>
        ) : (
          <ul className="divide-y divide-border/60">
            {lines.map((text, i) => (
              <li key={i} className="flex gap-3 py-2.5 first:pt-1 last:pb-0">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rotate-45 rounded-[1px] bg-accent" />
                <span className="min-w-0"><Highlighted text={autoHighlight(text)} role={role} /></span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
