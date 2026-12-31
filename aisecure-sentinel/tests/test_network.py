import unittest
from unittest.mock import patch
from sentinel.network import _resolve_public, http_posture_check
from sentinel.policy import PolicyError

class NetworkSafetyTests(unittest.TestCase):
    @patch("sentinel.network.socket.getaddrinfo")
    def test_blocks_private_dns_answer(self, lookup):
        lookup.return_value = [(2, 1, 6, "", ("10.0.0.5", 443))]
        with self.assertRaises(PolicyError):
            _resolve_public("example.com", 443)

    @patch("sentinel.network.socket.getaddrinfo")
    def test_allows_public_dns_answer(self, lookup):
        lookup.return_value = [(2, 1, 6, "", ("93.184.216.34", 443))]
        self.assertEqual(_resolve_public("example.com", 443), ["93.184.216.34"])

    def test_rejects_nonstandard_port(self):
        with self.assertRaises(PolicyError):
            http_posture_check("https://example.com:8443")
if __name__ == "__main__": unittest.main()
