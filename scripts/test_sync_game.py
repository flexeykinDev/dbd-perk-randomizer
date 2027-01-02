"""Offline regression tests. Run with python -m unittest scripts.test_sync_game."""
import json
import runpy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


game = runpy.run_path(str(Path(__file__).with_name("sync-game.py")))


class GameSyncTest(unittest.TestCase):
    def write(self, name, data):
        (self.root / (name + ".json")).write_text(json.dumps(data), encoding="utf8")

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "overrides").mkdir()
        self.write("versions", {kind: {"version": "fixture"} for kind in game["KINDS"]})
        self.write("perk-slug-aliases", {"aliases": {}})
        self.write("perk-descriptions", {})
        self.write("overrides/game", {})
        self.write("overrides/loadout", {"entries": {}})
        self.write("overrides/perks", {"entries": {"test": {
            "descriptionRu": {"core": ["До 1/2/3 сек."]},
            "descriptionEn": {"core": ["Before 1/2/3 s."]},
        }}})
        self.old = {"ru": "До 1/2/3 секунд.", "en": "Before 1/2/3 seconds.",
                    "ruCore": "Вручную 1/2/3", "enCore": "Manual 1/2/3"}
        self.write("game-perks", {"test": self.old})
        names = {"ru": "Тест", "en": "Test"}
        for kind in game["KINDS"]:
            perk = kind == "perks"
            self.write(kind, [{"slug": "test", "name": names}] if perk else [])
            for lang, name in names.items():
                entry = {"name": name, "description": self.old[lang]}
                self.write(kind + "-" + lang, {"id": entry} if perk else {})

    def rebuild(self, check=False):
        sync = game["sync"]
        with patch.dict(sync.__globals__, DATA=self.root):
            sync(self.root, offline=True, check=check)
        return game["load"](self.root / "game-perks.json")["test"]

    def test_manual_pair_survives_repeated_sync(self):
        self.assertEqual(self.rebuild(), self.old)
        self.assertEqual(self.rebuild(check=True), self.old)

    def test_check_reports_drift_without_writing(self):
        self.rebuild()
        self.write("perks-en", {"id": {"name": "Test", "description": "After 1/2/3 seconds."}})
        before = {p: p.read_bytes() for p in self.root.glob("game-*.json")}
        with self.assertRaisesRegex(ValueError, "game-perks.json"):
            self.rebuild(check=True)
        self.assertEqual(before, {p: p.read_bytes() for p in self.root.glob("game-*.json")})

    def test_action_buttons_keep_their_number_and_case(self):
        normalize = game["normalize_copy"]
        text = "Нажмите кнопка активной способности 2,затем нажмите использовать предмет."
        fixed = "Нажмите кнопку активной способности 2, затем нажмите кнопку «Использовать предмет»."
        self.assertEqual(normalize(text, "ru"), fixed)
        self.assertEqual(normalize(fixed, "ru"), fixed)
        self.assertEqual(normalize("Эта кнопка активной способности 1", "ru"),
                         "Эта кнопка активной способности 1")

    def test_condition_change_invalidates_both_even_with_same_numbers(self):
        self.write("perks-en", {"id": {"name": "Test", "description": "After 1/2/3 seconds."}})
        updated = self.rebuild()
        self.assertEqual(updated["enCore"], "After 1/2/3 seconds.")
        self.assertEqual(updated["ruCore"], self.old["ru"])
        self.assertEqual(self.rebuild(), updated)

    def test_new_card_rejects_reversed_tiers(self):
        self.write("game-perks", {})
        self.write("perks-ru", {"id": {"name": "Тест", "description": "До 3/2/1 секунд."}})
        updated = self.rebuild()
        self.assertEqual(updated["ruCore"], "До 3/2/1 секунд.")
        self.assertEqual(updated["enCore"], "Before 1/2/3 s.")
