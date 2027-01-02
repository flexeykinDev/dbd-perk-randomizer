import { useEffect, useState } from "react";
import { autoHighlight } from "@/lib/description/parse";
import type { PerkRole } from "@/lib/types";
import { Highlighted } from "./highlighted-text";

const statuses = [
  ["Кровотечение", "Hemorrhage", "Пока лечение прервано, накопленный прогресс убывает. Раненый оставляет больше крови.", "Healing progress decays when interrupted. Injured Survivors leave more blood."],
  ["Травма", "Mangled", "Лечение занимает на 25% больше времени. Эффект проходит по таймеру или при полном исцелении.", "Healing takes 25% longer until the timer expires or healing is complete."],
  ["Слепота", "Blindness", "Скрывает ауры, которые обычно видит выживший.", "Prevents the Survivor from reading auras."],
  ["Усталость", "Exhausted", "Блокирует навыки, вызывающие усталость. Обычно не проходит во время бега.", "Blocks exhaustion perks. Recovery normally pauses while running."],
  ["Ослабление", "Broken", "Выживший не может восстановить полное здоровье.", "Blocks healing to full health."],
  ["Забывчивость", "Oblivious", "Выживший не слышит сердцебиение и не подвержен эффектам радиуса террора.", "The Survivor cannot hear or be affected by the Terror Radius."],
  ["Стойкость", "Endurance", "Вместо падения от удара раненый получает глубокую рану. Не защищает при уже открытой глубокой ране.", "A hit that would down an injured Survivor inflicts Deep Wound instead, unless they already have it."],
  ["Глубокая рана", "Deep Wound", "Нужно подлататься до конца таймера, иначе выживший упадёт.", "Mend before the timer expires or enter the dying state."],
  ["Уязвимость", "Exposed", "Базовая атака может сбить с ног даже здорового выжившего.", "A basic attack can down a healthy Survivor."],
  ["Незаметность", "Undetectable", "Скрывает ауру убийцы, красное свечение и радиус террора.", "Hides the Killer’s aura, Red Stain and Terror Radius."],
  ["Спешка", "Haste", "Повышает скорость передвижения на указанный процент.", "Increases movement speed by the stated percentage."],
  ["Замедление", "Hindered", "Снижает скорость передвижения на указанный процент.", "Reduces movement speed by the stated percentage."],
  ["Ускользание", "Elusive", "Выживший не оставляет следов-трещин и луж крови.", "Suppresses Scratch Marks and Pools of Blood."],
] as const;

export function EffectPanel({ text, core, role, language }: {
  text: string;
  core?: string;
  role: PerkRole;
  language: "ru" | "en";
}) {
  const [full, setFull] = useState(false);
  const ru = language === "ru";
  const labels = ru ? ["Кратко", "Подробно"] : ["Core Effect", "Full Text"];
  const [held, setHeld] = useState(false);
  const [pinned, setPinned] = useState(false);
  const clean = (value: string) => value
    .replace(/(нажмите|удерживайте|используйте) кнопка/giu, "$1 кнопку")
    .replace(/1 раз\(а\)/g, "1 раз")
    .replace(/seconds(?=Fog)/gu, "seconds. ").replace(/сек\.(?=Облако)/gu, "сек. ")
    .replace(/\.(?=\d+ (?:заряд|charges))/gu, ". ");
  const brief = clean(core || text);
  const terms = statuses.filter(([name, en]) => ru
    ? brief.includes(name.slice(0, -1)) || (name === "Глубокая рана" && /глубок.{1,4} ран/iu.test(brief))
    : new RegExp("\\b" + en + "\\b").test(brief));
  const expanded = held || pinned;
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key === "Shift") setHeld(event.type === "keydown" || event.shiftKey);
    }
    const reset = () => setHeld(false);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", reset);
    };
  }, []);
  const lines = brief.split("\n").filter(Boolean).reduce<string[]>((result, line) => {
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
          <p className="whitespace-pre-line"><Highlighted text={autoHighlight(clean(text))} role={role} /></p>
        ) : (
          <div className="effect-copy">
            {lines.map((line, i) => (
              <p key={i}><Highlighted text={autoHighlight(line)} role={role} /></p>
            ))}
            {terms.length > 0 && (
              <>
                <button type="button" className="status-toggle mt-3" aria-expanded={expanded}
                  onClick={() => setPinned(!pinned)}>
                  <kbd>Shift</kbd>
                  {expanded ? (ru ? "Скрыть пояснения" : "Hide effects") :
                    (ru ? "Что дают эффекты?" : "Status effects")}
                </button>
                {expanded && <dl className="status-list">
                  {terms.map(([name, en, description, english]) => (
                    <div key={en} className="mb-3 last:mb-0">
                      <dt>{ru ? name : en}</dt>
                      <dd>{ru ? description : english}</dd>
                    </div>
                  ))}
                </dl>}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
