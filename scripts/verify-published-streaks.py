"""Check the publicly served streak tables using the same files as the popup."""
import argparse
import gzip
import json
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from localleet.publish import DATA_ROOT, digest, download


def verify_published(expected, username):
    for attempt in range(12):
        pointer = json.loads(download(DATA_ROOT + 'current.json?t=' + str(time.time_ns()), 2048))
        if pointer['snapshotId'] == expected:
            break
        if attempt == 11:
            raise ValueError('Pages is still serving a different snapshot')
        time.sleep(10)
    root = DATA_ROOT + 'snapshots/' + expected + '/'

    def read(name, size, checksum):
        raw = download(root + name, size)
        if len(raw) != size or digest(raw) != checksum:
            raise ValueError('Integrity check failed for ' + name)
        return json.loads(gzip.decompress(raw) if name.endswith('.gz') else raw)

    meta = read('metadata.json', pointer['metadataBytes'], pointer['metadataSha256'])

    def streak_file(key, descriptor):
        return read('streak-' + key + '.json.gz', descriptor['bytes'], descriptor['sha256'])

    index = streak_file('index', meta['streakIndex'])
    if index['collectedAt'] != meta['collectedAt']:
        raise ValueError('Contest and streak dates differ')

    def part(key):
        return streak_file(key, index['files'][key])

    def check_user(name, region):
        key = name.lower()
        shard = 'find-' + str(int(digest(key.encode())[:2], 16))
        entry = part(shard).get(key, {}).get(region, {})
        result = {}
        for scope, (position, rank) in entry.items():
            block, offset = divmod(position, index['block'])
            row = part(f'{scope}-{block}')[offset]
            if row[:2] != [rank, region] or row[2].lower() != key:
                raise ValueError('Rank lookup mismatch for ' + name)
            result[scope] = {'rank': rank, 'days': row[3], 'accounts': index['counts'][scope]}
        return result

    for scope in ('local-EG', 'local-IN'):
        _, region, name, _ = part(scope + '-0')[0]
        entry = check_user(name, region)
        if entry[scope]['rank'] != 1 or 'global' not in entry:
            raise ValueError('Country and global lookup mismatch')
    if username:
        result = check_user(username, 'US')
        print(json.dumps({username: result, 'collectedAt': index['collectedAt']}, indent=2))
        if 'global' not in result or 'local-EG' not in result:
            raise ValueError('Requested profile missing from Egypt or global streak rankings')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshot')
    parser.add_argument('--username')
    args = parser.parse_args()
    verify_published(args.snapshot, args.username)
