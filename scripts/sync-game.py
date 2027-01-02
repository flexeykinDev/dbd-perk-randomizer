"""Rebuild bilingual card text after the wiki inventory scrape."""
import argparse
import html
import json
import re
import subprocess
import tempfile
import unicodedata
from pathlib import Path

DATA = Path("data")
KINDS = ("perks", "addons", "items", "offerings")
TERMS = {
    "exhausted": "Усталость", "elusive": "Ускользание", "oblivious": "Забывчивость",
    "hemorrhage": "Кровотечение", "endurance": "Стойкость", "undetectable": "Незаметность",
    "hindered": "Замедление", "mangled": "Травма", "broken": "Ослабление",
    "haste": "Спешка", "deepwound": "Глубокая рана", "blindness": "Слепота",
    "exposed": "Уязвимость", "activatablebutton1": "кнопка активной способности 1",
    "activatablebutton2": "кнопка активной способности 2", "useitem": "использовать предмет",
}
# Same English name on multiple powers. Never match these on list order.
DUPLICATES = {
    "begrimed-chains": "ADDON_LFChainsaw_BegrimedChain",
    "begrimed-chains-hillbilly": "Addon_Chainsaw_007",
    "jump-rope": "Addon_DreamInducer_JumpRope", "jump-rope-good-guy": "Addon_K34_07",
    "mirror-shards": "Addon_K34_20", "mirror-shards-slasher": "Addon_K43_11",
    "pocket-watch": "Addon_Blinker_003", "pocket-watch-dark-lord": "Addon_K37_14",
}


def norm(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s or "").lower() if c.isalnum())


def load(path):
    return json.loads(path.read_text(encoding="utf8"))


def render(entry, lang, fallback):
    def replace(match):
        token = match[1]
        name = token.split(".")[-1]
        if token.startswith("Tunable."):
            values = entry["tunables"][name.lower()]
            value = "/".join(format(v, ".6g") for v in values)
            return value.replace(".", ",") if lang == "ru" else value
        term = TERMS[name.lower()]
        if lang == "ru":
            return term
        return re.sub(r"(?<!^)(?=[A-Z0-9])", " ", name).replace("undetectable", "Undetectable")

    text = entry["description"]
    try:
        text = re.sub(r"{([^{}]+)}", replace, text)
    except KeyError:
        if not fallback:
            raise
        print("Wiki fallback:", entry["name"], lang)
        text = fallback["descriptionRuRaw" if lang == "ru" else "description"]
    text = re.sub(r"<(?:br|/?ul|/?li)\s*/?>", "\n", text)
    text = html.unescape(re.sub(r"</?[bi]>", "", text))
    text = re.sub(r"([.!?])(?=[A-ZА-ЯЁ][a-zа-яё])", r"\1 ", text)
    text = "\n".join(line.strip() for line in text.splitlines() if line.strip())
    if not text or re.search(r"[{}]|@#|</?\w", text):
        raise ValueError(entry["name"])
    return text


def normalize_copy(text, lang):
    text = re.sub(r"([,:;])(?=[a-zA-Zа-яА-ЯёЁ])", r"\1 ", text).replace("сек..", "сек.")
    if lang == "ru":
        text = re.sub(r"(нажмите|удерживайте|удерживать|используйте|используете) кнопка активной способности",
                      r"\1 кнопку активной способности", text, flags=re.IGNORECASE)
        text = text.replace("нажмите использовать предмет", "нажмите кнопку «Использовать предмет»")
    return text


def numbers(value):
    # 1/2/3 and 3/2/1 describe different progressions.
    return set(re.findall(r"\d+(?:\.\d+)?(?:/\d+(?:\.\d+)?)*", value.replace(",", ".")))


def sync(cache, offline, check=False):
    def fetch(kind, lang=""):
        path = cache / (kind + ("-" + lang if lang else "") + ".json")
        if not offline:
            url = "https://dbd.tricky.lol/api/" + kind + ("?locale=" + lang if lang else "")
            subprocess.run(["curl", "-fsSL", "--retry", "3", "--max-time", "75",
                            url, "-o", str(path)], check=True)
        return load(path)

    versions = fetch("versions")
    version = versions["perks"]["version"]
    aliases = {v: k for k, v in load(DATA / "perk-slug-aliases.json")["aliases"].items()}
    wiki = load(DATA / "perk-descriptions.json")
    bundles = {"perks": {}, "loadout": {}}
    # Hand-edited summaries belong to the exact bilingual text they describe.
    previous = {}
    for group in bundles:
        path = DATA / ("game-" + group + ".json")
        previous[group] = load(path) if path.exists() else {}
    names = {}
    fixes = load(DATA / "overrides/game.json")
    curated = {k: load(DATA / ("overrides/" + k + ".json"))["entries"]
               for k in bundles}
    for kind in KINDS:
        if versions[kind]["version"] != version:
            raise ValueError("Mixed patches")
        en, ru = fetch(kind, "en"), fetch(kind, "ru")
        used = set()
        for row in load(DATA / (kind + ".json")):
            slug = row["slug"]
            perk = kind == "perks"
            key = slug if perk else row["kind"] + ":" + slug
            targets = {norm(row["name"]["en"]), norm(aliases.get(slug, slug) if perk else slug)}
            ids = [k for k, v in en.items() if norm(v["name"]) in targets]
            if not ids:
                ids = [k for k, v in ru.items() if norm(v["name"]) == norm(row["name"]["ru"])]
            if len(ids) > 1 and kind == "addons":
                ids = [k for k in ids if k == DUPLICATES.get(slug)]
            if len(ids) != 1 or ids[0] in used:
                raise ValueError((key, ids))
            uid = ids[0]
            used.add(uid)
            if en[uid].get("role") and row.get("role") not in (None, "both", en[uid]["role"]):
                raise ValueError(key)
            labels = row["name"] if perk and slug in aliases and norm(en[uid]["name"]) != norm(row["name"]["en"]) else {
                lang: d[uid]["name"].strip() for lang, d in (("ru", ru), ("en", en))}
            if labels != row["name"]:
                names[key] = labels
            card = {lang: render(d[uid], lang, wiki.get(key) if perk else None)
                    for lang, d in (("ru", ru), ("en", en))}
            if not re.search("[а-яА-ЯёЁ]", card["ru"]) or card["ru"] == card["en"]:
                raise ValueError(key)
            # Apply editorial fixes only to the exact pair reviewed.
            fix = fixes.get(key)
            if fix and all(card[l] == fix[l] for l in card):
                card = {l: fix.get(l + "Fixed", t) for l, t in card.items()}
            for lang, text in card.items():
                card[lang] = normalize_copy(text, lang)
            group = "perks" if perk else "loadout"
            reviewed = previous[group].get(key, {})
            same_pair = all(reviewed.get(lang) == card[lang] for lang in ("ru", "en"))
            if same_pair:
                card.update((k, v) for k, v in reviewed.items() if k in ("ruCore", "enCore") and v)
            # A wiki summary can match every number but invert a condition.
            # Never re-import it over an existing game record, even on a later run.
            override = {} if reviewed else curated[group].get(key, {})
            if reviewed and not same_pair:
                print("Review changed card:", key)
            for lang in ("ru", "en"):
                full = card[lang]
                field = lang + "Core"
                if field in card:
                    continue
                summary = override.get(lang)
                localized = override.get("description" + lang.title())
                if isinstance(localized, dict):
                    summary = "\n".join(localized.get("core", []))
                if isinstance(summary, str) and summary and numbers(summary) == numbers(full) and key not in fixes:
                    card[field] = summary.replace("**", "")
                elif perk:
                    # Keep both perk fields available until editorial review.
                    card[field] = full
                elif kind == "addons":
                    # The game's lead paragraph is lore only when emphasis begins later.
                    raw = (ru if lang == "ru" else en)[uid]["description"]
                    intro, sep, body = raw.partition("<br><br>")
                    if sep and "<b>" not in intro and "<b>" in body and "\n" in full and not numbers(intro):
                        card[field] = full.split("\n", 1)[1]
            bundles[group][key] = card
        print(kind, len(used))
    end = fetch("versions")
    if any(end[k]["version"] != version for k in KINDS):
        raise ValueError("Patch changed during sync")
    outputs = {**bundles, "names": names, "version": version}
    if check:
        changed = []
        for key, data in outputs.items():
            path = DATA / ("game-" + key + ".json")
            if not path.exists() or load(path) != data:
                changed.append(path.name)
        if changed:
            raise ValueError("Game data differs: " + ", ".join(changed))
        return
    for key, data in outputs.items():
        (DATA / ("game-" + key + ".json")).write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path, nargs="?", help="Read a saved API snapshot offline")
    parser.add_argument("--check", action="store_true", help="Compare without writing game files")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        cache = args.cache or Path(tmp)
        sync(cache, args.cache is not None, check=args.check)
        if not args.check:
            # Reuse the same snapshot so a second import cannot silently change the first.
            sync(cache, True, check=True)
