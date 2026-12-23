import unittest

from build_company_exports import preserve_unmanaged_rows


class PreserveUnmanagedExportRowsTests(unittest.TestCase):
    def test_candidate_rows_are_replaced_without_dropping_manual_company_rows(self):
        manual_row = {"company_id": "manual-company", "business_type": "B2B"}
        stale_candidate_row = {"company_id": "candidate-company", "business_type": "Old"}
        generated_candidate_row = {"company_id": "candidate-company", "business_type": "SaaS"}

        result = preserve_unmanaged_rows(
            [manual_row, stale_candidate_row],
            [generated_candidate_row],
            "company_id",
            {"candidate-company"},
        )

        self.assertEqual(result, [manual_row, generated_candidate_row])


if __name__ == "__main__":
    unittest.main()
