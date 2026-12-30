"""Run with python3 tools/snapshot_test.py. No network or personal files."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import snapshot


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.scratch = tempfile.TemporaryDirectory()
        self.addCleanup(self.scratch.cleanup)
        self.base = Path(self.scratch.name)
        self.raw = self.base / 'cache'
        self.raw.mkdir()
        self.out = self.base / 'archive'
        self.bytes = b'<html><body>no sale was confirmed</body></html>'
        self.item = dict(next(x for x in snapshot.catalog() if x['id'] == 'cls'))
        self.item.update(sha256=snapshot.digest(self.bytes), quote='no sale was confirmed')
        (self.raw / 'cls').write_bytes(self.bytes)

    def observe(self, live=False):
        with patch.object(snapshot, 'catalog', return_value=[self.item]):
            batch, report = snapshot.run(self.out, ['cls'], None if live else self.raw)
        self.assertEqual(report, json.loads((batch / 'report.json').read_text()))
        self.assertEqual(report['items'][0], json.loads((batch / 'receipts/cls.json').read_text()))
        return batch, report['items'][0]

    def test_repeat_is_a_new_snapshot(self):
        first, item = self.observe()
        self.assertTrue(item['accepted'])
        self.assertIsNone(item['capturedAt'])
        self.assertIsNotNone(item['originalCapturedAt'])
        self.assertEqual(item['published'], self.item['published'])
        second, _ = self.observe()
        self.assertNotEqual(first, second)
        self.assertEqual((first / item['artifact']).read_bytes(), self.bytes)
        with self.assertRaises(FileExistsError):
            snapshot.freeze_file(first / item['artifact'], b'arbitrary update')

    def test_unchanged_quote_does_not_excuse_a_changed_page(self):
        first, item = self.observe()
        (self.raw / 'cls').write_bytes(self.bytes + b'<!-- dynamic layout -->')
        batch, changed = self.observe()
        self.assertTrue(changed['excerptMatch'])
        self.assertIsNone(changed['revisionAt'])
        self.assertFalse(changed['accepted'])
        self.assertTrue(changed['actionable'])
        self.assertEqual(changed['disposition'], 'isolated')
        self.assertEqual((batch / changed['artifact']).read_bytes(), self.bytes + b'<!-- dynamic layout -->')
        self.assertEqual((first / item['artifact']).read_bytes(), self.bytes)

    def test_deleted_negation(self):
        (self.raw / 'cls').write_bytes(self.bytes.replace(b'no ', b''))
        _, item = self.observe()
        self.assertFalse(item['excerptMatch'])
        self.assertTrue(item['actionable'])
        self.assertFalse(item['accepted'])

    def test_known_unknown_revision_remains_separate(self):
        self.item['quarantined'] = True
        _, item = self.observe()
        self.assertEqual(item['disposition'], 'isolated')
        self.assertFalse(item['accepted'])
        self.assertFalse(item['actionable'])
        self.assertTrue(item['sameBytes'])

    def test_non_pdf_bytes_do_not_reach_parser(self):
        self.item.update(format='PDF', sha256='0'*64)
        with patch.object(snapshot, 'verify') as parser:
            _, item = self.observe()
            parser.assert_not_called()
        self.assertEqual(item['disposition'], 'isolated')
        self.assertIn('PDF', item['reason'])

    def test_broken_pdf_with_correct_header_is_quarantined(self):
        content = b'%PDF-1.7\nnot a document\n%%EOF'
        self.item.update(format='PDF', page=1, number='2025-000', sha256='0'*64)
        (self.raw / 'cls').write_bytes(content)
        batch, receipt = self.observe()
        self.assertFalse(receipt['accepted'])
        self.assertFalse(receipt['excerptMatch'])
        self.assertEqual(receipt['disposition'], 'isolated')
        self.assertEqual((batch / receipt['artifact']).read_bytes(), content)

    def test_changed_page_does_not_stop_the_next_observation(self):
        second = dict(self.item, id='next')
        (self.raw/'next').write_bytes(self.bytes)
        (self.raw/'cls').write_bytes(self.bytes + b'changed')
        with patch.object(snapshot, 'catalog', return_value=[self.item, second]):
            _, report = snapshot.run(self.out, [], self.raw)
        self.assertEqual((report['verified'], report['isolated'], report['needsReview']), (1, 1, 1))
        self.assertEqual([x['accepted'] for x in report['items']], [False, True])

    def test_missing_cached_file(self):
        (self.raw / 'cls').unlink()
        _, item = self.observe()
        self.assertEqual(item['disposition'], 'error')
        self.assertNotIn('artifact', item)
        self.assertFalse(item['accepted'])

    def test_timeout_and_http_denial(self):
        sample = subprocess.CompletedProcess([], 0, stdout=b'<denied>\n403')
        redirect = subprocess.CompletedProcess([], 0, stdout=b'\n302')
        for response in [subprocess.TimeoutExpired([], 40), sample, redirect]:
            with self.subTest(response=response), patch.object(
                    snapshot.subprocess, 'run', side_effect=[response]) as call:
                _, item = self.observe(live=True)
                self.assertEqual(call.call_count, 1)
                self.assertNotIn('--location', call.call_args[0][0])
                self.assertEqual(item['disposition'], 'error')
                self.assertNotIn('artifact', item)
                self.assertIsNone(item['capturedAt'])
                self.assertTrue(item['actionable'])

    def test_verifiable_live_retrieval_records_its_own_clock(self):
        with patch.object(snapshot, 'fetch', return_value=(self.bytes, 200)):
            _, item = self.observe(live=True)
        self.assertNotEqual(item['capturedAt'], item['originalCapturedAt'])
        self.assertIsNotNone(item['capturedAt'])
        self.assertTrue(item['accepted'])

    def test_unknown_destination_and_modified_manifest_rejected(self):
        with self.assertRaisesRegex(ValueError, '目录'):
            snapshot.run(snapshot.ROOT / 'public', ['cls'], self.raw)
        with self.assertRaisesRegex(ValueError, '标识'):
            snapshot.run(self.out, ['../../test'], None)
        with patch.object(snapshot.subprocess, 'run') as call:
            with self.assertRaisesRegex(ValueError, '白名单'):
                snapshot.fetch(dict(self.item, url='https://example.com'))
            bad = self.raw / 'changed.json'
            bad.write_bytes(b'[]')
            with self.assertRaisesRegex(ValueError, '清单'):
                snapshot.catalog(bad)
            call.assert_not_called()


if __name__ == '__main__':
    unittest.main(verbosity=2)
