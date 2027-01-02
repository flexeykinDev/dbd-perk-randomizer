export type CardEntrance = "classic" | "minimal" | "impact";

export function entranceFor(entrance: CardEntrance, index: number) {
  if (entrance === "minimal") {
    /* Not "a very fast animation" — none. A 120ms fade is still a thing you
       wait for four times a roll, and someone choosing this chose it to stop
       waiting. Opacity 1 with a zero duration keeps the same prop shape so the
       card does not need a second code path. */
    return {
      initial: { opacity: 1, scale: 1, y: 0, rotate: 0 },
      animate: { opacity: 1, scale: 1, y: 0, rotate: 0 },
      exit: { opacity: 0, transition: { duration: 0 } },
      transition: { duration: 0 },
    } as const;
  }
  const impact = entrance === "impact";
  return {
    initial: { opacity: 0, scale: impact ? 1.12 : 0.93, y: impact ? 0 : 24, rotate: 0 },
    animate: { opacity: 1, scale: 1, y: 0, rotate: 0 },
    exit: { opacity: 0, y: -8, transition: { duration: 0.1 } },
    transition: {
      duration: impact ? 0.26 : 0.42,
      ease: [0.2, 0.82, 0.22, 1],
      delay: impact ? 0 : Math.min(index, 5) * 0.065,
    },
  } as const;
}
