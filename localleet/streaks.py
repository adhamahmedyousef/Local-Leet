"""Build immutable global and country streak tables alongside one contest snapshot."""
from collections import defaultdict
import gzip
import hashlib
import json
import re

BLOCK = 5000
KEY = re.compile(r"(?:find|local(?:-[A-Z]{2})?|global)-[0-9]{1,5}$")


def pack(folder, name, value):
    raw = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()
    data = gzip.compress(raw, compresslevel=5, mtime=0)
    (folder / (name + '.json.gz')).write_bytes(data)
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def write_streaks(folder, records, collected_at):
    files = {}
    lookups = defaultdict(dict)
    counts = {}
    groups = {'global': []}
    for region, name, days, country in records:
        row = (-days, region, name)
        groups['global'].append(row)
        if country:
            groups.setdefault('local-' + country, []).append(row)
    for scope, ranked in groups.items():
        ranked.sort()
        counts[scope] = len(ranked)
        previous = None
        block = []
        for i, (negative, region, name) in enumerate(ranked):
            if previous != negative:
                rank = i + 1
                previous = negative
            key = name.lower()
            shard = hashlib.sha256(key.encode()).digest()[0]
            entry = lookups[shard].setdefault(key, {}).setdefault(region, {})
            if scope in entry:
                raise ValueError('Ambiguous streak lookup')
            entry[scope] = [i, rank]
            block.append([rank, region, name, -negative])
            if len(block) == BLOCK or i + 1 == len(ranked):
                part = f'{scope}-{i // BLOCK}'
                files[part] = pack(folder, 'streak-' + part, block)
                block = []
    for shard, entries in lookups.items():
        part = f'find-{shard}'
        files[part] = pack(folder, 'streak-' + part, entries)
    return pack(folder, 'streak-index', dict(counts=counts, files=files, block=BLOCK, collectedAt=collected_at))
