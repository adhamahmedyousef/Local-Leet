import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {createStreakReader} from '../extension/streak-service.js';

test('streak lookup pins counts and pages to the chosen contest snapshot and checks integrity', async () => {
    const files=new Map();
    function file(path,obj){
      const bytes=gzipSync(JSON.stringify(obj));
      files.set(path,bytes);
      return {bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
    }
    function snapshot(id,total,date){
      const prefix='snapshots/'+id+'/streak-';
      const rows=file(prefix+'local-IN-0.json.gz',[[1,'US','sample',total]]);
      const streakIndex=file(prefix+'index.json.gz',{collectedAt:date,block:5000,counts:{'local-IN':total,global:total},files:{'local-IN-0':rows}});
      return {meta:{collectedAt:date,snapshotId:id,streakIndex}};
    }
    const older=snapshot('a'.repeat(64),1435,'2026-12-10T00:00:00Z');
    const newer=snapshot('b'.repeat(64),1440,'2026-12-11T00:00:00Z');
    let active=[older];
    const handle=createStreakReader({getSnapshots:async()=>active,check:async()=>{},request:async path=>files.get(path)});
    function read(key,s=older){
      return handle({key,version:s.meta.snapshotId});
    }
    assert.equal(await read('version'),older.meta.snapshotId);
    active=[newer,older];
    assert.equal(await read('version'),newer.meta.snapshotId);
    assert.equal((await read('counts'))['local-IN'],1435);
    assert.equal((await read('counts',newer))['local-IN'],1440);
    assert.equal((await read('local-IN-0',newer))[0][3],1440);
    files.get('snapshots/'+newer.meta.snapshotId+'/streak-local-IN-0.json.gz')[0]^=1;
    await assert.rejects(read('local-IN-0',newer),/integrity/);
    active=[newer];
    await assert.rejects(read('counts'),/expired/);
});
