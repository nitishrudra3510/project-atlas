import csv
import tempfile
import unittest
from pathlib import Path

from spreadsheet_safe_export import export_spreadsheet_safe, sanitize_spreadsheet_cell


class SpreadsheetSafeExportTests(unittest.TestCase):
    def test_formula_and_control_prefixes_are_neutralized(self):
        for value in ("=1+1", "+SUM(A1:A2)", "-1+2", "@SUM(A1)", "\t=1+1", "\r=1+1", " \t=1+1"):
            with self.subTest(value=repr(value)):
                self.assertEqual(sanitize_spreadsheet_cell(value), "'" + value)

    def test_normal_unicode_and_special_values_are_preserved(self):
        for value in ("Atlas", "  normal value", "München & 東京", 'quoted "value", with comma', ""):
            with self.subTest(value=repr(value)):
                self.assertEqual(sanitize_spreadsheet_cell(value), value)

    def test_safe_copy_preserves_machine_source_and_csv_round_trip(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "machine"
            destination = root / "safe"
            source.mkdir()
            source_csv = source / "companies.csv"
            with source_csv.open("w", encoding="utf-8", newline="") as stream:
                writer = csv.writer(stream, lineterminator="\n")
                writer.writerow(["company_name", "website", "evidence"])
                writer.writerow(["=2+2", "+https://example.test", " @SUM(A1)"])
                writer.writerow(["München, 東京", "https://atlas.test", "Research says: 'quoted'\r\ncontinuation"])
            original = source_csv.read_bytes()

            outputs = export_spreadsheet_safe(source, destination)

            self.assertEqual(source_csv.read_bytes(), original)
            self.assertEqual(outputs, [destination.resolve() / "companies.csv"])
            with outputs[0].open(encoding="utf-8", newline="") as stream:
                rows = list(csv.reader(stream))
            self.assertEqual(rows[1], ["'=2+2", "'+https://example.test", "' @SUM(A1)"])
            self.assertEqual(rows[2][0], "München, 東京")
            self.assertEqual(rows[2][2], "Research says: 'quoted'\r\ncontinuation")

    def test_refuses_nested_paths_and_overwrites_only_when_explicit(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "machine"
            source.mkdir()
            (source / "sample.csv").write_text("value\nsafe\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "separate, non-nested"):
                export_spreadsheet_safe(source, source / "safe")

            destination = root / "spreadsheet"
            export_spreadsheet_safe(source, destination)
            with self.assertRaises(FileExistsError):
                export_spreadsheet_safe(source, destination)
            export_spreadsheet_safe(source, destination, overwrite=True)


if __name__ == "__main__":
    unittest.main()
