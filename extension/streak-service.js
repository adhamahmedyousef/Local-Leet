import {HASH, readBounded, sha256} from './data-validation.js';

export function registerStreakData(updates) {
  let indexId, indexPromise;
  async function read(snapshot, key, descriptor) {
    if (!descriptor || !HASH.test(descriptor.sha256) || !Number.isSafeInteger(descriptor.bytes)
        || descriptor.bytes < 1 || descriptor.bytes > 2_000_000) throw Error('Invalid streak file');
    const bytes = await updates.request('snapshots/'+snapshot.meta.snapshotId+'/streak-'+key+'.json.gz',descriptor.bytes);
    if (bytes.byteLength!==descriptor.bytes || await sha256(bytes)!==descriptor.sha256) throw Error('Streak integrity check failed');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(new TextDecoder().decode(await readBounded(new Response(stream), 8_000_000)));
  }
  async function handle(message) {
    const snapshots = await updates.getSnapshots();
    if(message.key==='version') {
      void updates.check().catch(()=>{});
      return snapshots[0]?.meta.streakIndex ? snapshots[0].meta.snapshotId : null;
    }
    const snapshot = snapshots.find(s=>s.meta.snapshotId===message.version && s.meta.streakIndex);
    if(!snapshot) throw Error('Snapshot expired');
    if(indexId!==message.version || !indexPromise) {
      indexId=message.version;
      indexPromise=read(snapshot,'index',snapshot.meta.streakIndex);
    }
    const pending=indexPromise;
    let index;
    try {index=await pending;} catch(error){if(indexPromise===pending) indexPromise=null;throw error;}
    if(index.collectedAt!==snapshot.meta.collectedAt || index.block!==5000) throw Error('Snapshot mismatch');
    if(message.key==='counts') return {...index.counts,block:index.block,collectedAt:index.collectedAt};
    if(!/^(local|global|find)-[0-9]{1,5}$/.test(message.key)) throw Error('Invalid key');
    if(!Object.hasOwn(index.files,message.key) && message.key.startsWith('find-')) return {};
    return read(snapshot,message.key,index.files[message.key]);
  }
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if(message?.type!=='LOCAL_LEET_STREAK' || sender.id!==chrome.runtime.id ||
       !/^https:\/\/(www\.)?leetcode\.(com|cn)\//.test(sender.url||'')) return;
    handle(message).then(data=>reply({ok:true,data}),()=>reply({ok:false}));
    return true;
  });
}
