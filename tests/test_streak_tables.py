import gzip
import json
from pathlib import Path
import tempfile
import unittest
from localleet.streaks import write_streaks


class StreakTablesTest(unittest.TestCase):
    def test_counts_include_zero_and_ties_share_rank(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            rows = [('US','A',4,'EG'), ('CN','B',4,'EG'), ('US','C',0,'EG'), ('US','D',8,'IN')]
            write_streaks(folder, rows, '2026-12-11T00:00:00Z')
            def read(key):
                return json.loads(gzip.decompress((folder / ('streak-' + key + '.json.gz')).read_bytes()))
            self.assertEqual(read('index')['counts'], {'global':4,'local-EG':3,'local-IN':1})
            self.assertEqual(read('local-IN-0'), [[1,'US','D',8]])
            self.assertEqual([r[0] for r in read('local-EG-0')], [1,1,3])
            self.assertEqual([r[0] for r in read('global-0')], [1,2,2,4])
