from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import call, patch
import zlib

from localleet.collect import collect, open_database, save_page
from localleet.source import AccessBlocked, Client, SourceError
from test_index import node, page


class CollectorTests(unittest.TestCase):
    def test_invalid_batch_rolls_back_all_its_pages(self):
        first = page([node(1)], 3, 3, 1)
        batch = {2: page([node(2)], 3, 3, 1), 3: page([], 3, 3, 1)}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'raw.sqlite3'
            with patch.object(Client, 'page', side_effect=[first, batch[3], batch[3], batch[3]]) as single, patch.object(
                Client, 'pages', return_value=batch
            ), patch('localleet.collect.time.sleep'), redirect_stdout(io.StringIO()):
                with self.assertRaisesRegex(RuntimeError, 'Empty advertised'):
                    collect(path, workers=1)
            self.assertEqual(single.call_args_list, [call(1), call(3), call(3), call(3)])
            connection = open_database(path)
            self.assertEqual(connection.execute('SELECT number FROM pages').fetchall(), [(1,)])
            connection.close()

    def test_short_intermediate_page_is_retried_alone_before_saving(self):
        first = page([node(1), node(2)], 3, 5, 2)
        short = page([node(3)], 3, 5, 2)
        recovered = page([node(3), node(4)], 3, 5, 2)
        last = page([node(5)], 3, 5, 2)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'raw.sqlite3'
            with patch.object(Client, 'page', side_effect=[first, recovered]) as single, patch.object(
                Client, 'pages', return_value={2: short, 3: last}
            ) as batch, patch('localleet.collect.time.sleep'), redirect_stdout(io.StringIO()):
                collect(path, workers=1)
            self.assertEqual(single.call_args_list, [call(1), call(2)])
            batch.assert_called_once_with([2, 3])
            connection = open_database(path)
            raw = connection.execute('SELECT payload FROM pages WHERE number=2').fetchone()[0]
            connection.close()
            self.assertEqual(json.loads(zlib.decompress(raw)), recovered)

    def test_short_first_page_is_retried_before_saving(self):
        short = page([node(1)], 2, 3, 2)
        recovered = page([node(1), node(2)], 2, 3, 2)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'raw.sqlite3'
            with patch.object(Client, 'page', side_effect=[short, recovered]) as single, patch(
                'localleet.collect.time.sleep'
            ), redirect_stdout(io.StringIO()):
                collect(path, workers=1, max_pages=1)
            self.assertEqual(single.call_args_list, [call(1), call(1)])
            connection = open_database(path)
            raw = connection.execute('SELECT payload FROM pages WHERE number=1').fetchone()[0]
            connection.close()
            self.assertEqual(json.loads(zlib.decompress(raw)), recovered)

    def test_client_batch_contract(self):
        client = Client()
        with patch.object(client, "request", return_value={
            "data": {"p1": page([node(1)]), "p2": page([node(2)])}
        }) as request:
            self.assertEqual(list(client.pages([1, 2])), [1, 2])
            document = request.call_args.args[0]
            self.assertIn("p1: globalRanking(page: 1)", document)
            self.assertIn("p2: globalRanking(page: 2)", document)
        with self.assertRaises(ValueError):
            client.pages(list(range(21)))

    def test_client_rejects_missing_page(self):
        with patch.object(Client, "request", return_value={"data": {}}):
            with self.assertRaises(SourceError):
                Client().pages([1])

    def test_collector_resumes_and_marks_complete(self):
        pages = {i: page([node(i)], 3, 3, 1) for i in range(1, 4)}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "raw.sqlite3"
            connection = open_database(path)
            save_page(connection, 1, pages[1])
            save_page(connection, 2, pages[2])
            connection.close()
            with patch.object(Client, "page", return_value=pages[1]), patch.object(
                Client, "pages", side_effect=lambda numbers: {i: pages[i] for i in numbers}
            ) as fetch, redirect_stdout(io.StringIO()):
                collect(path, workers=1)
            self.assertEqual(fetch.call_args.args[0], [3])
            connection = open_database(path)
            self.assertEqual(dict(connection.execute("SELECT key,value FROM metadata"))["status"],
                             "collected")
            connection.close()

    def test_access_denial_stops_without_retry_and_preserves_pages(self):
        first = page([node(1)], 3, 3, 1)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "raw.sqlite3"
            with patch.object(Client, "page", return_value=first), patch.object(
                Client, "pages", side_effect=AccessBlocked("HTTP 429")
            ) as fetch, redirect_stdout(io.StringIO()):
                with self.assertRaises(AccessBlocked):
                    collect(path, workers=1)
            self.assertEqual(fetch.call_count, 1)
            connection = open_database(path)
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM pages").fetchone()[0], 1)
            self.assertEqual(dict(connection.execute("SELECT key,value FROM metadata"))["status"],
                             "blocked")
            connection.close()

    def test_changed_first_page_refuses_mixed_generation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "raw.sqlite3"
            connection = open_database(path)
            save_page(connection, 1, page([node(1)]))
            connection.close()
            with patch.object(Client, "page", return_value=page([node(1, rating="1999")])):
                with self.assertRaisesRegex(RuntimeError, "changed"):
                    collect(path, workers=1)


if __name__ == "__main__":
    unittest.main()
