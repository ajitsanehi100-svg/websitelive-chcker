import unittest
from sentinel.policy import AssessmentJob, PolicyError, validate_job

class SentinelPolicyTests(unittest.TestCase):
    def job(self, **changes):
        values = dict(profile="web_posture", target="https://example.com", authorised=True,
                      scope_approved=True, authorisation_ref="CHG-2026-001", budget_seconds=30, max_requests=5)
        values.update(changes)
        return AssessmentJob(**values)

    def test_accepts_approved_bounded_web_posture(self):
        self.assertEqual(validate_job(self.job()), "https://example.com")

    def test_rejects_unapproved_scope(self):
        with self.assertRaises(PolicyError): validate_job(self.job(scope_approved=False))

    def test_rejects_unknown_profile(self):
        with self.assertRaises(PolicyError): validate_job(self.job(profile="arbitrary_shell"))

    def test_rejects_private_ip(self):
        with self.assertRaises(PolicyError): validate_job(self.job(target="http://127.0.0.1"))

    def test_rejects_internal_hostname(self):
        with self.assertRaises(PolicyError): validate_job(self.job(target="http://server.internal"))

    def test_rejects_unbounded_budget(self):
        with self.assertRaises(PolicyError): validate_job(self.job(budget_seconds=9999))

    def test_passive_profile_cannot_send_target_requests(self):
        with self.assertRaises(PolicyError): validate_job(self.job(profile="passive_recon", max_requests=1))

if __name__ == "__main__": unittest.main()
