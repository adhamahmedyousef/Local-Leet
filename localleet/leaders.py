"""Build country standings once per snapshot for lightweight leaderboard reads."""
import gzip
import hashlib
import json


def country_tables(folder, descriptors):
    countries = {}
    for shard in descriptors:
        with gzip.open(folder / f'{shard}.json.gz', 'rt', encoding='utf-8') as stream:
            for key, (_, rank, country, rating) in json.load(stream).items():
                if country:
                    countries.setdefault(country, []).append([rank, key, round(float(rating))])
    leaders, tables = {}, {}
    for country, rows in countries.items():
        rows.sort(key=lambda row: row[0])
        leaders[country] = [row for row in rows[:10] if row[0] <= 10]
        raw = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()
        data = gzip.compress(raw, compresslevel=6, mtime=0)
        (folder / f'country-{country}.json.gz').write_bytes(data)
        tables[country] = {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
    return leaders, tables
