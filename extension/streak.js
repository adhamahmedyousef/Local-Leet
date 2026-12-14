(() => {
  const demo = location.protocol === 'file:' && document.body.hasAttribute('data-streak-demo');
  const dataset = new Map(), avatars = new Map();
  if (demo) window.streakChunk = (key, data) => dataset.set(key, Promise.resolve(data));
  const fmt = n => n.toLocaleString('en-US');
  function el(tag, text, cls) {
    const node=document.createElement(tag);
    if(text!=null) node.textContent=text;
    if(cls) node.className=cls;
    return node;
  }
  let version, refreshAfterClose=false;
  async function remote(key,id) {
    const reply=await chrome.runtime.sendMessage({type:'LOCAL_LEET_STREAK',key,version:id});
    if(!reply?.ok) throw Error('Streak update unavailable');
    return reply.result;
  }
  async function load(key) {
    if(!dataset.has(key)) {
      const promise=version && key!=='avatars' ? remote(key,version) : demo ? new Promise((resolve,reject)=>{
        const script=el('script');script.src='Local-Leet-Streak/streak-pages/'+key+'.js';
        script.onload=()=>{script.remove();resolve(dataset.get(key));};
        script.onerror=()=>{script.remove();reject(Error('File unavailable'));};document.head.append(script);
      }) : fetch(chrome.runtime.getURL('streak-pages/'+key+'.js')).then(async response=>{
        if(!response.ok) throw Error('File unavailable');
        const raw=await response.text(), prefix='streakChunk('+JSON.stringify(key)+',';
        if(!raw.startsWith(prefix)||!raw.endsWith(');')) throw Error('Invalid file');
        return JSON.parse(raw.slice(prefix.length,-2));
      });
      if(dataset.size>18) dataset.delete(dataset.keys().next().value);
      dataset.set(key,promise.catch(err=>{dataset.delete(key);throw err;}));
    }
    return dataset.get(key);
  }
  async function find(name) {
    const key=name.toLowerCase(),digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    const records=await load('find-'+new Uint8Array(digest)[0]);
    return Object.hasOwn(records,key)?records[key]:{};
  }
  function paint(frame,url) {
    if(!frame.isConnected || !url || !/^https:\/\//i.test(url)) return;
    const img=el('img');img.alt='';img.referrerPolicy='no-referrer';
    img.onload=()=>frame.replaceChildren(img);img.src=url;
  }
  async function photos(frames) {
    const seeds=await load('avatars').catch(()=>({}));
    const missing=[];
    for(const item of frames) {
      const key=item.region+':'+item.name,url=avatars.get(key)||seeds[key];
      if(url) paint(item.frame,url);else missing.push(item);
    }
    if(!missing.length||!frames[0]?.frame.isConnected) return;
    for(const region of ['US','CN']) {
      const group=missing.filter(x=>x.region===region);
      if(!group.length) continue;
      const fields=group.map(({name},i)=>region==='US'?'u'+i+':matchedUser(username:'+JSON.stringify(name)+'){profile{userAvatar}}':'u'+i+':userProfilePublicProfile(userSlug:'+JSON.stringify(name)+'){profile{userAvatar}}');
      try{
        const res=await fetch((region==='CN'?'https://leetcode.cn':'https://leetcode.com')+'/graphql/',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'{'+fields.join(' ')+'}'}),signal:AbortSignal.timeout(8500)});
        if(!res.ok) continue;
        const data=(await res.json()).data;
        group.forEach(({region,name,frame},i)=>{const url=data?.['u'+i]?.profile?.userAvatar;if(url){if(avatars.size>400) avatars.clear();avatars.set(region+':'+name,url);paint(frame,url);}});
      }catch{}
    }
  }
  let host,dialog,activePath,anchor,requestId=0;
  function close(){if(dialog?.open) dialog.close();}
  async function openBoard(mode,user,entry,opener) {
    close();
    const modal=el('dialog',null,'ll-streak-dialog');dialog=modal;
    const country = mode.startsWith('local-') ? mode.slice(6) : 'EG';
    const title = mode==='global' ? 'Global' : new Intl.DisplayNames(['en'],{type:'region'}).of(country);
    const heading=el('h2',title+' streak ranking');
    const closeBtn=el('button','×','ll-x');closeBtn.setAttribute('aria-label','Close rankings');closeBtn.onclick=()=>modal.close();
    const header=el('header');header.append(heading,closeBtn);
    const form=el('form'),input=el('input'),search=el('button','Search');
    input.type='search';input.placeholder='Find a username';input.setAttribute('aria-label','Find an exact username');input.maxLength=100;
    form.append(input,search);
    const feedback=el('div',null,'ll-note');feedback.setAttribute('role','status');
    const list=el('ol'),scroll=el('div',null,'ll-scroll');scroll.append(list);
    const prev=el('button','Previous'),next=el('button','Next'),first=el('button','Top 20'),home=el('button','Profile rank'),pageLabel=el('span');
    const footer=el('footer');footer.append(first,home,pageLabel,prev,next);
    modal.setAttribute('aria-label',heading.textContent);modal.append(header,form,feedback,scroll,footer);
    modal.addEventListener('close',()=>{modal.remove();if(dialog===modal){dialog=null;if(opener.isConnected)opener.focus();if(refreshAfterClose){refreshAfterClose=false;refreshSnapshot();}}},{once:true});
    modal.onclick=e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();}};
    document.body.append(modal);modal.showModal();
    let page=0,selected=entry[0],sequence=0,searchId=0;
    async function display(target,position=null) {
      const token=++sequence;prev.disabled=next.disabled=true;
      try {
        const counts=await load('counts'),block=counts.block;
        const date=new Date(counts.collectedAt).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
        const total=counts[mode], pages=Math.ceil(total/20);
        const dest=Math.max(0,Math.min(pages-1,target)),start=dest*20;
        const chunk=await load(mode+'-'+Math.floor(start/block));
        if(token!==sequence||!modal.open)return;
        page=dest;selected=position;list.replaceChildren();const frames=[];
        chunk.slice(start%block,start%block+20).forEach(([rank,region,name,days],i)=>{
          const row=el('li');if(position===start+i)row.className='ll-selected';
          const num=el('span','#'+fmt(rank),rank<=10?'ll-place ll-gold':'ll-place');
          const avatar=el('span',Array.from(name)[0].toUpperCase(),'ll-face');avatar.setAttribute('aria-hidden','true');
          const link=el('a',name);link.href='https://leetcode.'+(region==='CN'?'cn':'com')+'/u/'+encodeURIComponent(name)+'/';
          const streak=el('span',fmt(days)+' days','ll-days');row.append(num,avatar,link,streak);list.append(row);frames.push({frame:avatar,region,name});
        });
        feedback.textContent=fmt(total)+' accounts with streak data · '+date;
        pageLabel.textContent=fmt(page+1)+' / '+fmt(pages);prev.disabled=page===0;next.disabled=page===pages-1;
        scroll.scrollTop=0;list.querySelector('.ll-selected')?.scrollIntoView({block:'nearest'});
        void photos(frames);
      }catch{if(token===sequence)feedback.textContent='Could not load this page. Try again.';}
    }
    function navigate(p,id){searchId++;void display(p,id);}
    prev.onclick=()=>navigate(page-1);next.onclick=()=>navigate(page+1);first.onclick=()=>navigate(0);home.onclick=()=>navigate(Math.floor(entry[0]/20),entry[0]);
    form.onsubmit=async event=>{
      event.preventDefault();const name=input.value.trim(),token=++searchId;
      if(!name)return;
      try {
        const matches=await find(name);if(token!==searchId||!modal.open)return;
        const options=Object.entries(matches).filter(([,r])=>r[mode]);
        if(!options.length){feedback.textContent='No match for “'+name+'” in this ranking.';return;}
        if(options.length>1){
          feedback.replaceChildren('Choose profile ');
          for(const [region,r] of options){const choice=el('button',region==='CN'?'leetcode.cn':'leetcode.com');choice.onclick=()=>navigate(Math.floor(r[mode][0]/20),r[mode][0]);feedback.append(choice);}return;
        }
        const pos=options[0][1][mode][0];await display(Math.floor(pos/20),pos);
      }catch{feedback.textContent='Search unavailable. Try again.';}
    };
    await display(Math.floor(selected/20),selected);
  }
  function locate(){
    const walker=document.createTreeWalker(document.querySelector('main')||document.body,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      if(!/^\s*All[-‑ ]time max streak\s*:?/i.test(walker.currentNode.data)) continue;
      let node=walker.currentNode.parentElement;
      while(node&&node.textContent.length<100){
        if(/^All[-‑ ]time max streak\s*:\s*[\d,]+$/i.test(node.textContent.trim())&&node.getClientRects().length)return node;
        node=node.parentElement;
      }
    }
  }
  function matchMetricStyle(){
    if(!anchor?.isConnected || !host)return;
    const walker=document.createTreeWalker(anchor,NodeFilter.SHOW_TEXT);
    let label=anchor, value=anchor;
    while(walker.nextNode()){
      const text=walker.currentNode;
      if(/All[-‑ ]time max streak/i.test(text.data))label=text.parentElement;
      if(/[0-9]/.test(text.data))value=text.parentElement;
    }
    const style=getComputedStyle(label),number=getComputedStyle(value);
    for(const prop of ['fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing','color']){
      host.style[prop]=style[prop];
    }
    host.style.setProperty('--ll-streak-number',number.color);
    host.style.setProperty('--ll-streak-weight',number.fontWeight);
  }
  async function sync(){
    const user=demo?{region:'US',username:'Adham0X1Star'}:globalThis.LocalLeetProfile?.profileIdentity(location.href);
    if(activePath===location.pathname&&anchor?.isConnected&&(!host||host.isConnected))return;
    close();host?.remove();host=null;anchor=null;const token=++requestId;
    if(!user)return;
    anchor=locate();if(!anchor)return;
    activePath=location.pathname;
    if(!demo) {
      const latest=await remote('version').catch(()=>null);
      if(token!==requestId)return;
      if(latest!==version){version=latest;dataset.clear();}
    }
    const record=(await find(user.username).catch(()=>({})))[user.region];
    if(token!==requestId||!anchor?.isConnected||!record)return;
    host=el('span',null,'ll-streak-inline');
    const local = Object.keys(record).find(key => /^local(?:-[A-Z]{2})?$/.test(key));
    for(const [mode,label] of [[local,'Local'],['global','Global']]){
      if(!record[mode])continue;
      const btn=el('button',label+' ');btn.append(el('strong','#'+fmt(record[mode][1])));btn.setAttribute('aria-haspopup','dialog');
      btn.onclick=()=>openBoard(mode,user,record[mode],btn);host.append(btn);
    }
    matchMetricStyle();
    anchor.after(host);
  }
  let pending=false;function schedule(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;void sync();});}}
  new MutationObserver(schedule).observe(document.body,{subtree:true,childList:true,characterData:true});
  const theme=new MutationObserver(matchMetricStyle);
  for(const root of [document.documentElement,document.body])theme.observe(root,{attributes:true,attributeFilter:['class','data-theme','style']});
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',matchMetricStyle);
  function refreshSnapshot(){
    requestId++;activePath=null;dataset.clear();schedule();
  }
  if(!demo) chrome.storage.onChanged.addListener((changes,area)=>{
    const change=changes.localLeetUpdates;
    const next=change?.newValue?.active;
    if(area==='local' && next?.streakIndex && (next.snapshotId!==version || !host)){
      if(dialog?.open)refreshAfterClose=true;
      else refreshSnapshot();
    }
  });
  window.addEventListener('popstate',schedule);schedule();
})();
