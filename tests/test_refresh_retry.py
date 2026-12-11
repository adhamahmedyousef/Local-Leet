import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('refresh_data', Path(__file__).resolve().parents[1] / 'scripts/refresh-data.py')
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)


class RefreshRetryTests(unittest.TestCase):
    def run_attempts(self, outcomes):
        with patch.object(refresh, 'collect') as collect, patch.object(refresh, 'build') as build, \
                patch.object(refresh, 'verify', side_effect=outcomes) as verify, patch.object(refresh.time, 'sleep') as sleep:
            self.addCleanup(lambda: self.assertEqual(collect.call_count, len(outcomes)))
            self.addCleanup(lambda: self.assertEqual(verify.call_count, len(outcomes)))
            self.addCleanup(lambda: self.assertEqual(sleep.call_count, len(outcomes) - 1))
            data, meta = refresh.collect_verified(None)
            self.assertEqual(len(set(call.args[0] for call in collect.call_args_list)), len(outcomes))
            self.assertEqual(data, verify.call_args.args[1])
            self.assertIs(meta, build.return_value)

    def test_fresh_collection_after_source_drift(self):
        self.run_attempts([refresh.SnapshotDrift('changed'), None])

    def test_persistent_drift_blocks_publication(self):
        with self.assertRaises(refresh.SnapshotDrift):
            self.run_attempts([refresh.SnapshotDrift('changed'), refresh.SnapshotDrift('still changed')])

    def test_integrity_failure_is_not_retried(self):
        with self.assertRaisesRegex(ValueError, 'integrity'):
            self.run_attempts([ValueError('integrity')])
