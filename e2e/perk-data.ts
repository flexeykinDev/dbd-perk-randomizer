// The perk list as the APP sees it, for specs that assert against counts.
//
// data/perks.json is not that list any more. It also carries Chapters that
// have shipped with the build but are not out yet (availableFrom — see
// lib/availability.ts), and the app filters those out before anything can
// roll them. A spec importing the raw file counts them and then fails
// against a UI that is behaving correctly, which is a false alarm pointing
// at the wrong place.
import perksJson from "../data/perks.json";
import names from "../data/game-names.json";
import { isAvailable } from "../lib/availability";

const labels: Record<string, { ru: string; en: string }> = names;
export const perks = perksJson
  .filter(p => isAvailable(p as { availableFrom?: string }))
  .map(p => ({ ...p, name: labels[p.slug] ?? p.name }));
