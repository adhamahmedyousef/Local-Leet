"""Build immutable global and Egypt streak tables alongside one contest snapshot."""
from collections import defaultdict
import gzip
import hashlib
import json
import re

BLOCK = 5000
KEY = re.compile(r"(?:find|local|global)-[0-9]{1,5}$")


def pack(folder, name, value):
    raw = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode()
    data = gzip.compress(raw, compresslevel=5, mtime=0)
    (folder / (name + '.json.gz')).write_bytes(data)
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def public_egypt_days(client, names):
    values = {}
    for start in range(0, len(names), 20):
        batch = names[start:start + 20]
        fields = [f'u{i}:matchedUser(username:{json.dumps(name)})'
                  '{username userCalendar{allTimeMaxStreak}}' for i, name in enumerate(batch)]
        data = client.request('{' + ' '.join(fields) + '}', profile_calendars=True)['data']
        for i, name in enumerate(batch):
            user = data[f'u{i}']
            if user and user['username'].lower() == name.lower() and user.get('userCalendar'):
                days = user['userCalendar']['allTimeMaxStreak']
                if days is not None:
                    if type(days) is not int or days < 0:
                        raise ValueError('Invalid profile streak')
                    values[name] = days
    return values


def write_streaks(folder, records, collected_at):
    files = {}
    lookups = defaultdict(dict)
    counts = {}
    for scope in ('global', 'local'):
        ranked = sorted(((-days, region, name) for region, name, days, country in records
                         if scope == 'global' or country == 'EG'))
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
