import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {registerStreakData} from '../extension/streak-service.js';

test('streak lookup pins counts and pages to the chosen contest snapshot and checks integrity', async () => {
  let receive;
  const runtime = {id:'test',onMessage:{addListener(fn){receive=fn;}}};
  const original=globalThis.chrome;
  globalThis.chrome={runtime};
  try {
    const files=new Map();
    function file(path,obj){
      const bytes=gzipSync(JSON.stringify(obj));
      files.set(path,bytes);
      return {bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
    }
    function snapshot(id,total,date){
      const prefix='snapshots/'+id+'/streak-';
      const rows=file(prefix+'local-0.json.gz',[[1,'US','sample',total]]);
      const streakIndex=file(prefix+'index.json.gz',{collectedAt:date,block:5000,counts:{local:total,global:total},files:{'local-0':rows}});
      return {meta:{collectedAt:date,snapshotId:id,streakIndex}};
    }
    const older=snapshot('a'.repeat(64),1435,'2026-12-10T00:00:00Z');
    const newer=snapshot('b'.repeat(64),1440,'2026-12-11T00:00:00Z');
    let active=[older];
    registerStreakData({getSnapshots:async()=>active,check:async()=>{},request:async path=>files.get(path)});
    function read(key,s=older){
      return new Promise(resolve=>receive({type:'LOCAL_LEET_STREAK',key,version:s.meta.snapshotId},{id:'test',url:'https://leetcode.com/u/sample/'},resolve));
    }
    assert.equal((await read('version')).data,older.meta.snapshotId);
    active=[newer,older];
    assert.equal((await read('version')).data,newer.meta.snapshotId);
    assert.equal((await read('counts')).data.local,1435);
    assert.equal((await read('counts',newer)).data.local,1440);
    assert.equal((await read('local-0',newer)).data[0][3],1440);
    files.get('snapshots/'+newer.meta.snapshotId+'/streak-local-0.json.gz')[0]^=1;
    assert.equal((await read('local-0',newer)).ok,false);
    active=[newer];
    assert.equal((await read('counts')).ok,false);
  } finally {globalThis.chrome=original;}
});
