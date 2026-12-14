(() => {
  const onContest = () => /^\/contest\/?$/.test(location.pathname);
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  let trigger, host, board, expanded, country = '', scheduled = false;

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function button(text, action, cls) {
    const node = el('button', text, cls);
    node.type = 'button';
    node.onclick = action;
    return node;
  }
  function restore() {
    expanded?.remove();
    expanded = null;
    board?.remove();
    board = null;
    host?.classList.remove('ll-global-hidden');
    trigger?.focus();
  }
  function profile(row) {
    const [rank, key] = row;
    const name = key.slice(key.indexOf(':') + 1);
    const link = el('a', name);
    link.href = 'https://leetcode.' + (key.startsWith('CN-SLUG:') ? 'cn' : 'com') + '/u/' + encodeURIComponent(name) + '/';
    link.dataset.rank = rank;
    link.title = name;
    return link;
  }

  const avatarCache = new Map();
  function avatar(link, key) {
    const frame = el('span', Array.from(link.title)[0] || '?', 'll-avatar');
    frame.setAttribute('aria-hidden', 'true');
    frame.dataset.player = key;
    return frame;
  }

  function paint(frame, url) {
    if (!url || !frame.isConnected) return;
    const image = el('img');
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.onload = () => frame.replaceChildren(image);
    image.src = url;
  }

  // One anonymous GraphQL batch per view. CN slugs can collide with .com usernames.
  async function loadAvatars(container) {
    const frames = [...container.querySelectorAll('.ll-avatar')];
    const fields = [], variables = {}, definitions = [], lookups = [];
    for (const frame of frames) {
      const key = frame.dataset.player;
      if (avatarCache.has(key)) { paint(frame, avatarCache.get(key)); continue; }
      const username = key.slice(key.indexOf(':') + 1);
      const id = 'p' + lookups.length;
      if (key.startsWith('CN-SLUG:')) {
        const reply = await chrome.runtime.sendMessage({type:'LOCAL_LEET_LOOKUP', username, region:'CN'});
        const rank = reply?.result?.user?.globalRank;
        if (!Number.isSafeInteger(rank) || rank < 1) continue;
        fields.push(id + ':globalRanking(page:' + Math.ceil(rank / 25) + '){rankingNodes{dataRegion user{profile{userSlug userAvatar}}}}');
      } else {
        definitions.push('$' + id + ':String!');
        variables[id] = username;
        fields.push(id + ':matchedUser(username:$' + id + '){profile{userAvatar}}');
      }
      lookups.push({frame, key, id, username});
    }
    if (!fields.length || !container.isConnected) return;
    const params = definitions.length ? '(' + definitions.join(',') + ')' : '';
    const response = await fetch('/graphql/', {method:'POST', credentials:'omit',
      headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(10000),
      body:JSON.stringify({query:'query ContestAvatars' + params + '{' + fields.join(' ') + '}', variables})});
    if (!response.ok) return;
    const { data } = await response.json();
    for (const {frame, key, id, username} of lookups) {
      const entry = data?.[id];
      const profile = key.startsWith('CN-SLUG:') ? entry?.rankingNodes?.find(node =>
        node.dataRegion === 'CN' && node.user?.profile?.userSlug === username)?.user.profile : entry?.profile;
      const url = profile?.userAvatar;
      if (typeof url !== 'string' || !/^https:\/\//i.test(url)) continue;
      if (avatarCache.size >= 250) avatarCache.delete(avatarCache.keys().next().value);
      avatarCache.set(key, url);
      paint(frame, url);
    }
  }

  function showMore(snapshotId, opener) {
    const code = country;
    const view = el('dialog', '', 'll-full');
    expanded = view;
    view.setAttribute('aria-label', names.of(code) + ' local ranking');
    const header = el('header');
    header.append(el('h2', names.of(code) + ' · Local Ranking'), button('Close', () => view.close()));
    const table = el('table');
    const head = table.createTHead().insertRow();
    for (const label of ['Rank', 'Contestant', 'Rating']) head.append(el('th', label));
    const body = table.createTBody();
    const controls = el('footer');
    const status = el('span');
    status.setAttribute('role', 'status');
    let current = 0;
    const prev = button('Previous', () => load(current - 1));
    const next = button('Next', () => load(current + 1));
    controls.append(prev, status, next);
    view.append(header, table, controls);
    document.body.append(view);
    view.addEventListener('close', () => { view.remove(); expanded = null; opener.focus(); }, {once: true});
    view.showModal();
    async function load(page) {
      prev.disabled = next.disabled = true;
      status.textContent = 'Loading…';
      try {
        const response = await chrome.runtime.sendMessage({type:'LOCAL_LEET_COUNTRY_PAGE', country:code, snapshotId, page});
        if (!view.isConnected) return;
        if (!response?.ok) throw new Error();
        const { rows, pages } = response.result;
        body.replaceChildren();
        for (const row of rows) {
          const tr = body.insertRow();
          tr.insertCell().textContent = '#' + row[0];
          const player = profile(row);
          player.prepend(avatar(player, row[1]));
          tr.insertCell().append(player);
          tr.insertCell().textContent = row[2].toLocaleString();
        }
        void loadAvatars(body).catch(() => {});
        current = page;
        status.textContent = 'Page ' + (page + 1) + ' of ' + pages;
        prev.disabled = page === 0;
        next.disabled = page + 1 >= pages;
        view.scrollTop = 0;
      } catch { status.textContent = 'Could not load standings. Reopen Local Ranking to retry.'; }
    }
    void load(0);
  }

  async function viewerCountry() {
    async function query(document, variables, credentials) {
      const response = await fetch('/graphql/', {
        method: 'POST', credentials, headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({query: document, variables}), signal: AbortSignal.timeout(6000),
      });
      if (response.ok) return (await response.json()).data;
    }
    const session = await query('query ContestViewer { userStatus { isSignedIn username } }', {}, 'same-origin');
    const viewer = session?.userStatus;
    if (!viewer?.isSignedIn || !viewer.username) return '';
    const data = await query('query ContestCountry($name:String!) { matchedUser(username:$name) { profile { countryCode } } }',
      {name: viewer.username}, 'omit');
    return data?.matchedUser?.profile?.countryCode || '';
  }

  async function open(card) {
    host = card;
    const panel = el('section', '', 'll-local-card');
    panel.setAttribute('aria-label', 'Local Ranking');
    board = panel;
    const header = el('header');
    const global = button('Global Ranking', restore, 'll-global-return');
    header.append(global, el('strong', 'Local Ranking', 'll-bronze'));
    const body = el('div', 'Loading rankings…');
    panel.append(header, body);
    const layout = getComputedStyle(card);
    panel.style.gridArea = layout.gridArea;
    panel.style.flex = layout.flex;
    if (card.parentElement && getComputedStyle(card.parentElement).display.includes('flex')) {
      panel.style.width = layout.width;
      panel.style.maxWidth = '100%';
    }
    card.after(panel);
    card.classList.add('ll-global-hidden');
    global.focus();
    try {
      const response = await chrome.runtime.sendMessage({type:'LOCAL_LEET_LEADERS'});
      if (!panel.isConnected) return;
      if (!response?.ok) throw new Error();
      const { leaders, collectedAt, snapshotId } = response.result;
      const select = el('select');
      select.setAttribute('aria-label', 'Country');
      select.add(new Option('Choose a country', ''));
      for (const code of Object.keys(leaders).sort((a,b) => names.of(a).localeCompare(names.of(b))))
        select.add(new Option(names.of(code), code));
      select.value = '';
      const results = el('div');
      body.replaceChildren(select, results, el('small', new Date(collectedAt).toLocaleDateString(undefined, {dateStyle:'medium'})));
      function render() {
        country = select.value;
        results.replaceChildren();
        if (!country) return;
        const podium = el('div', '', 'll-podium');
        const list = el('div', '', 'll-rows');
        for (const row of leaders[country]) {
          const [rank,,rating] = row;
          const link = profile(row);
          const name = el('strong', link.textContent);
          link.replaceChildren(el('b', '#' + rank), avatar(link, row[1]), name, el('span', rating.toLocaleString()));
          (rank <= 3 ? podium : list).append(link);
        }
        const more = button('Show more', () => showMore(snapshotId, more), 'll-more');
        results.append(podium, list, more);
        void loadAvatars(results).catch(() => {});
      }
      let manual = false;
      select.onchange = () => { manual = true; render(); };
      render();
      const code = await viewerCountry().catch(() => '');
      if (panel.isConnected && !manual && Object.hasOwn(leaders, code)) {
        select.value = code;
        render();
      }
    } catch { body.textContent = 'Rankings unavailable. Switch to Global Ranking and try again.'; }
  }

  function mount() {
    if (!onContest() || (board && !host?.isConnected)) {
      restore();
      trigger?.remove();
    }
    if (!onContest() || trigger?.isConnected) return;
    const label = [...document.querySelectorAll('a,button,span,div,[role="button"]')]
      .find(n => !n.children.length && n.textContent.trim().toLowerCase() === 'global ranking');
    if (!label) return;
    const anchor = label.closest('a,button,[role="button"]') || label;
    let card = anchor.parentElement;
    while (card && !card.matches('main,body,html') &&
      !card.querySelector('a[href*="/u/"]') &&
      !/Attended\s*:/i.test(card.textContent)) card = card.parentElement;
    if (!card || card.matches('main,body,html') || card.querySelector('main,nav,[role="main"]')
        || card.getBoundingClientRect().width > 720) return;
    trigger = button('Local Ranking', event => { event.preventDefault(); event.stopPropagation(); void open(card); }, 'll-bronze');
    anchor.after(trigger);
  }
  function schedule() {
    if (scheduled || (!onContest() && !board && !trigger?.isConnected)) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; mount(); });
  }
  new MutationObserver(schedule).observe(document.documentElement, {childList:true, subtree:true});
  window.addEventListener('popstate', schedule);
  mount();
})();
