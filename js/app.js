/* Playtest Control: single-file SPA, no build step. */
'use strict';

(() => {
  // ---------------------------------------------------------------- basics
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const h = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name) => '<svg><use href="#i-' + name + '"/></svg>';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem('playtest.' + key);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try { localStorage.setItem('playtest.' + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
    },
  };

  // ---------------------------------------------------------------- game data
  const CLASSES = {
    1: ['WAR', 'Warrior', 'tank'], 2: ['CLR', 'Cleric', 'healer'], 3: ['PAL', 'Paladin', 'tank'],
    4: ['RNG', 'Ranger', 'melee'], 5: ['SHD', 'Shadow Knight', 'tank'], 6: ['DRU', 'Druid', 'healer'],
    7: ['MNK', 'Monk', 'melee'], 8: ['BRD', 'Bard', 'bard'], 9: ['ROG', 'Rogue', 'melee'],
    10: ['SHM', 'Shaman', 'healer'], 11: ['NEC', 'Necromancer', 'caster'], 12: ['WIZ', 'Wizard', 'caster'],
    13: ['MAG', 'Magician', 'caster'], 14: ['ENC', 'Enchanter', 'caster'],
  };
  const RACES = {
    1: 'Human', 2: 'Barbarian', 3: 'Erudite', 4: 'Wood Elf', 5: 'High Elf', 6: 'Dark Elf', 7: 'Half Elf',
    8: 'Dwarf', 9: 'Troll', 10: 'Ogre', 11: 'Halfling', 12: 'Gnome', 128: 'Iksar',
  };
  const RELOADS = [
    ['rules', 'Rules'], ['merchants', 'Merchants'], ['loot', 'Loot'], ['doors', 'Doors'], ['objects', 'Objects'],
    ['ground_spawns', 'Ground spawns'], ['zone_points', 'Zone points'], ['npc_spells', 'NPC spells'],
    ['npc_emotes', 'NPC emotes'], ['skill_caps', 'Skill caps'], ['commands', 'Commands'], ['variables', 'Variables'],
    ['content_flags', 'Content flags'], ['level_mods', 'Level mods'],
  ];
  // One-tap commands for a character. self: it targets itself while the command runs.
  const PRESETS = [
    { label: 'Full health', sub: '#set hp_full', cmd: '#set hp_full', self: true, icon: 'plus' },
    { label: 'Full mana', sub: '#set mana_full', cmd: '#set mana_full', self: true, icon: 'bolt' },
    { label: 'God mode on', sub: '#set god_mode on', cmd: '#set god_mode on', self: true, icon: 'star' },
    { label: 'God mode off', sub: '#set god_mode off', cmd: '#set god_mode off', self: true, icon: 'star' },
    { label: 'Invulnerable on', sub: '#set invulnerable on', cmd: '#set invulnerable on', self: true, icon: 'lock' },
    { label: 'Invulnerable off', sub: '#set invulnerable off', cmd: '#set invulnerable off', self: true, icon: 'lock' },
    { label: 'Max skills', sub: '#set skill_all_max', cmd: '#set skill_all_max', self: true, icon: 'spark' },
    { label: 'Bind here', sub: '#set bind_point', cmd: '#set bind_point', self: true, icon: 'pin' },
    { label: '+1000 platinum', sub: '#givemoney 1000', cmd: '#givemoney 1000', self: true, icon: 'plus' },
    { label: 'Save now', sub: '#save', cmd: '#save', self: true, icon: 'check' },
    { label: 'Kill target', sub: '#kill (their target)', cmd: '#kill', self: false, icon: 'alert', danger: true, confirm: 'Kill whatever {name} has targeted?' },
    { label: 'Depop target', sub: '#depop (their target)', cmd: '#depop', self: false, icon: 'trash', danger: true },
  ];
  // Run with the character's own target (^pull takes it). The replies land
  // in the character's chat, in game.
  const BOT_PRESETS = [
    { label: 'Ready check', sub: '^ready', cmd: '^ready' },
    { label: 'Set camp here', sub: '^setcamp', cmd: '^setcamp' },
    { label: 'Camp & pulls', sub: '^setcamp show', cmd: '^setcamp show' },
    { label: 'Pull their target', sub: '^pull (their target)', cmd: '^pull' },
    { label: 'Auto-pull on', sub: '^pull auto', cmd: '^pull auto' },
    { label: 'Auto-pull off', sub: '^pull auto off', cmd: '^pull auto off' },
    { label: 'Cancel pulls', sub: '^pull cancel', cmd: '^pull cancel' },
    { label: 'Clear camp', sub: '^setcamp clear', cmd: '^setcamp clear' },
    // ^botcamp logs the bots out -- not the camp above ("^camp" is its alias).
    { label: 'Log bots out', sub: '^botcamp spawned', cmd: '^botcamp spawned' },
    { label: 'Disband raid', sub: '^disbandraid', cmd: '^disbandraid' },
  ];

  const classInfo = (id) => CLASSES[id] || ['?', 'Class ' + id, ''];
  const raceName = (id) => RACES[id] || ('Race ' + id);
  const badge = (classId, extra) => {
    const c = classInfo(classId);
    return '<span class="badge c-' + c[2] + (extra ? ' ' + extra : '') + '">' + h(c[0]) + '</span>';
  };
  const npcRole = (n) => {
    if (n.class === 41 || n.merchant) return 'Merchant';
    if (n.class === 40) return 'Banker';
    if (n.class >= 20 && n.class <= 35) return 'Trainer';
    return '';
  };
  const fmtCoord = (v) => (Math.round(v * 10) / 10).toString();
  const timeAgo = (ts) => {
    const s = Math.max(0, Math.round(Date.now() / 1000 - ts));
    if (s < 60) return s + 's ago';
    if (s < 3600) return Math.round(s / 60) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    return Math.round(s / 86400) + 'd ago';
  };

  // ---------------------------------------------------------------- state
  const S = {
    tab: store.get('tab', 'players'),
    status: null,
    active: store.get('active', ''),
    zonesCatalog: null,
    meta: null,
    races: {},
    recent: null,
    form: Object.assign(
      { class: 2, level: 50, tier: 'group', race: 0, gender: '', name: '', account: '', newAccount: false, newName: '', password: '', bots: '', raidGroups: 12 },
      store.get('form', {})
    ),
    build: null,
    log: store.get('log', []),
    bookmarks: store.get('bookmarks', []),
    history: store.get('history', {}),
    cmdHistory: store.get('cmdHistory', []),
    pollTimer: null,
    refreshing: false,
  };

  // ---------------------------------------------------------------- api
  async function api(path, opts) {
    opts = opts || {};
    const init = { method: opts.method || 'GET', headers: { Accept: 'application/json' }, credentials: 'same-origin' };
    if (init.method !== 'GET') init.headers['X-Playtest'] = '1';
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch('api/' + path, init);
    } catch (e) {
      throw apiError('network', 'Cannot reach the panel. Is Apache running?');
    }
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (res.status === 401 && !opts.loginCall) {
      showLogin();
      throw apiError('unauthorized', 'Log in first.');
    }
    if (!res.ok) {
      throw apiError((data && data.error) || 'http_' + res.status, (data && data.message) || ('HTTP ' + res.status));
    }
    return data;
  }
  function apiError(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
  }
  const post = (path, body) => api(path, { method: 'POST', body: body });

  // ---------------------------------------------------------------- toasts, log
  function toast(message, kind, action) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = icon(kind === 'bad' ? 'alert' : 'check') + '<span>' + h(message) + '</span>';
    if (action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = action.label;
      b.addEventListener('click', () => { dismiss(); action.fn(); });
      el.appendChild(b);
    }
    $('#toasts').appendChild(el);
    let gone = false;
    function dismiss() {
      if (gone) return;
      gone = true;
      el.classList.add('out');
      setTimeout(() => el.remove(), 260);
    }
    setTimeout(dismiss, action ? 7000 : 3800);
  }

  function logAction(text, ok) {
    S.log.unshift({ t: Math.round(Date.now() / 1000), text: text, ok: !!ok });
    S.log = S.log.slice(0, 60);
    store.set('log', S.log);
    if (S.tab === 'server') renderServerLog();
  }

  // Runs an action, toasts and logs the outcome. Returns the reply (or null).
  async function act(label, fn, opts) {
    opts = opts || {};
    try {
      const r = await fn();
      const ok = r && r.ok !== false;
      const msg = (r && r.message) || label;
      toast(msg, ok ? 'ok' : 'bad', ok ? opts.undo && opts.undo(r) : null);
      logAction(msg, ok);
      if (ok && opts.after) opts.after(r);
      return r;
    } catch (e) {
      toast(e.message, 'bad');
      logAction(label + ': ' + e.message, false);
      return null;
    }
  }

  // ---------------------------------------------------------------- sheets
  let sheetStack = [];

  function openSheet(o) {
    const root = $('#sheet-root');
    const back = document.createElement('div');
    back.className = 'sheet-backdrop';
    const el = document.createElement('section');
    el.className = 'sheet' + (o.tall ? ' tall' : '');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML =
      '<div class="sheet-grip"></div>' +
      '<div class="sheet-head"><h3>' + h(o.title) + (o.sub ? '<span class="sub">' + h(o.sub) + '</span>' : '') + '</h3>' +
      '<button class="icon-btn" type="button" data-close aria-label="Close">' + icon('close') + '</button></div>' +
      '<div class="sheet-tools"></div><div class="sheet-body"></div>';
    root.appendChild(back);
    root.appendChild(el);

    const ctl = {
      el: el,
      tools: $('.sheet-tools', el),
      body: $('.sheet-body', el),
      close() {
        back.remove();
        el.remove();
        sheetStack = sheetStack.filter((s) => s !== ctl);
        if (o.onClose) o.onClose();
      },
      setSub(text) {
        const sub = $('.sheet-head .sub', el);
        if (sub) sub.textContent = text;
      },
    };
    if (!o.tools) ctl.tools.remove();
    back.addEventListener('click', ctl.close);
    $('[data-close]', el).addEventListener('click', ctl.close);
    sheetStack.push(ctl);
    return ctl;
  }

  function confirmDialog(message, okLabel, danger) {
    return new Promise((resolve) => {
      let done = false;
      const sh = openSheet({ title: 'Are you sure?', onClose: () => { if (!done) resolve(false); } });
      sh.body.innerHTML =
        '<p style="margin:2px 0 18px">' + h(message) + '</p>' +
        '<div class="actions"><button class="btn" type="button" data-no>Cancel</button>' +
        '<button class="btn ' + (danger ? 'danger solid' : 'primary') + '" type="button" data-yes>' + h(okLabel || 'Confirm') + '</button></div>';
      $('[data-no]', sh.body).addEventListener('click', () => { done = true; resolve(false); sh.close(); });
      $('[data-yes]', sh.body).addEventListener('click', () => { done = true; resolve(true); sh.close(); });
    });
  }

  function promptDialog(title, label, value) {
    return new Promise((resolve) => {
      let done = false;
      const sh = openSheet({ title: title, onClose: () => { if (!done) resolve(null); } });
      sh.body.innerHTML =
        '<form class="stack"><label class="field"><span>' + h(label) + '</span><input type="text" maxlength="60" value="' + h(value || '') + '"></label>' +
        '<button class="btn primary block" type="submit">Save</button></form>';
      const input = $('input', sh.body);
      setTimeout(() => input.focus(), 50);
      $('form', sh.body).addEventListener('submit', (e) => {
        e.preventDefault();
        done = true;
        resolve(input.value.trim());
        sh.close();
      });
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheetStack.length) sheetStack[sheetStack.length - 1].close();
  });

  // ---------------------------------------------------------------- login
  function showLogin() {
    stopPolling();
    $('#app').hidden = true;
    $('#login').hidden = false;
    sheetStack.slice().forEach((s) => s.close());
    setTimeout(() => $('#login-password').focus(), 50);
  }

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#login-error').textContent = '';
    try {
      await api('session.php', { method: 'POST', body: { password: $('#login-password').value }, loginCall: true });
      $('#login-password').value = '';
      start();
    } catch (err) {
      $('#login-error').textContent = err.message;
    }
  });

  // ---------------------------------------------------------------- status polling
  async function refreshStatus(manual) {
    if (S.refreshing) return;
    S.refreshing = true;
    if (manual) $('#refresh-btn').classList.add('spin');
    try {
      S.status = await api('status.php');
      paintChrome();
      if (S.tab === 'players' || S.tab === 'zones' || S.tab === 'server') renderTab();
    } catch (e) {
      if (manual && e.code !== 'unauthorized') toast(e.message, 'bad');
    } finally {
      S.refreshing = false;
      $('#refresh-btn').classList.remove('spin');
    }
  }

  function startPolling() {
    stopPolling();
    S.pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && !sheetStack.length) refreshStatus(false);
    }, 5000);
  }
  function stopPolling() {
    if (S.pollTimer) clearInterval(S.pollTimer);
    S.pollTimer = null;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && S.pollTimer) refreshStatus(false);
  });

  const players = () => (S.status && S.status.players) || [];
  const zones = () => (S.status && S.status.zones) || [];
  const worldOnline = () => !!(S.status && S.status.world && S.status.world.online);
  const findPlayer = (name) => players().find((p) => p.name.toLowerCase() === String(name).toLowerCase());

  function paintChrome() {
    const dot = $('#world-dot');
    dot.className = 'world-dot ' + (S.status ? (worldOnline() ? 'on' : 'off') : '');
    dot.title = worldOnline() ? 'World online' : 'World offline';
    $('#count-players').textContent = players().length || '';
    $('#count-zones').textContent = zones().length || '';

    const p = S.active ? findPlayer(S.active) : null;
    $('#active-name').textContent = S.active ? S.active + (p ? '' : ' (offline)') : 'Pick a character';
    const b = $('#active-badge');
    if (p) {
      const c = classInfo(p.class);
      b.className = 'pill-badge c-' + c[2];
      b.textContent = c[0];
    } else {
      b.className = 'pill-badge';
      b.textContent = '?';
    }
  }

  function setActive(name) {
    S.active = name || '';
    store.set('active', S.active);
    paintChrome();
    renderTab();
  }

  // ---------------------------------------------------------------- tabs
  const TABS = ['players', 'zones', 'create', 'server'];

  function setTab(tab) {
    S.tab = tab;
    store.set('tab', tab);
    if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    renderTab();
    window.scrollTo(0, 0);
  }

  function renderTab() {
    const v = $('#view');
    if (S.tab === 'players') v.innerHTML = playersView();
    else if (S.tab === 'zones') v.innerHTML = zonesView();
    else if (S.tab === 'create') renderCreate();
    else if (S.tab === 'server') v.innerHTML = serverView();
    if (S.tab === 'server') renderServerLog();
  }

  function offlineBanner() {
    if (!S.status) return '<div class="empty"><div class="spinner" style="margin:0 auto 10px"></div>Loading…</div>';
    if (worldOnline()) return '';
    return '<div class="offline-banner">' + icon('alert') + '<span>' + h(S.status.world.message || 'The world server is offline.') + '</span></div>';
  }

  // ---------------------------------------------------------------- players tab
  function playersView() {
    let out = offlineBanner();
    if (!S.status) return out;
    const list = players();
    out += '<div class="section-head"><h2>Players</h2><span class="chip">' + list.length + ' online</span><span class="spacer"></span></div>';
    if (!list.length) {
      out += '<div class="empty">' + icon('users') + '<b>No one is in the world</b>Log a character in, or build one in the Create tab.</div>';
      return out;
    }
    out += '<div class="grid two">';
    list.forEach((p) => {
      const c = classInfo(p.class);
      const isActive = S.active && p.name.toLowerCase() === S.active.toLowerCase();
      let chips = '';
      if (p.state === 'zoning') chips += '<span class="chip info">zoning</span>';
      if (p.state === 'charselect') chips += '<span class="chip">char select</span>';
      if (p.admin >= 100) chips += '<span class="chip gold">GM ' + p.admin + '</span>';
      const inZone = p.state === 'inzone';
      out +=
        '<article class="card pcard' + (isActive ? ' is-active' : '') + '">' +
        '<div class="prow">' + badge(p.class, 'lg') +
        '<div class="pinfo"><div class="pname">' + h(p.name) + chips + '</div>' +
        '<div class="pmeta">Level ' + p.level + ' ' + h(raceName(p.race)) + ' ' + h(c[1]) + ' · ' + h(p.account) + '</div>' +
        '<div class="pzone">' + icon('pin') + '<span>' + h(p.zone_name || (inZone ? 'Unknown zone' : 'Not in a zone')) + '</span></div></div></div>' +
        '<div class="actions">' +
        '<button class="btn primary" type="button" data-act="tp" data-name="' + h(p.name) + '"' + (inZone ? '' : ' disabled') + '>' + icon('tp') + 'Teleport</button>' +
        '<button class="btn" type="button" data-act="cmd" data-name="' + h(p.name) + '"' + (inZone ? '' : ' disabled') + '>' + icon('term') + 'Commands</button>' +
        (isActive
          ? '<button class="btn ghost" type="button" data-act="unplay">' + icon('star') + 'Playing</button>'
          : '<button class="btn ghost" type="button" data-act="play" data-name="' + h(p.name) + '">' + icon('star') + 'Play as</button>') +
        '</div></article>';
    });
    out += '</div>';
    return out;
  }

  // ---------------------------------------------------------------- zones tab
  function zonesView() {
    let out = offlineBanner();
    if (!S.status) return out;
    const list = zones();
    out +=
      '<div class="section-head"><h2>Zones</h2><span class="chip">' + list.length + ' running</span><span class="spacer"></span>' +
      '<button class="btn sm" type="button" data-act="boot"' + (worldOnline() ? '' : ' disabled') + '>' + icon('plus') + 'Boot zone</button></div>';
    if (!list.length) {
      out += '<div class="empty">' + icon('map') + '<b>No zone is up</b>Zones boot when someone enters them, or boot one here.</div>';
      return out;
    }
    out += '<div class="grid two">';
    list.forEach((z) => {
      let chips = '';
      if (z.static) chips += '<span class="chip">static</span>';
      if (z.instance_id) chips += '<span class="chip info">instance ' + z.instance_id + '</span>';
      if (z.booting) chips += '<span class="chip gold">booting</span>';
      out +=
        '<article class="card zcard"><div class="zhead"><div style="min-width:0">' +
        '<div class="zname">' + h(z.long_name) + '</div>' +
        '<div class="zshort">' + h(z.short_name) + ' · server ' + z.server_id + ' · port ' + z.port + ' ' + chips + '</div></div>' +
        '<div class="zplayers"><b class="num">' + z.players + '</b><small>players</small></div></div>' +
        '<div class="actions">' +
        '<button class="btn" type="button" data-act="npcs" data-sid="' + z.server_id + '">' + icon('users') + 'NPCs</button>' +
        '<button class="btn" type="button" data-act="repop" data-sid="' + z.server_id + '">' + icon('refresh') + 'Repop</button>' +
        '<button class="btn danger" type="button" data-act="repop-force" data-sid="' + z.server_id + '">' + icon('bolt') + 'Force</button>' +
        '<button class="btn sm ghost" type="button" data-act="zone-more" data-sid="' + z.server_id + '" aria-label="More">' + icon('more') + '</button>' +
        '</div></article>';
    });
    out += '</div><p class="hint">' + (S.status.idle || 0) + ' idle zone server(s) free for booting. Force repop also respawns NPCs whose timers are still running.</p>';
    return out;
  }

  const zoneBySid = (sid) => zones().find((z) => z.server_id === Number(sid));

  async function repop(sid, force) {
    const z = zoneBySid(sid);
    if (!z) return;
    if (force && !(await confirmDialog('Force-repop ' + z.long_name + '? Every NPC respawns now, including ones on a respawn timer.', 'Force repop', true))) return;
    act('Repop ' + z.long_name, () => post('action.php', { action: 'repop', server_id: z.server_id, force: !!force }));
  }

  function zoneMore(sid) {
    const z = zoneBySid(sid);
    if (!z) return;
    const sh = openSheet({ title: z.long_name, sub: z.short_name + ' · server ' + z.server_id });
    sh.body.innerHTML =
      '<div class="preset-grid">' +
      '<button class="preset" type="button" data-x="quests">' + icon('refresh') + '<span>Reload quests<small>this zone only</small></span></button>' +
      '<button class="preset" type="button" data-x="npcs">' + icon('users') + '<span>Browse NPCs<small>live list</small></span></button>' +
      '<button class="preset danger" type="button" data-x="shutdown">' + icon('alert') + '<span>Shut down<small>players get kicked to char select</small></span></button>' +
      '</div>';
    sh.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-x]');
      if (!b) return;
      if (b.dataset.x === 'quests') {
        sh.close();
        act('Reload quests', () => post('action.php', { action: 'reloadquests', zone: z.short_name }));
      } else if (b.dataset.x === 'npcs') {
        sh.close();
        openNpcSheet(z.server_id);
      } else if (b.dataset.x === 'shutdown') {
        sh.close();
        if (await confirmDialog('Shut down ' + z.long_name + '? ' + (z.players ? z.players + ' player(s) are in it.' : ''), 'Shut down', true)) {
          act('Shut down ' + z.long_name, () => post('action.php', { action: 'shutdown', server_id: z.server_id }), { after: () => setTimeout(() => refreshStatus(false), 1500) });
        }
      }
    });
  }

  async function bootZone() {
    const catalog = await zonesCatalog();
    if (!catalog) return;
    const sh = openSheet({ title: 'Boot a zone', sub: 'Stays up until you shut it down · ' + (S.status.idle || 0) + ' idle server(s)', tall: true, tools: true });
    sh.tools.innerHTML = '<div class="search">' + icon('search') + '<input class="input" type="search" placeholder="Search zones" autocomplete="off"></div>';
    const input = $('input', sh.tools);
    const paint = () => {
      const q = input.value.trim().toLowerCase();
      const running = new Set(zones().map((z) => z.short_name));
      const rows = catalog.filter((z) => !q || z.name.toLowerCase().includes(q) || z.short.includes(q)).slice(0, 120);
      sh.body.innerHTML = '<div class="list">' + rows.map((z) =>
        '<div class="li"><div class="grow"><div class="t">' + h(z.name) + '</div><div class="s">' + h(z.short) + '</div></div>' +
        (running.has(z.short) ? '<span class="chip ok">up</span>' : '<button class="btn sm" type="button" data-boot="' + h(z.short) + '">Boot</button>') +
        '</div>').join('') + '</div>';
    };
    input.addEventListener('input', paint);
    sh.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-boot]');
      if (!b) return;
      b.disabled = true;
      act('Boot ' + b.dataset.boot, () => post('action.php', { action: 'bootup', zone: b.dataset.boot }), { after: () => setTimeout(() => refreshStatus(false), 2500) });
    });
    paint();
  }

  // ---------------------------------------------------------------- zone catalogue
  async function zonesCatalog() {
    if (S.zonesCatalog) return S.zonesCatalog;
    try {
      S.zonesCatalog = (await api('lookup.php?zones=1')).zones;
    } catch (e) {
      toast(e.message, 'bad');
      return null;
    }
    return S.zonesCatalog;
  }

  // ---------------------------------------------------------------- teleport
  async function teleport(name, dest, label) {
    const body = dest.target
      ? { action: 'move_to_player', character: name, target: dest.target }
      : { action: 'move', character: name, zone: dest.zone, x: dest.x, y: dest.y, z: dest.z };
    const r = await act('Teleport ' + name + ' to ' + label, () => post('action.php', body), {
      undo: (reply) => (reply.from ? { label: 'Back', fn: () => teleport(name, reply.from, 'previous spot') } : null),
      after: (reply) => {
        if (reply.from) rememberSpot(name, reply.from);
        setTimeout(() => refreshStatus(false), 2500);
      },
    });
    return r && r.ok !== false;
  }

  function rememberSpot(name, at) {
    const key = name.toLowerCase();
    const list = (S.history[key] || []).filter((p) => !(p.zone === at.zone && p.x === at.x && p.y === at.y));
    list.unshift(Object.assign({ t: Math.round(Date.now() / 1000) }, at));
    S.history[key] = list.slice(0, 8);
    store.set('history', S.history);
  }

  // Requires a character to act on: the given one, else the active one, else ask.
  async function needCharacter(name) {
    if (name) return name;
    if (S.active && findPlayer(S.active)) return S.active;
    return pickActive();
  }

  const TP_TABS = [['npcs', 'NPCs'], ['players', 'Players'], ['zones', 'Zones'], ['spawns', 'Find NPC'], ['coords', 'Coords'], ['saved', 'Saved']];

  async function openTeleportSheet(name, tab) {
    name = await needCharacter(name);
    if (!name) return;
    const p = findPlayer(name);
    const baseSub = p ? 'Now in ' + (p.zone_name || 'transit') : '';
    const sh = openSheet({ title: 'Teleport ' + name, sub: baseSub || ' ', tall: true, tools: true });
    let current = tab || store.get('tpTab', 'npcs');
    sh.tools.innerHTML = '<div class="seg" role="tablist">' + TP_TABS.map((t) => '<button type="button" data-tp="' + t[0] + '">' + t[1] + '</button>').join('') + '</div><div class="tp-tools"></div>';
    const seg = $('.seg', sh.tools);
    const tools = $('.tp-tools', sh.tools);
    const show = (t) => {
      current = t;
      store.set('tpTab', t);
      sh.setSub(baseSub); // the NPCs tab writes its zone and count here
      $$('button', seg).forEach((b) => b.classList.toggle('on', b.dataset.tp === t));
      tools.innerHTML = '';
      // Each tab binds its own listeners on the body: start from a fresh one.
      const fresh = sh.body.cloneNode(false);
      sh.body.replaceWith(fresh);
      sh.body = fresh;
      const done = () => sh.close();
      if (t === 'npcs') tpNpcs(sh, tools, name, done);
      else if (t === 'players') tpPlayers(sh, name, done);
      else if (t === 'zones') tpZones(sh, tools, name, done);
      else if (t === 'spawns') tpSpawns(sh, tools, name, done);
      else if (t === 'coords') tpCoords(sh, name, done);
      else if (t === 'saved') tpSaved(sh, name, done);
    };
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tp]');
      if (b) show(b.dataset.tp);
    });
    show(current);
  }

  // --- live NPCs of a running zone (shared by the teleport sheet and the zone NPC browser)
  function npcBrowser(sh, tools, opts) {
    // opts: {serverId, character (who would go), onGo(npc, zone)}
    const prefs = store.get('npcPrefs', { sort: 'near', pets: false });
    tools.innerHTML =
      '<div class="row"><label class="field" style="flex:1.4"><select class="npc-zone">' +
      zones().map((z) => '<option value="' + z.server_id + '"' + (z.server_id === opts.serverId ? ' selected' : '') + '>' + h(z.long_name) + (z.players ? ' (' + z.players + ')' : '') + '</option>').join('') +
      '</select></label><div class="search" style="flex:2">' + icon('search') + '<input class="input npc-q" type="search" placeholder="Search NPCs" autocomplete="off"></div></div>' +
      '<div class="row" style="align-items:center"><div class="seg npc-sort">' +
      '<button type="button" data-sort="near">Nearest</button><button type="button" data-sort="name">Name</button><button type="button" data-sort="level">Level</button></div>' +
      '<div class="chips" style="flex:none"><button type="button" class="npc-pets">Pets</button></div></div>';
    const sel = $('.npc-zone', tools);
    const q = $('.npc-q', tools);
    let data = null;
    let me = null;

    const paint = () => {
      $$('.npc-sort button', tools).forEach((b) => b.classList.toggle('on', b.dataset.sort === prefs.sort));
      $('.npc-pets', tools).classList.toggle('on', prefs.pets);
      if (!data) return;
      const needle = q.value.trim().toLowerCase();
      let rows = data.npcs.filter((n) => (prefs.pets || !n.pet) && (!needle || n.name.toLowerCase().includes(needle)));
      rows.forEach((n) => { n.dist = me ? Math.hypot(n.x - me.x, n.y - me.y, n.z - me.z) : null; });
      if (prefs.sort === 'near' && me) rows.sort((a, b) => a.dist - b.dist);
      else if (prefs.sort === 'level') rows.sort((a, b) => (b.level || 0) - (a.level || 0) || a.name.localeCompare(b.name));
      else rows.sort((a, b) => a.name.localeCompare(b.name));
      const total = rows.length;
      rows = rows.slice(0, 250);
      sh.body.innerHTML = !total
        ? '<div class="empty">' + icon('search') + '<b>No NPC matches</b></div>'
        : '<div class="list">' + rows.map((n) => {
          const role = npcRole(n);
          const hp = n.hp === null ? '' : '<span class="hpbar" title="' + n.hp + '% health"><i style="width:' + Math.max(2, n.hp) + '%"></i></span>';
          return '<div class="li"><span class="lvl num">' + (n.level === null ? '' : n.level) + '</span>' +
            '<div class="grow"><div class="t">' + (n.engaged ? '<span class="dot" title="In combat"></span> ' : '') + h(n.name) + '</div>' +
            '<div class="s">' + (role ? role + ' · ' : '') + (n.dist !== null ? Math.round(n.dist) + ' away · ' : '') + fmtCoord(n.x) + ', ' + fmtCoord(n.y) + ', ' + fmtCoord(n.z) + (n.grid ? ' · roams' : '') + '</div></div>' +
            hp + (opts.character ? '<button class="btn sm primary" type="button" data-go="' + n.id + '">Go</button>' : '') + '</div>';
        }).join('') + '</div>' + (total > rows.length ? '<p class="hint">Showing ' + rows.length + ' of ' + total + '. Search to narrow.</p>' : '');
    };

    const load = async () => {
      data = null;
      sh.body.innerHTML = '<div class="empty"><div class="spinner" style="margin:0 auto 10px"></div>Asking the zone…</div>';
      try {
        data = await api('zone.php?server_id=' + encodeURIComponent(sel.value));
      } catch (e) {
        sh.body.innerHTML = '<div class="empty">' + icon('alert') + '<b>Could not list NPCs</b>' + h(e.message) + '</div>';
        return;
      }
      const meName = opts.character ? opts.character.toLowerCase() : '';
      me = data.clients.find((c) => c.name.toLowerCase() === meName) || null;
      if (prefs.sort === 'near' && !me) prefs.sort = 'name';
      if (sh.setSub) sh.setSub(data.zone.long_name + ' · ' + data.npcs.length + ' NPCs' + (opts.character ? ' · Go teleports ' + opts.character : ''));
      paint();
    };

    sel.addEventListener('change', load);
    q.addEventListener('input', paint);
    $('.npc-sort', tools).addEventListener('click', (e) => {
      const b = e.target.closest('[data-sort]');
      if (!b) return;
      prefs.sort = b.dataset.sort;
      store.set('npcPrefs', prefs);
      paint();
    });
    $('.npc-pets', tools).addEventListener('click', () => {
      prefs.pets = !prefs.pets;
      store.set('npcPrefs', prefs);
      paint();
    });
    sh.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      if (!b || !data) return;
      const n = data.npcs.find((x) => x.id === Number(b.dataset.go));
      if (n) opts.onGo(n, data.zone);
    });
    load();
  }

  function tpNpcs(sh, tools, name, done) {
    const p = findPlayer(name);
    const sid = p && p.server_id && zoneBySid(p.server_id) ? p.server_id : (zones()[0] && zones()[0].server_id);
    if (!sid) {
      sh.body.innerHTML = '<div class="empty">' + icon('map') + '<b>No zone is running</b></div>';
      return;
    }
    npcBrowser(sh, tools, {
      serverId: sid,
      character: name,
      onGo: async (n, zone) => {
        if (await teleport(name, { zone: zone.short_name, x: n.x, y: n.y, z: n.z }, n.name)) done();
      },
    });
  }

  function openNpcSheet(serverId) {
    const sh = openSheet({ title: 'NPCs', sub: '', tall: true, tools: true });
    const who = S.active && findPlayer(S.active) ? S.active : '';
    npcBrowser(sh, sh.tools, {
      serverId: serverId,
      character: who,
      onGo: async (n, zone) => {
        if (await teleport(who, { zone: zone.short_name, x: n.x, y: n.y, z: n.z }, n.name)) sh.close();
      },
    });
    if (!who) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = 'Pick the character you play (top right) to teleport to an NPC from here.';
      sh.tools.appendChild(hint);
    }
  }

  function tpPlayers(sh, name, done) {
    const others = players().filter((p) => p.name.toLowerCase() !== name.toLowerCase() && p.state === 'inzone');
    sh.body.innerHTML = !others.length
      ? '<div class="empty">' + icon('users') + '<b>Nobody else is in a zone</b></div>'
      : '<div class="list">' + others.map((p) =>
        '<div class="li">' + badge(p.class) + '<div class="grow"><div class="t">' + h(p.name) + '</div><div class="s">Level ' + p.level + ' · ' + h(p.zone_name) + '</div></div>' +
        '<button class="btn sm primary" type="button" data-to="' + h(p.name) + '">Go</button></div>').join('') + '</div>';
    sh.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-to]');
      if (!b) return;
      b.disabled = true;
      if (await teleport(name, { target: b.dataset.to }, b.dataset.to)) done();
      b.disabled = false;
    });
  }

  async function tpZones(sh, tools, name, done) {
    tools.innerHTML = '<div class="search">' + icon('search') + '<input class="input" type="search" placeholder="Search zones (Go = safe spot)" autocomplete="off"></div>';
    const input = $('input', tools);
    const catalog = await zonesCatalog();
    if (!catalog) return;
    const running = new Set(zones().map((z) => z.short_name));
    let open = '';          // zone whose zone-ins are expanded
    let openRows = null;    // its arrivals (null while loading)

    // Arrival spots from trilogy_zone_points: one per zone line leading in.
    const zoneInsHtml = (z) => {
      if (!openRows) return '<div class="zi-list"><div class="li"><span class="spinner"></span><span class="muted">Loading zone-ins…</span></div></div>';
      if (!openRows.length) return '<div class="zi-list"><p class="hint">No zone line leads into ' + h(z.name) + '.</p></div>';
      return '<div class="zi-list">' + openRows.map((p, i) =>
        '<div class="li">' + icon(p.same_zone ? 'refresh' : 'back') +
        '<div class="grow"><div class="t">' + (p.same_zone ? 'Teleporter inside ' + h(z.name) : 'From ' + h(p.from_name)) + '</div>' +
        '<div class="s">' + fmtCoord(p.x) + ', ' + fmtCoord(p.y) + ', ' + fmtCoord(p.z) + '</div></div>' +
        '<button class="btn sm primary" type="button" data-zin="' + i + '">Go</button></div>').join('') + '</div>';
    };

    const p = findPlayer(name);
    const here = p ? p.zone_short : '';

    const paint = () => {
      const q = input.value.trim().toLowerCase();
      let rows = catalog.filter((z) => !q || z.name.toLowerCase().includes(q) || z.short.includes(q));
      // With no search, the zone the character stands in comes first.
      if (!q && here) rows = rows.filter((z) => z.short === here).concat(rows.filter((z) => z.short !== here));
      rows = rows.slice(0, 150);
      sh.body.innerHTML = '<div class="list">' + rows.map((z) =>
        '<div class="li"><div class="grow"><div class="t">' + h(z.name) + '</div><div class="s">' + h(z.short) + ' · ' + ['Classic', 'Kunark', 'Velious'][z.expansion] + '</div></div>' +
        (z.short === here ? '<span class="chip gold">here</span>' : running.has(z.short) ? '<span class="chip ok">up</span>' : '') +
        (z.zoneins ? '<button class="btn sm' + (open === z.short ? ' on' : '') + '" type="button" data-zi="' + h(z.short) + '" aria-expanded="' + (open === z.short) + '">Zone-ins</button>' : '') +
        '<button class="btn sm primary" type="button" data-zone="' + h(z.short) + '" title="Safe spot">Go</button></div>' +
        (open === z.short ? zoneInsHtml(z) : '')).join('') + '</div>';
    };

    input.addEventListener('input', paint);
    sh.body.addEventListener('click', async (e) => {
      const zi = e.target.closest('[data-zi]');
      if (zi) {
        if (open === zi.dataset.zi) {
          open = '';
          paint();
          return;
        }
        open = zi.dataset.zi;
        openRows = null;
        paint();
        const want = open;
        try {
          const r = await api('lookup.php?zoneins=' + encodeURIComponent(want));
          if (open === want) openRows = r.zoneins;
        } catch (err) {
          if (open === want) openRows = [];
          toast(err.message, 'bad');
        }
        if (open === want) paint();
        return;
      }
      const zin = e.target.closest('[data-zin]');
      if (zin && openRows) {
        const p = openRows[Number(zin.dataset.zin)];
        const z = catalog.find((x) => x.short === open);
        if (!p || !z) return;
        const label = z.name + (p.same_zone ? ' (teleporter)' : ' (from ' + p.from_name + ')');
        if (await teleport(name, { zone: open, x: p.x, y: p.y, z: p.z }, label)) done();
        return;
      }
      const b = e.target.closest('[data-zone]');
      if (!b) return;
      const z = catalog.find((x) => x.short === b.dataset.zone);
      if (z && await teleport(name, { zone: z.short, x: z.x, y: z.y, z: z.z }, z.name + ' (safe spot)')) done();
    });
    paint();
    setTimeout(() => input.focus(), 60);
  }

  function tpSpawns(sh, tools, name, done) {
    tools.innerHTML = '<div class="search">' + icon('search') + '<input class="input" type="search" placeholder="NPC name, any zone (e.g. Fippy)" autocomplete="off"></div>';
    const input = $('input', tools);
    let rows = [];
    let timer = null;
    let seq = 0;
    sh.body.innerHTML = '<div class="empty">' + icon('search') + '<b>Find an NPC anywhere</b>Searches every spawn point in the database. The zone boots when you arrive.</div>';
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = input.value.trim();
        if (q.length < 3) return;
        const mine = ++seq;
        sh.body.innerHTML = '<div class="empty"><div class="spinner" style="margin:0 auto"></div></div>';
        try {
          rows = (await api('lookup.php?npc=' + encodeURIComponent(q))).spawns;
        } catch (e) {
          sh.body.innerHTML = '<div class="empty">' + h(e.message) + '</div>';
          return;
        }
        if (mine !== seq) return;
        sh.body.innerHTML = !rows.length
          ? '<div class="empty"><b>No spawn point found</b>Some NPCs are spawned by quests, not spawn points.</div>'
          : '<div class="list">' + rows.map((r, i) =>
            '<div class="li"><span class="lvl num">' + r.level + '</span><div class="grow"><div class="t">' + h(r.name) + '</div>' +
            '<div class="s">' + h(r.zone_name) + ' · ' + fmtCoord(r.x) + ', ' + fmtCoord(r.y) + ', ' + fmtCoord(r.z) + (r.chance < 100 ? ' · ' + r.chance + '% spawn' : '') + '</div></div>' +
            '<button class="btn sm primary" type="button" data-i="' + i + '">Go</button></div>').join('') + '</div>';
      }, 350);
    });
    sh.body.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      const r = rows[Number(b.dataset.i)];
      if (r && await teleport(name, { zone: r.zone, x: r.x, y: r.y, z: r.z }, r.name + ' (' + r.zone_name + ')')) done();
    });
    setTimeout(() => input.focus(), 60);
  }

  async function tpCoords(sh, name, done) {
    const catalog = await zonesCatalog();
    if (!catalog) return;
    const p = findPlayer(name);
    const last = store.get('coords', { zone: p ? p.zone_short : '', x: '', y: '', z: '' });
    if (p && p.zone_short && !last.x) last.zone = p.zone_short;
    sh.body.innerHTML =
      '<form class="stack">' +
      '<label class="field"><span>Zone</span><select name="zone">' +
      catalog.map((z) => '<option value="' + h(z.short) + '"' + (z.short === last.zone ? ' selected' : '') + '>' + h(z.name) + '</option>').join('') +
      '</select></label>' +
      '<div class="row"><label class="field"><span>X</span><input name="x" inputmode="decimal" value="' + h(last.x) + '" required></label>' +
      '<label class="field"><span>Y</span><input name="y" inputmode="decimal" value="' + h(last.y) + '" required></label>' +
      '<label class="field"><span>Z</span><input name="z" inputmode="decimal" value="' + h(last.z) + '" required></label></div>' +
      '<p class="hint">/loc prints Y, X, Z: swap the first two numbers when you copy from it.</p>' +
      '<div class="actions"><button class="btn" type="button" data-here>' + icon('pin') + 'Where ' + h(name) + ' stands</button>' +
      '<button class="btn primary" type="submit">' + icon('tp') + 'Teleport</button></div></form>';
    const f = $('form', sh.body);
    $('[data-here]', f).addEventListener('click', async () => {
      const r = await act('Locate ' + name, () => post('action.php', { action: 'locate', character: name }));
      if (r && r.at) {
        f.zone.value = r.at.zone;
        f.x.value = r.at.x;
        f.y.value = r.at.y;
        f.z.value = r.at.z;
      }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const dest = { zone: f.zone.value, x: Number(f.x.value), y: Number(f.y.value), z: Number(f.z.value) };
      if ([dest.x, dest.y, dest.z].some((v) => Number.isNaN(v))) {
        toast('X, Y and Z must be numbers.', 'bad');
        return;
      }
      store.set('coords', dest);
      if (await teleport(name, dest, f.zone.selectedOptions[0].textContent + ' (' + dest.x + ', ' + dest.y + ', ' + dest.z + ')')) done();
    });
  }

  function tpSaved(sh, name, done) {
    const paint = () => {
      const hist = S.history[name.toLowerCase()] || [];
      let out = '<div class="actions"><button class="btn" type="button" data-save>' + icon('star') + 'Bookmark where ' + h(name) + ' stands</button></div>';
      out += '<div class="subhead">Bookmarks</div>';
      out += !S.bookmarks.length
        ? '<p class="hint">No bookmarks yet. Bookmarks live in this browser.</p>'
        : '<div class="list">' + S.bookmarks.map((b, i) =>
          '<div class="li"><div class="grow"><div class="t">' + h(b.label) + '</div><div class="s">' + h(b.zone_name || b.zone) + ' · ' + fmtCoord(b.x) + ', ' + fmtCoord(b.y) + ', ' + fmtCoord(b.z) + '</div></div>' +
          '<button class="icon-btn" type="button" data-del="' + i + '" aria-label="Delete">' + icon('trash') + '</button>' +
          '<button class="btn sm primary" type="button" data-bm="' + i + '">Go</button></div>').join('') + '</div>';
      out += '<div class="subhead">Where ' + h(name) + ' was before a teleport</div>';
      out += !hist.length
        ? '<p class="hint">Each teleport from this panel remembers the spot it left.</p>'
        : '<div class="list">' + hist.map((b, i) =>
          '<div class="li">' + icon('back') + '<div class="grow"><div class="t">' + h(b.zone_name || b.zone) + '</div><div class="s">' + fmtCoord(b.x) + ', ' + fmtCoord(b.y) + ', ' + fmtCoord(b.z) + ' · ' + timeAgo(b.t) + '</div></div>' +
          '<button class="btn sm primary" type="button" data-h="' + i + '">Go</button></div>').join('') + '</div>';
      sh.body.innerHTML = out;
    };
    sh.body.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-save')) {
        const r = await act('Locate ' + name, () => post('action.php', { action: 'locate', character: name }));
        if (!r || !r.at) return;
        const label = await promptDialog('Bookmark', 'Name', r.at.zone_name);
        if (!label) return;
        S.bookmarks.unshift(Object.assign({ label: label }, r.at));
        store.set('bookmarks', S.bookmarks);
        paint();
      } else if (t.dataset.del !== undefined) {
        S.bookmarks.splice(Number(t.dataset.del), 1);
        store.set('bookmarks', S.bookmarks);
        paint();
      } else if (t.dataset.bm !== undefined) {
        const b = S.bookmarks[Number(t.dataset.bm)];
        if (b && await teleport(name, b, b.label)) done();
      } else if (t.dataset.h !== undefined) {
        const b = (S.history[name.toLowerCase()] || [])[Number(t.dataset.h)];
        if (b && await teleport(name, b, 'previous spot')) done();
      }
    });
    paint();
  }

  // ---------------------------------------------------------------- commands
  async function runCommand(name, cmd, self) {
    return act(name + ': ' + cmd, () => post('action.php', { action: 'command', character: name, command: cmd, self: !!self }));
  }

  async function openCommandSheet(name) {
    name = await needCharacter(name);
    if (!name) return;
    const p = findPlayer(name);
    const sh = openSheet({ title: 'Commands for ' + name, sub: 'Replies show in game', tall: true });
    const cmdSelf = store.get('cmdSelf', true);
    sh.body.innerHTML =
      '<div class="preset-grid">' + PRESETS.map((pr, i) =>
        '<button class="preset' + (pr.danger ? ' danger' : '') + '" type="button" data-p="' + i + '">' + icon(pr.icon) + '<span>' + h(pr.label) + '<small>' + h(pr.sub) + '</small></span></button>').join('') + '</div>' +

      '<div class="subhead">Level and items</div>' +
      '<div class="card stack">' +
      '<form class="row" data-form="level"><label class="field"><span>Set level</span><input name="level" type="number" min="1" max="65" inputmode="numeric" value="' + (p ? p.level : 50) + '"></label>' +
      '<button class="btn primary" type="submit" style="flex:none">Apply</button></form>' +
      '<form class="row" data-form="item"><label class="field" style="flex:2"><span>Summon item id</span><input name="item" type="number" min="1" max="32767" inputmode="numeric" placeholder="e.g. 13005"></label>' +
      '<label class="field"><span>Charges</span><input name="charges" type="number" min="1" max="1000" inputmode="numeric" placeholder="1"></label>' +
      '<button class="btn primary" type="submit" style="flex:none">Summon</button></form>' +
      '<p class="hint" style="margin:0">v29c rejects item ids above 32767.</p></div>' +

      '<div class="subhead">Bots</div>' +
      '<div class="chips">' + BOT_PRESETS.map((b, i) => '<button type="button" data-b="' + i + '" title="' + h(b.sub) + '">' + h(b.label) + '</button>').join('') + '</div>' +

      '<div class="subhead">Any command</div>' +
      '<form class="stack" data-form="free"><div class="row"><label class="field" style="flex:3"><input name="cmd" placeholder="#set gm on   or   ^bothelp" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
      '<button class="btn primary" type="submit" style="flex:none">' + icon('term') + 'Run</button></div>' +
      '<div class="row" style="align-items:center"><span class="muted" style="flex:none;font-size:13px">Acts on</span><div class="seg" data-self>' +
      '<button type="button" data-v="1" class="' + (cmdSelf ? 'on' : '') + '">Themselves</button><button type="button" data-v="0" class="' + (cmdSelf ? '' : 'on') + '">Their target</button></div></div>' +
      '<div class="chips" data-hist>' + S.cmdHistory.map((c) => '<button type="button" data-hc="' + h(c) + '">' + h(c) + '</button>').join('') + '</div></form>' +

      '<div class="subhead">Session</div>' +
      '<div class="actions"><button class="btn danger" type="button" data-kick>' + icon('logout') + 'Kick ' + h(name) + '</button></div>';

    let self = cmdSelf;
    sh.body.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.p !== undefined) {
        const pr = PRESETS[Number(t.dataset.p)];
        if (pr.confirm && !(await confirmDialog(pr.confirm.replace('{name}', name), pr.label, true))) return;
        runCommand(name, pr.cmd, pr.self);
      } else if (t.dataset.b !== undefined) {
        runCommand(name, BOT_PRESETS[Number(t.dataset.b)].cmd, false);
      } else if (t.dataset.v !== undefined) {
        self = t.dataset.v === '1';
        store.set('cmdSelf', self);
        $$('[data-self] button', sh.body).forEach((b) => b.classList.toggle('on', b === t));
      } else if (t.dataset.hc !== undefined) {
        $('[data-form=free] input', sh.body).value = t.dataset.hc;
      } else if (t.hasAttribute('data-kick')) {
        if (await confirmDialog('Kick ' + name + ' from the server?', 'Kick', true)) {
          sh.close();
          act('Kick ' + name, () => post('action.php', { action: 'kick', character: name }), { after: () => setTimeout(() => refreshStatus(false), 1500) });
        }
      }
    });
    sh.body.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.dataset.form === 'level') {
        const lvl = parseInt(f.level.value, 10);
        if (lvl > 0) runCommand(name, '#set level ' + lvl, true);
      } else if (f.dataset.form === 'item') {
        const id = parseInt(f.item.value, 10);
        const ch = parseInt(f.charges.value, 10);
        if (id > 0) runCommand(name, '#summonitem ' + id + (ch > 0 ? ' ' + ch : ''), true);
      } else if (f.dataset.form === 'free') {
        let cmd = f.cmd.value.trim();
        if (!cmd) return;
        if (cmd[0] !== '#' && cmd[0] !== '^') cmd = '#' + cmd;
        S.cmdHistory = [cmd].concat(S.cmdHistory.filter((c) => c !== cmd)).slice(0, 8);
        store.set('cmdHistory', S.cmdHistory);
        runCommand(name, cmd, self);
        f.cmd.value = '';
        $('[data-hist]', sh.body).innerHTML = S.cmdHistory.map((c) => '<button type="button" data-hc="' + h(c) + '">' + h(c) + '</button>').join('');
      }
    });
  }

  // ---------------------------------------------------------------- active character picker
  function pickActive() {
    return new Promise((resolve) => {
      let done = false;
      const sh = openSheet({ title: 'Who are you playing?', sub: 'Teleports and commands default to this character', onClose: () => { if (!done) resolve(null); } });
      const list = players();
      sh.body.innerHTML = !list.length
        ? '<div class="empty">' + icon('users') + '<b>No one is online</b></div>'
        : '<div class="list">' + list.map((p) =>
          '<button type="button" class="li" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left" data-pick="' + h(p.name) + '">' +
          badge(p.class) + '<div class="grow"><div class="t">' + h(p.name) + '</div><div class="s">Level ' + p.level + ' · ' + h(p.zone_name || p.state) + '</div></div>' +
          (S.active.toLowerCase() === p.name.toLowerCase() ? '<span class="chip gold">playing</span>' : '') + '</button>').join('') + '</div>' +
        (S.active ? '<div class="actions mt"><button class="btn ghost" type="button" data-pick="">Clear</button></div>' : '');
      sh.body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pick]');
        if (!b) return;
        done = true;
        setActive(b.dataset.pick);
        resolve(b.dataset.pick || null);
        sh.close();
      });
    });
  }

  // ---------------------------------------------------------------- create tab
  async function loadMeta() {
    try {
      S.meta = await api('testchar.php?meta=1');
    } catch (e) {
      S.meta = { accounts: [], max_level: 60, slots: 10, error: e.message };
    }
  }
  async function loadRaces(classId) {
    if (S.races[classId]) return S.races[classId];
    try {
      S.races[classId] = (await api('testchar.php?races=' + classId)).races;
    } catch (e) {
      S.races[classId] = Object.keys(RACES).map(Number);
    }
    return S.races[classId];
  }
  async function loadRecent() {
    try {
      S.recent = (await api('testchar.php?recent=1')).characters;
    } catch (e) {
      S.recent = [];
    }
  }

  function saveForm() {
    const f = Object.assign({}, S.form);
    f.password = ''; // never kept in the browser
    store.set('form', f);
  }

  async function renderCreate() {
    const v = $('#view');
    if (!S.meta) {
      v.innerHTML = '<div class="empty"><div class="spinner" style="margin:0 auto 10px"></div>Loading…</div>';
      await Promise.all([loadMeta(), loadRecent()]);
      if (S.tab !== 'create') return;
    }
    const F = S.form;
    const maxLevel = S.meta.max_level || 60;
    F.level = Math.min(Math.max(1, F.level), maxLevel);
    const races = await loadRaces(F.class);
    if (S.tab !== 'create') return;
    if (F.race && races.indexOf(F.race) < 0) F.race = 0;
    const accounts = S.meta.accounts || [];
    if (!F.newAccount && !accounts.some((a) => a.name === F.account)) F.account = accounts[0] ? accounts[0].name : '';
    if (!accounts.length) F.newAccount = true;
    const acct = accounts.find((a) => a.name === F.account);
    const full = !F.newAccount && acct && acct.chars >= (S.meta.slots || 10);

    const levels = [1, 5, 10, 20, 30, 40, 50, 55, 60, 65].filter((l) => l <= maxLevel);
    let html = '';
    if (S.status && !worldOnline()) html += offlineBanner();
    if (S.meta.error) html += '<div class="offline-banner">' + icon('alert') + '<span>' + h(S.meta.error) + '</span></div>';
    html += '<div class="section-head"><h2>Test character</h2><span class="spacer"></span></div>';
    html += '<form id="create-form" class="stack" autocomplete="off">';

    html += '<div class="card stack"><div class="field"><span>Class</span><div class="class-grid">' +
      Object.keys(CLASSES).map((id) => {
        const c = CLASSES[id];
        return '<button type="button" class="class-tile' + (Number(id) === F.class ? ' on' : '') + '" style="--arch:var(--' + c[2] + ')" data-class="' + id + '"><b>' + c[0] + '</b><small>' + h(c[1]) + '</small></button>';
      }).join('') + '</div></div>';

    html += '<div class="field"><span>Level</span><div class="level-box"><span class="level-num num" id="lvl-num">' + F.level + '</span>' +
      '<input type="range" id="lvl-range" min="1" max="' + maxLevel + '" value="' + F.level + '"></div>' +
      '<div class="chips">' + levels.map((l) => '<button type="button" data-level="' + l + '" class="' + (l === F.level ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div></div>';

    html += '<div class="card stack"><div class="field"><span>Race</span><div class="chips">' +
      '<button type="button" data-race="0" class="' + (!F.race ? 'on' : '') + '">Random</button>' +
      races.map((r) => '<button type="button" data-race="' + r + '" class="' + (F.race === r ? 'on' : '') + '">' + h(raceName(r)) + '</button>').join('') + '</div></div>' +
      '<div class="row"><div class="field"><span>Gender</span><div class="seg" data-seg="gender">' +
      [['', 'Random'], ['m', 'Male'], ['f', 'Female']].map((g) => '<button type="button" data-v="' + g[0] + '" class="' + (F.gender === g[0] ? 'on' : '') + '">' + g[1] + '</button>').join('') + '</div></div></div>' +
      '<label class="field"><span>Name</span><input name="charname" maxlength="15" pattern="[A-Za-z]{4,15}" placeholder="Random, from the client\'s name generator" value="' + h(F.name) + '"></label></div>';

    html += '<div class="card stack"><div class="field"><span>Gear</span><div class="seg" data-seg="tier">' +
      [['group', 'Best group gear'], ['none', 'No gear']].map((g) => '<button type="button" data-v="' + g[0] + '" class="' + (F.tier === g[0] ? 'on' : '') + '">' + g[1] + '</button>').join('') + '</div></div>' +
      '<div class="field"><span>Bots (built at its first zone-in)</span><div class="seg" data-seg="bots">' +
      [['', 'None'], ['group', 'Group of 5'], ['raid', 'Raid']].map((g) => '<button type="button" data-v="' + g[0] + '" class="' + ((F.bots.indexOf('raid') === 0 ? 'raid' : F.bots) === g[0] ? 'on' : '') + '">' + g[1] + '</button>').join('') + '</div></div>' +
      (F.bots.indexOf('raid') === 0
        ? '<div class="field"><span>Raid size: <b id="raid-n">' + F.raidGroups + '</b> groups (~' + (F.raidGroups * 6) + ' with you)</span><input type="range" id="raid-range" min="2" max="12" value="' + F.raidGroups + '" style="accent-color:var(--gold)"></div>'
        : '') + '</div>';

    html += '<div class="card stack"><label class="field"><span>Account</span><select name="account">' +
      accounts.map((a) => '<option value="' + h(a.name) + '"' + (!F.newAccount && a.name === F.account ? ' selected' : '') + '>' + h(a.name) + ' · ' + a.chars + '/' + (S.meta.slots || 10) + ' characters' + (a.status ? ' · status ' + a.status : '') + '</option>').join('') +
      '<option value="__new"' + (F.newAccount ? ' selected' : '') + '>+ New account…</option></select></label>' +
      (F.newAccount
        ? '<div class="row"><label class="field"><span>Account name</span><input name="newName" maxlength="20" pattern="[A-Za-z0-9]{1,20}" value="' + h(F.newName) + '" placeholder="testc" autocapitalize="off"></label>' +
          '<label class="field"><span>Password</span><input name="password" type="text" maxlength="20" value="' + h(F.password) + '" placeholder="max 20" autocapitalize="off"></label></div>'
        : '') +
      (full ? '<p class="hint" style="color:var(--bad)">That account is full: character select shows 10. Free a slot with #sunset or pick another account.</p>' : '') +
      (acct && acct.status >= 250 ? '<p class="hint">Status ' + acct.status + ' skips zone gates; a status 0 account tests content as players see it.</p>' : '') +
      '</div>';

    html += '<div class="summary">' + icon('spark') + '<span id="create-summary">' + h(createSummary()) + '</span></div>';
    html += '<button class="btn primary big block" type="submit" id="create-btn"' + (full || (S.build && S.build.state === 'pending') ? ' disabled' : '') + '>' + icon('spark') + 'Create character</button>';
    html += '</form>';

    html += '<div id="build-result" class="mt">' + buildResultHtml() + '</div>';
    html += '<div class="subhead">Newest characters</div><div class="card"><div class="list">' +
      ((S.recent || []).map((c) =>
        '<div class="li">' + badge(c.class) + '<div class="grow"><div class="t">' + h(c.name) + '</div>' +
        '<div class="s">Level ' + c.level + ' ' + h(raceName(c.race)) + ' ' + h(classInfo(c.class)[1]) + ' · ' + h(c.account || '?') + ' · ' + h(c.zone_name || '') + '</div></div>' +
        (c.created ? '<span class="faint" style="font-size:12px">' + timeAgo(c.created) + '</span>' : '') + '</div>').join('') || '<p class="hint">None yet.</p>') +
      '</div></div>';

    v.innerHTML = html;
    bindCreate();
  }

  function createSummary() {
    const F = S.form;
    const c = classInfo(F.class)[1];
    const race = F.race ? raceName(F.race) : 'random-race';
    const gender = F.gender === 'm' ? 'male ' : F.gender === 'f' ? 'female ' : '';
    const bots = !F.bots ? '' : F.bots === 'group' ? ', with a group of bots' : ', with a raid of ' + F.raidGroups + ' groups';
    const account = F.newAccount ? (F.newName ? 'new account ' + F.newName : 'a new account') : F.account;
    return 'Level ' + F.level + ' ' + gender + race + ' ' + c + (F.name ? ' named ' + F.name : '') + ', ' +
      (F.tier === 'group' ? 'best group gear' : 'no gear') + bots + ', on ' + account + '.';
  }

  function bindCreate() {
    const form = $('#create-form');
    if (!form) return;
    const F = S.form;
    const refreshSummary = () => { $('#create-summary').textContent = createSummary(); saveForm(); };

    form.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.type === 'submit') return;
      if (b.dataset.class) {
        F.class = Number(b.dataset.class);
        saveForm();
        renderCreate();
      } else if (b.dataset.level) {
        F.level = Number(b.dataset.level);
        $('#lvl-range').value = F.level;
        $('#lvl-num').textContent = F.level;
        $$('[data-level]', form).forEach((x) => x.classList.toggle('on', x === b));
        refreshSummary();
      } else if (b.dataset.race !== undefined) {
        F.race = Number(b.dataset.race);
        $$('[data-race]', form).forEach((x) => x.classList.toggle('on', x === b));
        refreshSummary();
      } else if (b.dataset.v !== undefined) {
        const seg = b.closest('[data-seg]').dataset.seg;
        if (seg === 'bots') {
          F.bots = b.dataset.v === 'raid' ? (F.raidGroups >= 12 ? 'raid' : 'raid:' + F.raidGroups) : b.dataset.v;
          saveForm();
          renderCreate();
          return;
        }
        F[seg] = b.dataset.v;
        $$('button', b.parentNode).forEach((x) => x.classList.toggle('on', x === b));
        refreshSummary();
      }
    });

    $('#lvl-range').addEventListener('input', (e) => {
      F.level = Number(e.target.value);
      $('#lvl-num').textContent = F.level;
      $$('[data-level]', form).forEach((x) => x.classList.toggle('on', Number(x.dataset.level) === F.level));
      refreshSummary();
    });
    const raid = $('#raid-range');
    if (raid) {
      raid.addEventListener('input', () => {
        F.raidGroups = Number(raid.value);
        F.bots = F.raidGroups >= 12 ? 'raid' : 'raid:' + F.raidGroups;
        raid.previousElementSibling.innerHTML = 'Raid size: <b>' + F.raidGroups + '</b> groups (~' + (F.raidGroups * 6) + ' with you)';
        refreshSummary();
      });
    }
    form.charname.addEventListener('input', () => { F.name = form.charname.value.trim(); refreshSummary(); });
    form.account.addEventListener('change', () => {
      F.newAccount = form.account.value === '__new';
      if (!F.newAccount) F.account = form.account.value;
      saveForm();
      renderCreate();
    });
    if (form.newName) form.newName.addEventListener('input', () => { F.newName = form.newName.value.trim(); refreshSummary(); });
    if (form.password) form.password.addEventListener('input', () => { F.password = form.password.value; });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitCreate();
    });
  }

  async function submitCreate() {
    const F = S.form;
    if (F.name && !/^[A-Za-z]{4,15}$/.test(F.name)) return toast('A name is 4 to 15 letters.', 'bad');
    const account = F.newAccount ? F.newName : F.account;
    if (!/^[A-Za-z0-9]{1,20}$/.test(account || '')) return toast('Pick an account, or name the new one (letters and digits).', 'bad');
    if (F.newAccount && !F.password) return toast('A new account needs a password.', 'bad');

    const body = {
      class: F.class, level: F.level, tier: F.tier, race: F.race, gender: F.gender, name: F.name,
      account: account, password: F.newAccount ? F.password : '', bots: F.bots,
    };
    S.build = { state: 'pending', messages: ['Sending the request…'], startedAt: Date.now() };
    paintBuild();
    let r;
    try {
      r = await post('testchar.php', body);
    } catch (e) {
      S.build = { state: 'bad', messages: [e.message] };
      paintBuild();
      logAction('Create character: ' + e.message, false);
      return;
    }
    if (!r.ok) {
      S.build = { state: 'bad', messages: [r.message] };
      paintBuild();
      logAction('Create character: ' + r.message, false);
      return;
    }
    S.build = { state: 'pending', ticket: r.ticket, messages: [r.message || 'Building…'], startedAt: Date.now() };
    paintBuild();

    // World answers within a second or two; give a busy server half a minute.
    for (let i = 0; i < 40; i++) {
      await sleep(i < 10 ? 700 : 1500);
      let p;
      try {
        p = await api('testchar.php?ticket=' + r.ticket);
      } catch (e) {
        continue;
      }
      if (!p.done) continue;
      S.build = { state: p.ok ? 'ok' : 'bad', messages: p.messages.length ? p.messages : [p.ok ? 'Done.' : 'Failed.'] };
      logAction(S.build.messages[0], p.ok);
      toast(p.ok ? S.build.messages[0] : 'Character not created', p.ok ? 'ok' : 'bad');
      if (p.ok) {
        F.name = '';
        if (F.newAccount) {
          F.newAccount = false;
          F.account = F.newName;
          F.newName = '';
          F.password = '';
        }
        saveForm();
        await Promise.all([loadMeta(), loadRecent()]);
      }
      if (S.tab === 'create') renderCreate();
      return;
    }
    S.build = { state: 'bad', messages: ['No answer from the world server. Is this server built from the admin-panel branch? Check the world log for [TestChar].'] };
    paintBuild();
  }

  function buildResultHtml() {
    const b = S.build;
    if (!b) return '';
    const head = b.state === 'pending'
      ? '<div class="rh"><span class="spinner"></span>Building…</div>'
      : b.state === 'ok' ? '<div class="rh">' + icon('check') + 'Character ready</div>' : '<div class="rh">' + icon('alert') + 'Not created</div>';
    return '<div class="result ' + (b.state === 'pending' ? '' : b.state) + '">' + head + b.messages.map((m) => '<p>' + h(m) + '</p>').join('') + '</div>';
  }
  function paintBuild() {
    const el = $('#build-result');
    if (el) el.innerHTML = buildResultHtml();
    const btn = $('#create-btn');
    if (btn) btn.disabled = !!(S.build && S.build.state === 'pending');
  }

  // ---------------------------------------------------------------- server tab
  function serverView() {
    let out = offlineBanner();
    if (!S.status) return out;
    const online = worldOnline();
    const locked = !!(S.status.world && S.status.world.locked);
    out += '<div class="section-head"><h2>Server</h2><span class="spacer"></span>' +
      '<button class="btn sm ghost" type="button" data-act="logout">' + icon('logout') + 'Log out</button></div>';
    out += '<div class="stats">' +
      '<div class="card stat"><b class="num">' + players().length + '</b><small>players</small></div>' +
      '<div class="card stat"><b class="num">' + zones().length + '</b><small>zones up</small></div>' +
      '<div class="card stat"><b class="num">' + (S.status.idle || 0) + '</b><small>idle servers</small></div></div>';

    out += '<div class="grid two mt">';
    out += '<div class="card stack"><div class="prow">' + icon('megaphone') + '<b>Broadcast</b></div>' +
      '<form class="stack" data-form="broadcast"><label class="field"><textarea name="msg" maxlength="400" placeholder="Server going down for a rebuild in 5 minutes"></textarea></label>' +
      '<button class="btn primary" type="submit"' + (online ? '' : ' disabled') + '>Send to everyone</button></form></div>';

    out += '<div class="card stack"><div class="prow">' + icon('lock') + '<b>World lock</b><span class="spacer" style="flex:1"></span>' +
      (locked ? '<span class="chip bad">locked</span>' : '<span class="chip ok">open</span>') + '</div>' +
      '<p class="muted" style="margin:0;font-size:14px">A locked world only lets GMs log in.</p>' +
      '<button class="btn' + (locked ? ' primary' : '') + '" type="button" data-act="' + (locked ? 'unlock' : 'lock') + '"' + (online ? '' : ' disabled') + '>' + (locked ? 'Unlock the world' : 'Lock the world') + '</button></div>';
    out += '</div>';

    out += '<div class="subhead">Reload without a restart</div><div class="card stack">' +
      '<div class="chips">' + RELOADS.map((r) => '<button type="button" data-reload="' + r[0] + '"' + (online ? '' : ' disabled') + '>' + h(r[1]) + '</button>').join('') + '</div>' +
      '<div class="chips"><button type="button" data-reload="world" data-repop="0"' + (online ? '' : ' disabled') + '>Quests, all zones</button>' +
      '<button type="button" data-reload="world" data-repop="1"' + (online ? '' : ' disabled') + '>Quests + repop all</button>' +
      '<button type="button" data-reload="world" data-repop="2"' + (online ? '' : ' disabled') + '>Quests + force repop all</button></div></div>';

    out += '<div class="subhead" style="display:flex;align-items:center">Activity<span style="flex:1"></span><button class="btn sm ghost" type="button" data-act="clear-log">Clear</button></div>' +
      '<div class="card log"><div class="list" id="log-list"></div></div>';
    return out;
  }

  function renderServerLog() {
    const el = $('#log-list');
    if (!el) return;
    el.innerHTML = !S.log.length
      ? '<p class="hint">Actions you take from this browser show up here.</p>'
      : S.log.map((l) => '<div class="li">' + '<span class="chip ' + (l.ok ? 'ok' : 'bad') + '">' + (l.ok ? 'ok' : 'fail') + '</span>' +
        '<div class="grow"><div class="t">' + h(l.text) + '</div></div><time>' + timeAgo(l.t) + '</time></div>').join('');
  }

  // ---------------------------------------------------------------- global clicks
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act], [data-reload]');
    if (!t || !$('#view').contains(t)) return;
    const a = t.dataset.act;
    if (t.dataset.reload) {
      const type = t.dataset.reload;
      const repop = Number(t.dataset.repop || 0);
      if (type === 'world' && repop === 2 && !(await confirmDialog('Reload every quest and force-repop every zone?', 'Do it', true))) return;
      act('Reload ' + type, () => post('action.php', { action: 'reload', type: type, repop: repop }));
      return;
    }
    if (a === 'tp') openTeleportSheet(t.dataset.name);
    else if (a === 'cmd') openCommandSheet(t.dataset.name);
    else if (a === 'play') setActive(t.dataset.name);
    else if (a === 'unplay') setActive('');
    else if (a === 'npcs') openNpcSheet(Number(t.dataset.sid));
    else if (a === 'repop') repop(t.dataset.sid, false);
    else if (a === 'repop-force') repop(t.dataset.sid, true);
    else if (a === 'zone-more') zoneMore(t.dataset.sid);
    else if (a === 'boot') bootZone();
    else if (a === 'lock') {
      if (await confirmDialog('Lock the world? Only GMs can log in while it is locked.', 'Lock', true)) {
        act('Lock', () => post('action.php', { action: 'lock' }), { after: () => refreshStatus(false) });
      }
    } else if (a === 'unlock') act('Unlock', () => post('action.php', { action: 'unlock' }), { after: () => refreshStatus(false) });
    else if (a === 'clear-log') { S.log = []; store.set('log', []); renderServerLog(); }
    else if (a === 'logout') {
      await api('session.php', { method: 'DELETE' }).catch(() => null);
      showLogin();
    }
  });

  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (f.dataset.form === 'broadcast') {
      e.preventDefault();
      const msg = f.msg.value.trim();
      if (!msg) return;
      act('Broadcast', () => post('action.php', { action: 'broadcast', message: msg }), { after: () => { f.msg.value = ''; } });
    }
  });

  $$('.tab').forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)));
  window.addEventListener('hashchange', () => {
    const t = location.hash.slice(1);
    if (TABS.indexOf(t) >= 0 && t !== S.tab && !$('#app').hidden) setTab(t);
  });
  $('#refresh-btn').addEventListener('click', () => {
    if (S.tab === 'create') {
      S.meta = null;
      renderCreate();
    }
    refreshStatus(true);
  });
  $('#active-pill').addEventListener('click', () => pickActive());

  // ---------------------------------------------------------------- boot
  async function start() {
    $('#login').hidden = true;
    $('#app').hidden = false;
    const fromHash = location.hash.slice(1);
    setTab(TABS.indexOf(fromHash) >= 0 ? fromHash : TABS.indexOf(S.tab) >= 0 ? S.tab : 'players');
    await refreshStatus(false);
    startPolling();
  }

  (async () => {
    try {
      const s = await api('session.php', { loginCall: true });
      if (s.authed) start();
      else showLogin();
    } catch (e) {
      showLogin();
      $('#login-error').textContent = e.message;
    }
  })();
})();
