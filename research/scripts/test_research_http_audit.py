import unittest

from validate_company_research import preserve_unmanaged_audit_rows


class PreserveUnmanagedAuditRowsTests(unittest.TestCase):
    def test_manual_company_audits_survive_candidate_export_regeneration(self):
        manual_row = {
            "company_slug": "facilio",
            "source_url": "https://facilio.com/about/",
            "http_status": "",
            "final_url_or_error": "Manual entry: HTTP status not asserted",
            "http_check": "manual",
        }
        candidate_row = {
            "company_slug": "candidate-co",
            "source_url": "https://candidate.example/",
            "http_status": "200",
            "final_url_or_error": "https://candidate.example/",
            "http_check": "success",
        }

        result = preserve_unmanaged_audit_rows(
            [manual_row, {"company_slug": "candidate-co", "source_url": "stale"}],
            {"candidate-co"},
            [candidate_row],
        )

        self.assertEqual(result, [manual_row, candidate_row])


if __name__ == "__main__":
    unittest.main()
