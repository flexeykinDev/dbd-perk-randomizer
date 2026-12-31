import type { PerkDescriptionView } from "./types";
import { SECRET_BULLET } from "./parse";

// Keep the scrape untouched so corrections survive the next wiki refresh.
export function readableText(text: string, language: "ru" | "en"): string {
  const clean = text.replace(/\[\d{1,3}\]/g, "").replace(/([.!?])(?=[A-ZА-ЯЁ][a-zа-яё])/gu, "$1 ").trim();
  if (language === "en") return clean;
  return clean
    .replace(/(?<![0-9/])1 шт\. жетонов/gu, "1 жетон")
    .replace(/(сек|мин|шт)\.\.(?!\.)/giu, "$1.")
    .replace(/раза раз(?=[., ]|$)/gu, "раза")
    .replace(/(\d)(\*\*)?(м|сек|мин|шт)(?=[.,;:!?)\s*]|$)/gu, "$1$2 $3")
    .replace(/(\d)\.(?=\d)/g, "$1,")
    .replace(/"([^"\n]+)"/g, "«$1»");
}

// A modal has room to wrap. Never slice a condition or discard its duration
// to meet the character budget used for a one-line preview.
export function effectLines(view: PerkDescriptionView, language: "ru" | "en"): string[] {
  const lines: string[] = [];
  for (const raw of view.core) {
    const line = raw === SECRET_BULLET && language === "ru" ? "**Тайное подношение**." : readableText(raw, language);
    if (!line || lines.includes(line)) continue;
    const prev = lines.at(-1);
    if (prev && /[:,;]$/.test(prev)) lines[lines.length - 1] += " " + line;
    else lines.push(line);
  }
  return lines.length ? lines : [readableText(view.full, language)];
}
