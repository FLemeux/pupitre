// Pupitre — version PC (appli web installable).
// Même format de bibliothèque que l'appli Android : sauvegarde .zip (songs/*.cho + setlists.json).
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');

// ======================= Stockage =======================
const KEY = 'pupitre.v1';
let DB;
try { DB = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { DB = {}; }
DB.songs = DB.songs || {};          // id → texte ChordPro
DB.setlists = DB.setlists || [];    // [{id, name, songs: [ids]}]
DB.sites = DB.sites || [];          // sites ajoutés
const P = DB.prefs = Object.assign({
  theme: 0, frenchNotes: true, accMode: 0, fontScale: 1, hideChords: false, grid: false,
  favorites: [], recents: [], tr: {}, speed: {},
}, DB.prefs || {});

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(DB)); }
  catch (e) { toast('Enregistrement impossible : ' + e.message); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

let SONGS = [];
function rebuild() {
  SONGS = Object.entries(DB.songs).map(([id, text]) => {
    const s = SongFormat.parse(id, text);
    s.sortKey = sortKeyOf(s.title);
    s.searchText = normalizeForSearch([s.title, s.artist, s.tags.join(' '), ChordPro.lyricsOnly(s.body)].join(' '));
    const c = (s.sortKey[0] || '#').toUpperCase();
    s.letter = c >= 'A' && c <= 'Z' ? c : '#';
    return s;
  }).sort((a, b) => a.sortKey.localeCompare(b.sortKey, 'fr'));
}
const byId = id => SONGS.find(s => s.id === id);

function putSong(s) {
  if (!s.id) s.id = SongFormat.newId(s.title);
  DB.songs[s.id] = SongFormat.serialize(s);
  save(); rebuild();
  return s.id;
}
function deleteSong(id) {
  delete DB.songs[id];
  P.favorites = P.favorites.filter(x => x !== id);
  P.recents = P.recents.filter(x => x !== id);
  DB.setlists.forEach(sl => { sl.songs = sl.songs.filter(x => x !== id); });
  save(); rebuild();
}

// ======================= Utilitaires d'interface =======================
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
}
function applyTheme() {
  const dark = P.theme === 2 || (P.theme === 0 && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  applyColors();
}

// ----- Couleurs personnalisées (une série pour le thème clair, une pour le sombre) -----
const COLOR_SLOTS = [
  ['accent', 'Titre, onglets et boutons'],
  ['chord', 'Accords'],
  ['section', 'Titres de parties (Couplet, Refrain…)'],
  ['text', 'Texte des paroles'],
  ['bg', 'Fond de la page'],
  ['surface', 'Barres du haut et du bas, fenêtres'],
  ['gold', 'Favoris et boutons activés'],
];
const COLOR_DEFAULTS = {
  light: { accent: '#7a2434', chord: '#8e2438', section: '#8e2438', text: '#2b2520', bg: '#f3eddf', surface: '#fbf8f0', gold: '#a07a2c' },
  dark: { accent: '#d48c97', chord: '#e6a4ae', section: '#e6a4ae', text: '#eee4d0', bg: '#1e1915', surface: '#28211c', gold: '#d4af63' },
};
const SWATCHES = {
  light: ['#7a2434', '#a3263a', '#b8461f', '#9a6a12', '#3d6b2f', '#1f6b63', '#24508a', '#2e3a6e', '#5b3a82', '#8a2f6b', '#2b2520', '#6b6259'],
  dark: ['#e6a4ae', '#f08c84', '#f2a96b', '#e7c766', '#a8d08d', '#7fd1c3', '#8fb8ef', '#a9a6f0', '#cfa4ec', '#ef9ccc', '#eee4d0', '#b5aa98'],
  bg: ['#f3eddf', '#ffffff', '#f4f1ea', '#eef2f0', '#eef1f6', '#f6eef0', '#fbf3da', '#1e1915', '#16191f', '#121a17', '#1c1726', '#000000'],
};
const MOODS = {
  light: [['Bordeaux', {}], ['Bleu encre', { accent: '#24508a', chord: '#1f4e8c', section: '#24508a', gold: '#b07d1c' }],
    ['Vert sapin', { accent: '#2f5d3a', chord: '#2f6b3f', section: '#2f5d3a', gold: '#a07a2c' }],
    ['Prune', { accent: '#5b2a5e', chord: '#7a2f74', section: '#5b2a5e', gold: '#a07a2c' }],
    ['Noir et blanc', { accent: '#222222', chord: '#000000', section: '#444444', text: '#111111', bg: '#ffffff', surface: '#f5f5f5', gold: '#666666' }]],
  dark: [['Bordeaux', {}], ['Bleu nuit', { accent: '#8fb8ef', chord: '#9cc4f5', section: '#8fb8ef', bg: '#141820', surface: '#1d2230' }],
    ['Vert sapin', { accent: '#93c59f', chord: '#a8d08d', section: '#93c59f', bg: '#131a16', surface: '#1b241f' }],
    ['Scène (or)', { accent: '#e7c766', chord: '#f2c94c', section: '#e7c766', bg: '#121212', surface: '#1c1c1c' }]],
};
const themeName = () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
function contrastText(hex) {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2] > .4 ? '#1e1915' : '#fbf8f0';
}
function applyColors() {
  const st = document.documentElement.style, t = themeName();
  const custom = (P.colors && P.colors[t]) || {};
  const all = Object.assign({}, COLOR_DEFAULTS[t], custom);
  ['accent', 'chord', 'section', 'text', 'bg', 'surface', 'gold', 'muted', 'line', 'surface2', 'on-accent', 'on-gold'].forEach(k => st.removeProperty('--' + k));
  if (!Object.keys(custom).length) return;
  for (const [k] of COLOR_SLOTS) if (custom[k]) st.setProperty('--' + k, custom[k]);
  if (custom.text || custom.bg || custom.surface) {
    st.setProperty('--muted', `color-mix(in srgb, ${all.text} 62%, ${all.bg})`);
    st.setProperty('--line', `color-mix(in srgb, ${all.text} 18%, ${all.bg})`);
    st.setProperty('--surface2', `color-mix(in srgb, ${all.text} 9%, ${all.surface})`);
  }
  st.setProperty('--on-accent', contrastText(all.accent));
  st.setProperty('--on-gold', contrastText(all.gold));
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = all.surface;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

const overlay = $('#overlay');
function openSheet(html, onReady) {
  overlay.innerHTML = `<div class="sheet" role="dialog">${html}</div>`;
  overlay.classList.add('open');
  if (onReady) onReady(overlay.firstElementChild);
}
function closeSheet() { overlay.classList.remove('open'); overlay.innerHTML = ''; }
overlay.addEventListener('click', e => { if (e.target === overlay) closeSheet(); });

function ask(title, value = '', okLabel = 'OK') {
  return new Promise(res => {
    openSheet(`<h2>${esc(title)}</h2><div class="form" style="padding:12px 0 0">
      <input id="askIn" value="${esc(value)}"><div class="row" style="justify-content:flex-end">
      <button class="btn" id="askNo" style="flex:none">Annuler</button><button class="btn primary" id="askOk" style="flex:none">${esc(okLabel)}</button></div></div>`,
    el => {
      const inp = $('#askIn', el); inp.focus(); inp.select();
      const done = v => { closeSheet(); res(v); };
      $('#askOk', el).onclick = () => done(inp.value.trim());
      $('#askNo', el).onclick = () => done(null);
      inp.onkeydown = e => { if (e.key === 'Enter') done(inp.value.trim()); };
    });
  });
}
function confirmBox(title, text, okLabel) {
  return new Promise(res => {
    openSheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row" style="justify-content:flex-end">
      <button class="btn" id="cNo" style="flex:none">Annuler</button><button class="btn primary" id="cOk" style="flex:none">${esc(okLabel)}</button></div>`,
    el => {
      $('#cOk', el).onclick = () => { closeSheet(); res(true); };
      $('#cNo', el).onclick = () => { closeSheet(); res(false); };
    });
  });
}

function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) | 0; return Math.abs(h); }
function avatar(s) {
  if (s.icon) return `<div class="avatar emoji">${esc(s.icon)}</div>`;
  return `<div class="avatar">${esc(s.letter)}</div>`;
}

// Menus déroulants et actions (délégation globale)
const ACT = {};
document.addEventListener('click', e => {
  const m = e.target.closest('[data-menu]');
  $$('.menu.open').forEach(x => { if (!m || x.id !== m.dataset.menu) x.classList.remove('open'); });
  if (m) { $('#' + m.dataset.menu).classList.toggle('open'); return; }
  const a = e.target.closest('[data-act]');
  if (a && ACT[a.dataset.act]) ACT[a.dataset.act](a, e);
});

// ======================= Navigation =======================
const ui = { tab: 0, query: '', filter: 0, artist: null, tag: null };
let leaveView = null;
function route() {
  if (leaveView) { leaveView(); leaveView = null; }
  closeSheet();
  window.scrollTo(0, 0);
  const h = location.hash.slice(1) || '/';
  const qi = h.indexOf('?');
  const path = qi >= 0 ? h.slice(0, qi) : h;
  const params = new URLSearchParams(qi >= 0 ? h.slice(qi + 1) : '');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'song' && parts[1]) return renderSong(parts[1], params);
  if (parts[0] === 'edit') return renderEdit(parts[1] === 'new' ? null : parts[1]);
  if (parts[0] === 'import') return renderImport(params);
  if (parts[0] === 'setlist' && parts[1]) return renderSetlist(parts[1]);
  renderLibrary();
}
window.addEventListener('hashchange', route);
const go = h => { location.hash = h; };
ACT.back = () => { if (history.length > 1) history.back(); else go('#/'); };

// ======================= Bibliothèque =======================
function renderLibrary() {
  app.innerHTML = `
  <div class="topbar">
    <h1 class="brand">Pupitre</h1><div class="spacer"></div>
    <button class="icon-btn" data-act="toggleGrid" title="Liste ou icônes">${P.grid ? '☰' : '▦'}</button>
    <div class="menu-wrap"><button class="icon-btn" data-menu="mainMenu" title="Menu">⋮</button>
      <div class="menu" id="mainMenu">
        <button data-act="export">💾 Sauvegarder la bibliothèque (.zip)</button>
        <button data-act="files">📂 Importer des fichiers / restaurer une sauvegarde</button>
        <button data-act="settings">⚙️ Réglages</button>
      </div></div>
  </div>
  <div class="tabs">${['Morceaux', 'Artistes', 'Tags', 'Setlists'].map((t, i) =>
    `<button data-tab="${i}" class="${ui.tab === i ? 'on' : ''}">${t}</button>`).join('')}</div>
  <div id="libContent"></div>
  <div class="fab menu-wrap"><button class="btn primary" data-menu="addMenu">＋ Ajouter</button>
    <div class="menu" id="addMenu">
      <button data-act="import">🌐 Depuis un site / coller paroles + accords</button>
      <button data-act="new">✏️ Saisie manuelle</button>
      <button data-act="files">📂 Fichiers (.cho, .txt, .zip)</button>
      <button data-act="newSet">🎶 Nouvelle setlist</button>
    </div></div>`;
  $$('[data-tab]').forEach(b => b.onclick = () => { ui.tab = +b.dataset.tab; renderLibrary(); });
  const el = $('#libContent');
  if (ui.tab === 0) renderSongsTab(el);
  else if (ui.tab === 1) renderGroups(el, true);
  else if (ui.tab === 2) renderGroups(el, false);
  else renderSetlistsTab(el);
}
ACT.toggleGrid = () => { P.grid = !P.grid; save(); renderLibrary(); };
ACT.import = () => go('#/import');
ACT.new = () => go('#/edit/new');
ACT.newSet = async () => {
  const name = await ask('Nouvelle setlist', '', 'Créer');
  if (name === null) return;
  const sl = { id: 'set-' + Date.now().toString(36), name: name || 'Nouvelle setlist', songs: [] };
  DB.setlists.push(sl); save(); go('#/setlist/' + sl.id);
};

function renderSongsTab(el) {
  el.innerHTML = `
  <div class="lib-tools">
    <input class="search" id="q" placeholder="Rechercher : titre, artiste, paroles…" value="${esc(ui.query)}" autocomplete="off">
    <div class="chips">
      ${['Tous', 'Favoris', 'Récents'].map((c, i) => `<button class="chip ${ui.filter === i ? 'on' : ''}" data-filter="${i}">${c}</button>`).join('')}
      ${ui.artist !== null ? `<button class="chip on" data-act="clearArtist">${esc(ui.artist || '(sans artiste)')} ✕</button>` : ''}
      ${ui.tag !== null ? `<button class="chip on" data-act="clearTag">#${esc(ui.tag)} ✕</button>` : ''}
    </div>
  </div>
  <div class="lib-body" id="songList"></div>`;
  $('#q').addEventListener('input', e => { ui.query = e.target.value; renderSongList(); });
  $$('[data-filter]').forEach(b => b.onclick = () => { ui.filter = +b.dataset.filter; renderLibrary(); });
  renderSongList();
}
ACT.clearArtist = () => { ui.artist = null; renderLibrary(); };
ACT.clearTag = () => { ui.tag = null; renderLibrary(); };

function filteredSongs() {
  const words = normalizeForSearch(ui.query.trim()).split(/\s+/).filter(Boolean);
  let base = ui.filter === 1 ? SONGS.filter(s => P.favorites.includes(s.id))
    : ui.filter === 2 ? P.recents.map(byId).filter(Boolean) : SONGS;
  return base.filter(s => (ui.artist === null || s.artist === ui.artist) &&
    (ui.tag === null || s.tags.includes(ui.tag)) && words.every(w => s.searchText.includes(w)));
}

function renderSongList() {
  const box = $('#songList');
  $$('.alpha').forEach(x => x.remove());
  const list = filteredSongs();
  if (!SONGS.length) {
    box.innerHTML = `<div class="empty"><b>Votre pupitre est vide.</b><br><br>
      • <b>＋ Ajouter › Depuis un site</b> : ouvrez un morceau sur la Boîte à chansons, le Carnet de notes ou Ultimate Guitar, puis le bouton « → Pupitre » de votre barre de favoris.<br>
      • <b>Coller</b> : un texte avec les accords au-dessus des paroles est converti automatiquement.<br>
      • <b>Fichiers</b> : la sauvegarde <b>.zip</b> de l'appli Android, ou des fichiers .cho / .txt.</div>`;
    return;
  }
  if (!list.length) { box.innerHTML = `<div class="empty">Aucun morceau ne correspond.</div>`; return; }
  if (P.grid) {
    box.innerHTML = `<div class="grid">${list.map(s => `
      <div class="card" data-song="${esc(s.id)}">${avatar(s)}<div class="t">${esc(s.title)}</div><div class="a">${esc(s.artist)}</div></div>`).join('')}</div>`;
  } else {
    const grouped = ui.filter !== 2;
    let lastL = null;
    box.innerHTML = '<div class="toc">' + list.map((s, i) => {
      let h = '';
      if (grouped && s.letter !== lastL) { lastL = s.letter; h = `<div class="letter" id="L-${s.letter}">${s.letter}</div>`; }
      return h + `<div class="song-row" data-song="${esc(s.id)}" tabindex="0">
        ${s.icon ? `<span class="ico">${esc(s.icon)}</span>` : ''}<span class="t">${esc(s.title)}</span>
        <span class="lead"></span><span class="a">${esc(s.artist)}</span>${s.key ? `<span class="k">${esc(s.key)}</span>` : ''}
        ${P.favorites.includes(s.id) ? '<span class="fav" title="Favori">★</span>' : ''}</div>`;
    }).join('') + '</div>';
    if (grouped && !ui.query.trim() && list.length > 12) {
      const letters = [...new Set(list.map(s => s.letter))];
      const bar = document.createElement('div');
      bar.className = 'alpha';
      bar.innerHTML = letters.map(l => `<button data-l="${l}">${l}</button>`).join('');
      bar.onclick = e => {
        const b = e.target.closest('[data-l]');
        if (b) { const r = document.getElementById('L-' + b.dataset.l); window.scrollTo({ top: r.getBoundingClientRect().top + window.scrollY - 70 }); }
      };
      app.appendChild(bar);
    }
  }
  box.onclick = e => { const r = e.target.closest('[data-song]'); if (r) go('#/song/' + encodeURIComponent(r.dataset.song)); };
  box.onkeydown = e => { const r = e.target.closest('[data-song]'); if (r && e.key === 'Enter') go('#/song/' + encodeURIComponent(r.dataset.song)); };
}

function renderGroups(el, artists) {
  const counts = {};
  SONGS.forEach(s => (artists ? [s.artist] : s.tags).forEach(k => { counts[k] = (counts[k] || 0) + 1; }));
  const keys = Object.keys(counts).sort((a, b) => normalizeForSearch(a).localeCompare(normalizeForSearch(b), 'fr'));
  if (!keys.length) {
    el.innerHTML = `<div class="lib-body"><div class="empty">${artists ? 'Aucun morceau pour l\'instant.'
      : 'Aucun tag pour l\'instant : ajoutez-en en modifiant un morceau (ex. « à travailler », « avec les enfants »).'}</div></div>`;
    return;
  }
  el.innerHTML = `<div class="lib-body" style="padding-top:10px">${keys.map(k => `
    <div class="group-row" data-key="${esc(k)}"><span>${artists ? esc(k || '(sans artiste)') : '#' + esc(k)}</span><span>${counts[k]}</span></div>`).join('')}</div>`;
  $$('[data-key]', el).forEach(r => r.onclick = () => {
    ui.query = ''; ui.filter = 0;
    if (artists) { ui.artist = r.dataset.key; ui.tag = null; } else { ui.tag = r.dataset.key; ui.artist = null; }
    ui.tab = 0; renderLibrary();
  });
}

function renderSetlistsTab(el) {
  el.innerHTML = `<div class="lib-body" style="padding-top:14px">
    <button class="btn" data-act="newSet">＋ Nouvelle setlist</button>
    <div style="margin-top:10px">${DB.setlists.map(sl => `
      <div class="group-row" data-set="${esc(sl.id)}"><span>🎶 ${esc(sl.name)}</span><span>${sl.songs.length} morceau(x)</span></div>`).join('')}</div></div>`;
  $$('[data-set]', el).forEach(r => r.onclick = () => go('#/setlist/' + encodeURIComponent(r.dataset.set)));
}

ACT.settings = () => {
  const radio = (name, opts, val) => `<div class="radio-row">${opts.map((o, i) =>
    `<label><input type="radio" name="${name}" value="${i}" ${i === val ? 'checked' : ''}> ${o}</label>`).join('')}</div>`;
  openSheet(`<h2>Réglages</h2>
    <h4>Thème</h4>${radio('theme', ['Système', 'Clair', 'Sombre'], P.theme)}
    <h4>Couleurs</h4><div id="colorBox"></div>
    <h4>Noms des notes (fiches d'accords)</h4>${radio('notes', ['Do Ré Mi', 'C D E'], P.frenchNotes ? 0 : 1)}
    <h4>Altérations des accords transposés</h4>${radio('acc', ['Auto', '♯', '♭'], P.accMode)}
    <div class="row" style="justify-content:flex-end"><button class="btn primary" id="sOk" style="flex:none">Fermer</button></div>`,
  el => {
    el.addEventListener('change', e => {
      const v = +e.target.value;
      if (e.target.name === 'theme') { P.theme = v; applyTheme(); drawColors(); }
      if (e.target.name === 'notes') P.frenchNotes = v === 0;
      if (e.target.name === 'acc') P.accMode = v;
      save();
    });
    $('#sOk', el).onclick = closeSheet;
    const box = $('#colorBox', el);
    function drawColors() {
      const t = themeName(), cur = Object.assign({}, COLOR_DEFAULTS[t], (P.colors || {})[t]);
      box.innerHTML = `<p class="hint">Réglages du thème ${t === 'dark' ? 'sombre' : 'clair'} (l'autre thème garde ses propres couleurs). Le carré ouvre la palette complète.</p>
        <div class="moods">${MOODS[t].map((m, i) => `<button class="chip mood" data-mood="${i}"><i style="background:${m[1].chord || COLOR_DEFAULTS[t].chord}"></i>${esc(m[0])}</button>`).join('')}</div>
        <div class="colors">${COLOR_SLOTS.map(([k, label]) => {
          const sw = (k === 'bg' || k === 'surface') ? SWATCHES.bg : k === 'text' ? [COLOR_DEFAULTS[t].text, '#000000', '#ffffff', '#3a3a3a', '#1f2a44', '#e8e8e8'] : SWATCHES[t];
          return `<div class="crow" data-k="${k}"><span class="lbl">${label}</span>
            <span class="sw">${sw.map(c => `<button style="background:${c}" data-c="${c}" title="${c}" class="${c === cur[k] ? 'on' : ''}"></button>`).join('')}</span>
            <input type="color" value="${cur[k]}" aria-label="${esc(label)}">
            <button class="reset" title="Couleur d'origine">↺</button></div>`;
        }).join('')}</div>
        <div class="row" style="justify-content:flex-start"><button class="btn" id="cReset" style="flex:none">Remettre toutes les couleurs d'origine</button></div>`;
    }
    const setColor = (k, c) => {
      const t = themeName();
      P.colors = P.colors || {}; P.colors[t] = P.colors[t] || {};
      if (c === null || c === COLOR_DEFAULTS[t][k]) delete P.colors[t][k]; else P.colors[t][k] = c;
      applyColors(); save();
    };
    box.addEventListener('input', e => {
      const row = e.target.closest('.crow');
      if (row && e.target.type === 'color') { setColor(row.dataset.k, e.target.value); $$('.sw button', row).forEach(b => b.classList.toggle('on', b.dataset.c === e.target.value)); }
    });
    box.addEventListener('change', e => e.stopPropagation());
    box.addEventListener('click', e => {
      const row = e.target.closest('.crow'), t = themeName();
      if (e.target.dataset.c && row) { setColor(row.dataset.k, e.target.dataset.c); drawColors(); }
      else if (e.target.classList.contains('reset') && row) { setColor(row.dataset.k, null); drawColors(); }
      else if (e.target.closest('[data-mood]')) {
        P.colors = P.colors || {}; P.colors[t] = Object.assign({}, MOODS[t][+e.target.closest('[data-mood]').dataset.mood][1]);
        applyColors(); save(); drawColors();
      } else if (e.target.id === 'cReset') { if (P.colors) delete P.colors[t]; applyColors(); save(); drawColors(); }
    });
    drawColors();
  });
};

// ======================= Import / export de fichiers =======================
ACT.files = () => $('#fileInput').click();
$('#fileInput').addEventListener('change', async e => {
  const files = [...e.target.files];
  e.target.value = '';
  let nSongs = 0, nSets = 0;
  const decode = buf => {
    const utf = new TextDecoder('utf-8').decode(buf);
    return utf.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(buf) : utf.replace(/^\uFEFF/, '');
  };
  const addText = (name, text) => {
    const base = name.replace(/^.*\//, '').replace(/\.[^.]+$/, '');
    let s;
    if (/\{\s*(title|t)\s*:/.test(text)) s = SongFormat.parse('', text, base);
    else { const [t, a] = guessTitleArtist(base); s = { title: t, artist: a, key: '', tempo: '', tags: [], icon: '', body: ChordImport.toChordPro(text) }; }
    s.id = '';
    putSong(s); nSongs++;
  };
  try {
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) {
        const zip = await JSZip.loadAsync(f);
        for (const [path, entry] of Object.entries(zip.files)) {
          if (entry.dir) continue;
          const name = path.replace(/^.*\//, '');
          if (name === 'setlists.json') {
            try {
              JSON.parse(await entry.async('string')).forEach(sl => {
                if (!DB.setlists.some(x => x.id === sl.id)) { DB.setlists.push({ id: sl.id, name: sl.name, songs: sl.songs || [] }); nSets++; }
              });
            } catch (err) { /* setlists illisibles : on ignore */ }
          } else if (/\.(cho|pro|chordpro)$/i.test(name)) {
            // On garde l'identifiant d'origine pour que les setlists retrouvent leurs morceaux.
            const id = name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '-');
            DB.songs[id] = SongFormat.serialize(SongFormat.parse(id, decode(await entry.async('uint8array')), id));
            nSongs++;
          }
        }
        save(); rebuild();
      } else {
        addText(f.name, decode(new Uint8Array(await f.arrayBuffer())));
      }
    }
    toast(`${nSongs} morceau(x) importé(s)` + (nSets ? `, ${nSets} setlist(s)` : ''));
    route();
  } catch (err) {
    toast('Import impossible : ' + err.message);
  }
});

ACT.export = async () => {
  const zip = new JSZip();
  Object.entries(DB.songs).forEach(([id, text]) => zip.file(`songs/${id}.cho`, text));
  zip.file('setlists.json', JSON.stringify(DB.setlists, null, 2));
  const blob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `pupitre-sauvegarde-${new Date().toISOString().slice(0, 10)}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast(`Sauvegarde : ${Object.keys(DB.songs).length} morceau(x)`);
};

// ======================= Morceau =======================
const FORWARD = ['PageDown', 'ArrowDown', 'ArrowRight', ' ', 'Enter', 'MediaTrackNext'];
const BACKWARD = ['PageUp', 'ArrowUp', 'ArrowLeft', 'MediaTrackPrevious'];

function renderSong(id, params) {
  let s = byId(id);
  if (!s) return go('#/');
  P.recents = [id, ...P.recents.filter(x => x !== id)].slice(0, 30); save();

  const setId = params.get('set');
  const sl = setId ? DB.setlists.find(x => x.id === setId) : null;
  const ids = sl ? sl.songs.filter(byId) : [];
  const idx = +(params.get('i') || 0);
  const stepSet = d => {
    const ni = idx + d;
    if (!sl || ni < 0 || ni >= ids.length) return false;
    location.replace(`#/song/${encodeURIComponent(ids[ni])}?set=${encodeURIComponent(sl.id)}&i=${ni}`);
    return true;
  };

  app.innerHTML = `
  <div class="topbar">
    <button class="icon-btn" data-act="back" title="Retour">←</button>
    <div class="titles"><div class="t">${esc(s.title)}</div><div class="a">${esc(s.artist)}</div></div>
    ${sl ? `<button class="icon-btn" id="prevSong" ${idx <= 0 ? 'disabled' : ''} title="Morceau précédent">⏮</button>
      <span>${idx + 1}/${ids.length}</span>
      <button class="icon-btn" id="nextSong" ${idx >= ids.length - 1 ? 'disabled' : ''} title="Morceau suivant">⏭</button>` : ''}
    <button class="btn claude-btn" id="claudeBtn" title="Compléter et corriger les accords avec Claude">✦ Claude</button>
    <button class="icon-btn" id="listenBtn" title="Écouter le morceau">🎧</button>
    <button class="icon-btn" id="recBtn" title="Enregistrements">🎙</button>
    <button class="icon-btn" id="favBtn" title="Favori" style="color:var(--gold)">${P.favorites.includes(id) ? '★' : '☆'}</button>
    <div class="menu-wrap"><button class="icon-btn" data-menu="songMenu">⋮</button>
      <div class="menu" id="songMenu">
        <button id="mEdit">✏️ Modifier</button>
        <button id="mSet">🎶 Ajouter à une setlist</button>
        <button id="mChords">${P.hideChords ? '🎼 Afficher les accords' : '📝 Paroles seules'}</button>
        <button id="mShare">📤 Partager le morceau</button>
        <button id="mPrint">🖨️ Imprimer</button>
        ${DB.undo && DB.undo.id === id ? '<button id="mUndo">↶ Annuler la dernière correction</button>' : ''}
        <button id="mDel">🗑️ Supprimer le morceau</button>
      </div></div>
  </div>
  <div class="song" id="songBody"></div>
  <div class="bottom">
  <div class="voicebar" id="voiceBar" hidden></div>
  <div class="playerbar" id="playerBar" hidden></div>
  <div class="bottombar">
    <button class="icon-btn" id="trDown" title="Descendre d'un demi-ton">−</button>
    <span class="tr-label" id="trLabel" title="Revenir au ton d'origine"></span>
    <button class="icon-btn" id="trUp" title="Monter d'un demi-ton">+</button>
    <button class="icon-btn" id="accBtn" title="Dièses / bémols"></button>
    <span class="sep"></span>
    <button class="icon-btn" id="fontDown" title="Texte plus petit">A−</button>
    <button class="icon-btn" id="fontUp" title="Texte plus grand">A+</button>
    <span class="sep"></span>
    <button class="icon-btn" id="playBtn" title="Défilement automatique">▶</button>
    <span class="speed" id="speedBox">🐢<input type="range" id="speed" min="4" max="120" step="1">🐇</span>
    <span class="sep"></span>
    <button class="icon-btn" id="notesBtn" title="Mode notes : cliquer une ligne pour y ajouter une remarque">📝</button>
    <button class="icon-btn" id="voiceBtn" title="Qui chante : colorier des lignes ou des parties">🎤</button>
    <button class="icon-btn" id="chordListBtn" title="Afficher / masquer les accords du morceau">🎹</button>
    <button class="icon-btn" id="saxBtn" title="Doigtés au saxophone">🎷</button>
    <button class="icon-btn" id="layoutBtn" title="Tout le morceau sur l'écran (colonnes, taille automatique)">▥</button>
    <button class="icon-btn" id="fsBtn" title="Plein écran">⛶</button>
  </div></div>`;

  let chordObjs = [], lastLines = [], suggest = {}, uniqChords = {};
  const tr = () => P.tr[id] || 0;
  // couleur de chanteur : attribut à glisser dans class="…"
  const vAttr = v => v ? ` v" title="${esc(v)}" style="--vc:${voiceColor(v)}` : '';
  function draw() {
    chordObjs = [];
    const t = tr(), mode = P.accMode;
    const key = Chord.parse(s.key);
    const sign = t > 0 ? '+' + t : t < 0 ? String(t) : '±0';
    $('#trLabel').textContent = key ? `${key.transpose(t, mode).display()} (${sign})` : sign;
    $('#accBtn').textContent = ['♯/♭', '♯', '♭'][mode];
    const infos = [];
    if (s.key || t) infos.push('Tonalité : ' + (key ? (t ? `${key.display()} → ${key.transpose(t, mode).display()} (${sign})` : key.display()) : s.key));
    if (s.tempo) infos.push('Tempo : ' + esc(s.tempo));
    const lines = ChordPro.render(s.body);
    lastLines = lines;

    // Accords dans l'ordre du morceau + positions des deux mains qui s'enchaînent
    const seq = [];
    lines.forEach(l => { if (l.type === 'lyric') l.units.forEach(u => { const ch = u.chord !== null && Chord.parse(u.chord); if (ch) seq.push(ch.transpose(t, mode)); }); });
    const vs = Voicing.sequence(seq);
    suggest = {}; uniqChords = {};
    seq.forEach((ch, i) => { const k = ch.display(); if (!suggest[k]) { suggest[k] = vs[i]; uniqChords[k] = ch; } });
    const voicesUsed = [...new Set(lines.map(l => l.voice).filter(Boolean))];

    let html = `<div class="song-head"><h2>${esc(s.title)}</h2>${s.artist ? `<div class="artist">${esc(s.artist)}</div>` : ''}
      <div class="meta">${infos.join(' &nbsp;·&nbsp; ')}</div>
      ${voicesUsed.length ? `<div class="legend">${voicesUsed.map(v => `<span class="vchip" style="--vc:${voiceColor(v)}">${esc(v)}</span>`).join('')}</div>` : ''}
      ${P.chordList !== false && seq.length ? `<div class="chordlist">${Object.keys(uniqChords).map(k =>
        `<button class="cl" data-cl="${esc(k)}" title="Accord ${esc(k)}">${keyboardSvg([], suggest[k].rh, chordNames(uniqChords[k]), true)}<b>${esc(k)}</b></button>`).join('')}</div>` : ''}
      ${P.saxOn && seq.length ? `<div class="saxpanel"><div class="sxhead"><select id="saxType" aria-label="Type de saxophone">${Object.entries(SAXES).map(([k, v]) =>
        `<option value="${k}" ${k === (P.sax || 'alto') ? 'selected' : ''}>${v.name}</option>`).join('')}</select>
        <span class="hint">Le saxo joue une note à la fois : doigtés des notes de chaque accord, à jouer en arpège ou en choisissant une note. Noms en notes écrites pour le saxo.</span></div>
        <div class="sxlist">${Object.keys(uniqChords).map(k => saxRowHtml(uniqChords[k])).join('')}</div></div>` : ''}
    </div>`;
    for (const l of lines) {
      if (l.type === 'blank') html += '<div class="blank"></div>';
      else if (l.type === 'comment') html += `<div class="ln${l.section ? ' sec-' + l.section : ''}${vAttr(l.voice)}" data-src="${l.src}"><span class="comment">${esc(l.text)}</span></div>`;
      else if (l.type === 'note') {
        if (l.small && html.endsWith('</div>')) // icône 📝 accrochée au bout de la ligne précédente
          html = html.slice(0, -6) + `<span class="note small" data-note="${l.src}" title="${esc(l.text)}">📝</span></div>`;
        else html += `<div class="note" data-note="${l.src}">📝 ${esc(l.text)}</div>`;
      }
      else if (l.type === 'tab') html += `<div class="tabline">${esc(l.text)}</div>`;
      else {
        const sec = l.section ? ' sec-' + l.section : '';
        if (!l.hasChords || P.hideChords) {
          if (l.plain) html += `<div class="line ln plain${sec}${vAttr(l.voice)}" data-src="${l.src}">${esc(l.plain)}</div>`;
        } else {
          html += `<div class="line ln${sec}${l.units.every(u => !u.text) ? ' chordsonly' : ''}${vAttr(l.voice)}" data-src="${l.src}">` + l.units.map(u => {
            let c = '<span class="c"></span>';
            if (u.chord !== null) {
              const ch = Chord.parse(u.chord);
              if (ch) { const shown = ch.transpose(t, mode); chordObjs.push(shown); c = `<span class="c" data-ci="${chordObjs.length - 1}">${esc(shown.display())}</span>`; }
              else c = `<span class="c bad">${esc(u.chord)}</span>`;
            }
            return `<span class="u${u.space ? ' sp' : ''}">${c}<span class="w">${esc(u.text)}</span></span>`;
          }).join('') + '</div>';
        }
      }
    }
    const body = $('#songBody');
    body.innerHTML = html;
    body.style.fontSize = (19 * P.fontScale) + 'px';
    fit();
  }

  // « Tout sur l'écran » : 2 colonnes (3 si besoin), plus grande taille de texte qui tient sans défiler
  function fit() {
    const b = $('#songBody');
    if (!b) return;
    const on = P.layout === 'fit';
    b.classList.toggle('fit', on);
    $('#layoutBtn').classList.toggle('active', on);
    if (!on) { b.style.height = ''; b.style.columnCount = ''; b.style.fontSize = (19 * P.fontScale) + 'px'; return; }
    window.scrollTo(0, 0);
    const h = window.innerHeight - $('.topbar').offsetHeight - $('.bottom').offsetHeight;
    b.style.height = Math.max(200, h) + 'px';
    for (const cols of [2, 3]) {
      b.style.columnCount = cols;
      let lo = 9, hi = 48;
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2;
        b.style.fontSize = mid + 'px';
        if (b.scrollWidth <= b.clientWidth + 2) lo = mid; else hi = mid;
      }
      b.style.fontSize = lo + 'px';
      if (lo >= 16 || cols === 3) break;
    }
  }
  draw();

  const setTr = n => { const m = ((n % 12) + 12) % 12; P.tr[id] = m > 6 ? m - 12 : m; save(); draw(); };
  $('#trDown').onclick = () => setTr(tr() - 1);
  $('#trUp').onclick = () => setTr(tr() + 1);
  $('#trLabel').onclick = () => setTr(0);
  $('#accBtn').onclick = () => { P.accMode = (P.accMode + 1) % 3; save(); draw(); };
  $('#fontDown').onclick = () => { P.fontScale = Math.max(0.6, +(P.fontScale - 0.1).toFixed(2)); save(); draw(); };
  $('#fontUp').onclick = () => { P.fontScale = Math.min(2.6, +(P.fontScale + 0.1).toFixed(2)); save(); draw(); };
  $('#favBtn').onclick = e => {
    P.favorites = P.favorites.includes(id) ? P.favorites.filter(x => x !== id) : [...P.favorites, id];
    save(); e.currentTarget.textContent = P.favorites.includes(id) ? '★' : '☆';
  };
  if (sl) { $('#prevSong').onclick = () => stepSet(-1); $('#nextSong').onclick = () => stepSet(1); }
  $('#mEdit').onclick = () => go('#/edit/' + encodeURIComponent(id));
  $('#mSet').onclick = () => addToSetlistSheet(id);
  $('#mChords').onclick = () => { P.hideChords = !P.hideChords; save(); route(); };
  $('#mPrint').onclick = () => window.print();
  $('#mShare').onclick = () => shareSheet(s);
  $('#claudeBtn').onclick = () => claudeSheet(s);
  if ($('#mUndo')) $('#mUndo').onclick = () => {
    DB.songs[id] = DB.undo.text; delete DB.undo; save(); rebuild(); toast('Correction annulée'); route();
  };
  $('#mDel').onclick = async () => {
    if (await confirmBox(`Supprimer « ${s.title} » ?`, 'Le morceau sera retiré de la bibliothèque et des setlists.', 'Supprimer')) {
      deleteSong(id); go('#/');
    }
  };

  // Toucher un accord : fiche ; toucher le texte (écran tactile ou plein écran) : masque/affiche les barres
  let notesMode = false, voiceMode = false;
  let selVoice = (P.singers || DEFAULT_SINGERS)[0];
  $('#layoutBtn').onclick = () => { P.layout = P.layout === 'fit' ? 'normal' : 'fit'; save(); fit(); };
  const syncBtns = () => {
    $('#chordListBtn').classList.toggle('active', P.chordList !== false);
    $('#saxBtn').classList.toggle('active', !!P.saxOn);
  };
  $('#chordListBtn').onclick = () => { P.chordList = P.chordList === false; save(); syncBtns(); draw(); };
  $('#saxBtn').onclick = () => { P.saxOn = !P.saxOn; save(); syncBtns(); draw(); };
  syncBtns();
  const drawVoiceBar = () => {
    const bar = $('#voiceBar');
    bar.hidden = !voiceMode;
    $('#voiceBtn').classList.toggle('active', voiceMode);
    if (!voiceMode) { fit(); return; }
    const singers = P.singers || DEFAULT_SINGERS;
    bar.innerHTML = `<span class="hint">Qui chante ?</span>
      ${singers.map(v => `<button class="chip vsel ${v === selVoice ? 'on' : ''}" data-vs="${esc(v)}" style="--vc:${voiceColor(v)}">${esc(v)}</button>`).join('')}
      <button class="chip ${selVoice === '' ? 'on' : ''}" data-vs="">Effacer</button>
      <button class="chip" id="vNames" title="Changer les noms">✎ Noms</button>
      <span class="hint">puis cliquez une ligne, ou un titre de partie pour toute la partie.</span>`;
    $$('[data-vs]', bar).forEach(b => b.onclick = () => { selVoice = b.dataset.vs; drawVoiceBar(); });
    $('#vNames', bar).onclick = async () => {
      const v = await ask('Noms des chanteurs, séparés par des virgules', singers.join(', '), 'OK');
      if (v) { P.singers = v.split(',').map(x => x.trim()).filter(Boolean).slice(0, 6); save(); selVoice = P.singers[0]; drawVoiceBar(); draw(); }
    };
    fit();
  };
  $('#voiceBtn').onclick = () => {
    voiceMode = !voiceMode;
    if (voiceMode && notesMode) $('#notesBtn').click();
    $('#songBody').classList.toggle('voice-mode', voiceMode);
    drawVoiceBar();
  };
  const editBody = fn => { s.body = fn(s.body); putSong(s); s = byId(id); draw(); };
  $('#notesBtn').onclick = e => {
    notesMode = !notesMode;
    if (notesMode && voiceMode) $('#voiceBtn').click();
    $('#songBody').classList.toggle('notes-mode', notesMode);
    e.currentTarget.classList.toggle('active', notesMode);
    toast(notesMode ? 'Mode notes : cliquez sur une ligne pour y ajouter une remarque' : 'Mode notes terminé');
  };
  // Lecteur intégré (Spotify, Apple Music, Deezer, YouTube) dans un bandeau en bas
  const saveLink = (sv, url) => {
    const others = Players.list(s).filter(l => l.sv !== sv).map(l => l.url);
    s.listen = [...others, url].join(' | ');
    putSong(s); s = byId(id);
    P.service = sv; P.playerOn = true; save();
    drawPlayer();
  };
  function drawPlayer() {
    const bar = $('#playerBar');
    $('#listenBtn').classList.toggle('active', !!P.playerOn);
    if (!P.playerOn) { bar.hidden = true; bar.innerHTML = ''; fit(); return; }
    bar.hidden = false;
    const links = Players.list(s);
    if (!links.length) {
      bar.innerHTML = `<span class="hint">🎧 Pas encore de lecteur pour ce morceau.</span>
        <button class="btn primary" id="pFind">🔎 Trouver le morceau</button><span class="spacer"></span>
        <button class="icon-btn" id="pClose" title="Masquer le lecteur">✕</button>`;
    } else {
      const cur = links.find(l => l.sv === P.service) || links[0];
      bar.innerHTML = `<div class="ptabs">${links.map(l =>
        `<button class="chip ${l === cur ? 'on' : ''}" data-psv="${esc(l.sv)}" ${l.sv === 'Deezer' ? 'title="Deezer : extraits de 30 s seulement dans un lecteur intégré"' : ''}>${esc(l.sv)}</button>`).join('')}
        <button class="chip" id="pFind" title="Ajouter ou changer de version">＋</button>
        <a class="chip" href="${esc(cur.url)}" target="_blank" rel="noopener" title="Ouvrir dans ${esc(cur.sv)}">↗</a></div>
        <iframe src="${esc(cur.embed)}" style="height:${cur.h}px${cur.w ? ';max-width:' + cur.w + 'px' : ''}"
          allow="autoplay; encrypted-media; clipboard-write; fullscreen; picture-in-picture"></iframe>
        <button class="icon-btn" id="pClose" title="Masquer le lecteur">✕</button>`;
      $$('[data-psv]', bar).forEach(b => b.onclick = () => { P.service = b.dataset.psv; save(); drawPlayer(); });
    }
    $('#pFind', bar).onclick = () => findTrackSheet(s, saveLink);
    $('#pClose', bar).onclick = () => { P.playerOn = false; save(); drawPlayer(); };
    fit();
  }
  $('#listenBtn').onclick = () => {
    P.playerOn = !P.playerOn; save(); drawPlayer();
    if (P.playerOn && !Players.list(s).length) findTrackSheet(s, saveLink);
  };
  drawPlayer();
  $('#recBtn').onclick = () => recordingsSheet(s);
  $('#songBody').addEventListener('change', e => { if (e.target.id === 'saxType') { P.sax = e.target.value; save(); draw(); } });
  $('#songBody').addEventListener('click', async e => {
    const n = e.target.closest('[data-note]');
    if (n) { noteSheet(+n.dataset.note, s.body, editBody); return; }
    const cl = e.target.closest('[data-cl]');
    if (cl) { chordSheet(uniqChords[cl.dataset.cl], suggest[cl.dataset.cl]); return; }
    const c = e.target.closest('[data-ci]');
    if (c && !notesMode && !voiceMode) { const ch = chordObjs[+c.dataset.ci]; chordSheet(ch, suggest[ch.display()]); return; }
    const lnV = e.target.closest('.ln');
    if (voiceMode && lnV) {
      const src = +lnV.dataset.src;
      let targets = [src];
      if (lnV.querySelector('.comment')) { // titre de partie : toute la partie jusqu'au prochain titre ou ligne vide
        targets = [];
        const i0 = lastLines.findIndex(l => l.src === src);
        for (let i = i0; i < lastLines.length; i++) {
          const l = lastLines[i];
          if (i > i0 && (l.type === 'blank' || l.type === 'comment')) break;
          if (l.src !== undefined) targets.push(l.src);
        }
      }
      editBody(b => Voices.apply(b, targets, selVoice));
      return;
    }
    const ln = e.target.closest('.ln');
    if (notesMode && ln) {
      const txt = await ask('Note pour cette ligne', '', 'Ajouter');
      if (txt) editBody(b => BodyNotes.add(b, +ln.dataset.src, txt));
      return;
    }
    if (document.fullscreenElement || e.pointerType === 'touch' || matchMedia('(pointer: coarse)').matches) {
      document.body.classList.toggle('hidden-bars');
      fit();
    }
  });

  // Défilement automatique
  let playing = false, raf = 0, last = 0, accu = 0;
  const speed = $('#speed');
  speed.value = P.speed[id] || 25;
  speed.oninput = () => { P.speed[id] = +speed.value; save(); };
  const atBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  function step(ts) {
    if (!playing) return;
    if (last) {
      accu += (+speed.value) * (ts - last) / 1000;
      const px = Math.floor(accu);
      if (px >= 1) { window.scrollBy(0, px); accu -= px; }
    }
    last = ts;
    if (atBottom()) { setPlaying(false); return; }
    raf = requestAnimationFrame(step);
  }
  function setPlaying(on) {
    playing = on; last = 0; accu = 0;
    $('#playBtn').textContent = on ? '⏸' : '▶';
    $('#speedBox').classList.toggle('on', on);
    cancelAnimationFrame(raf);
    if (on) raf = requestAnimationFrame(step);
  }
  $('#playBtn').onclick = () => setPlaying(!playing);

  // Plein écran
  $('#fsBtn').onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  };
  const onFs = () => { if (!document.fullscreenElement) document.body.classList.remove('hidden-bars'); };
  document.addEventListener('fullscreenchange', onFs);

  // Pédale tourne-pages / clavier
  const onKey = e => {
    if (e.target.closest('input, textarea') || overlay.classList.contains('open')) return;
    const fwd = FORWARD.includes(e.key), back = BACKWARD.includes(e.key);
    if (!fwd && !back) return;
    e.preventDefault();
    if (e.repeat) return;
    if (P.layout === 'fit') { stepSet(fwd ? 1 : -1); return; }
    if (fwd) { if (atBottom()) stepSet(1); else window.scrollBy({ top: window.innerHeight * 0.8, behavior: 'smooth' }); }
    else { if (window.scrollY <= 2) stepSet(-1); else window.scrollBy({ top: -window.innerHeight * 0.8, behavior: 'smooth' }); }
  };
  document.addEventListener('keydown', onKey);
  const onResize = () => fit();
  window.addEventListener('resize', onResize);

  // Écran toujours allumé
  let lock = null;
  const wake = async () => { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch (e) { /* refusé */ } };
  const onVis = () => { if (document.visibilityState === 'visible') wake(); };
  wake();
  document.addEventListener('visibilitychange', onVis);

  leaveView = () => {
    Recorder.stop();
    setPlaying(false);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('fullscreenchange', onFs);
    document.body.classList.remove('hidden-bars');
    if (lock) lock.release().catch(() => {});
  };
}

function addToSetlistSheet(songId) {
  openSheet(`<h2>Ajouter à une setlist</h2><div class="pick-list">
    ${DB.setlists.map(sl => `<div data-set="${esc(sl.id)}">🎶 ${esc(sl.name)} (${sl.songs.length})</div>`).join('')}
    <div data-set="" style="color:var(--accent)">＋ Nouvelle setlist…</div></div>`,
  el => {
    el.onclick = async e => {
      const d = e.target.closest('[data-set]');
      if (!d) return;
      let sl = DB.setlists.find(x => x.id === d.dataset.set);
      if (!sl) {
        const name = await ask('Nouvelle setlist', '', 'Créer');
        if (name === null) return;
        sl = { id: 'set-' + Date.now().toString(36), name: name || 'Nouvelle setlist', songs: [] };
        DB.setlists.push(sl);
      }
      sl.songs.push(songId); save(); closeSheet(); toast(`Ajouté à « ${sl.name} »`);
    };
  });
}

// ======================= Chanteurs =======================
const DEFAULT_SINGERS = ['Moi', 'Partenaire', 'Ensemble'];
const VOICE_COLORS = ['#2e5c9a', '#b0386a', '#3d7a4a', '#b8661f', '#6a4c9c', '#1f7a80'];
function voiceColor(v) {
  const i = (P.singers || DEFAULT_SINGERS).indexOf(v);
  return VOICE_COLORS[(i >= 0 ? i : hash(v) + 3) % VOICE_COLORS.length];
}

/** Nom de chaque hauteur (0..11) de l'accord ; les doubles altérations sont simplifiées pour le clavier. */
function chordNames(chord) {
  const fr = P.frenchNotes, names = {};
  ChordDictionary.tones(chord).forEach(t => {
    const pc = Notes.mod12(chord.rootPc + t.semi);
    names[pc] = Math.abs(t.acc) === 2 ? Notes.name(...Notes.spell(pc, P.accMode), fr) : t.name(fr);
  });
  if (chord.hasBass) names[chord.bassPc] = Notes.name(chord.bassLetter, chord.bassAcc, fr);
  return names;
}


// ======================= Saxophone =======================
// Le saxo joue une note à la fois : on montre le doigté de chaque note de l'accord (arpège).
const SAXES = {
  alto: { name: 'Saxo alto (Mi♭)', t: 9 }, tenor: { name: 'Saxo ténor (Si♭)', t: 2 },
  soprano: { name: 'Saxo soprano (Si♭)', t: 2 }, baryton: { name: 'Saxo baryton (Mi♭)', t: 9 },
};
const SAX_LOW = {
  58: 'L1 L2 L3 R1 R2 R3 Bb', 59: 'L1 L2 L3 R1 R2 R3 B', 60: 'L1 L2 L3 R1 R2 R3 C', 61: 'L1 L2 L3 R1 R2 R3 Cs',
  62: 'L1 L2 L3 R1 R2 R3', 63: 'L1 L2 L3 R1 R2 R3 Eb', 64: 'L1 L2 L3 R1 R2', 65: 'L1 L2 L3 R1', 66: 'L1 L2 L3 R2',
  67: 'L1 L2 L3', 68: 'L1 L2 L3 Gs', 69: 'L1 L2', 70: 'L1 Bis', 71: 'L1', 72: 'L2', 73: '',
  86: 'oct Dp', 87: 'oct Dp Ebp', 88: 'oct Dp Ebp Es', 89: 'oct Dp Ebp Fp Es',
};
function saxKeys(m) {
  if (SAX_LOW[m] !== undefined) return new Set(SAX_LOW[m].split(' ').filter(Boolean));
  if (m >= 74 && m <= 85) return new Set(('oct ' + SAX_LOW[m - 12]).trim().split(' '));
  return null;
}
function saxSvg(m) {
  const k = saxKeys(m) || new Set();
  const f = id => k.has(id) ? 'var(--chord)' : 'none';
  const st = 'stroke="var(--muted)" stroke-width="1.6"';
  const circ = (id, cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${f(id)}" ${st}/>`;
  const pill = (id, x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="${f(id)}" ${st}/>`;
  return `<svg class="sax" viewBox="0 0 70 200" role="img">
    ${pill('oct', 6, 12, 16, 8)}
    ${pill('Dp', 6, 32, 8, 14)}${pill('Ebp', 6, 49, 8, 14)}${pill('Fp', 6, 66, 8, 14)}
    ${circ('L1', 38, 34, 9)}${circ('Bis', 38, 49, 3.5)}${circ('L2', 38, 63, 9)}${circ('L3', 38, 88, 9)}
    ${pill('Gs', 52, 96, 12, 7)}${pill('Cs', 52, 106, 12, 7)}${pill('B', 52, 116, 12, 7)}${pill('Bb', 52, 126, 12, 7)}
    <line x1="26" y1="106" x2="48" y2="106" stroke="var(--line)" stroke-width="2"/>
    ${pill('Es', 56, 40, 8, 16)}
    ${circ('R1', 38, 124, 9)}${circ('R2', 38, 149, 9)}${circ('R3', 38, 174, 9)}
    ${pill('Eb', 52, 182, 12, 7)}${pill('C', 52, 191, 12, 7)}
  </svg>`;
}
// Transposition par intervalle (sixte majeure ou seconde majeure) : Mi → Do♯ et non Ré♭
function saxTranspose(chord, t) {
  const steps = t === 9 ? 5 : 1;
  const one = (letter, pc) => {
    const l = (letter + steps) % 7;
    let a = Notes.mod12(pc + t - Notes.NATURAL[l]); if (a > 6) a -= 12;
    return Math.abs(a) <= 1 ? [l, a] : Notes.spell(pc + t, P.accMode);
  };
  const [l, a] = one(chord.letter, chord.rootPc);
  const [bl, ba] = chord.hasBass ? one(chord.bassLetter, chord.bassPc) : [-1, 0];
  return new Chord(l, a, chord.quality, bl, ba);
}
/** Notes écrites (midi) pour le saxo et leurs noms, à partir de l'accord joué au piano. */
function saxChord(chord) {
  const sx = SAXES[P.sax] || SAXES.alto;
  const w = saxTranspose(chord, sx.t);
  let tones = ChordDictionary.tones(w);
  if (tones.length > 4) tones = tones.filter(t => !/^5$/.test(t.degree)).slice(0, 4);
  let root = 62 + Notes.mod12(w.rootPc - 62);
  const names = chordNames(w);
  const notes = tones.map(t => { let m = root + t.semi; while (m > 89) m -= 12; return { m, name: names[Notes.mod12(m)] || t.name(P.frenchNotes) }; });
  return { written: w, notes, sx };
}
function saxRowHtml(chord) {
  const r = saxChord(chord);
  return `<div class="saxchord"><div class="sxname"><b>${esc(chord.display())}</b> <span class="hint">→ écrit</span> <b class="w">${esc(r.written.display())}</b></div>
    <div class="sxnotes">${r.notes.map(n => `<figure>${saxSvg(n.m)}<figcaption>${esc(n.name)}</figcaption></figure>`).join('')}</div></div>`;
}


// ======================= Partager un morceau =======================
async function packSong(text) {
  const data = new TextEncoder().encode(text);
  if (!('CompressionStream' in window)) return 'd=' + encodeURIComponent(JSON.stringify({ text }));
  const buf = await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
  let bin = ''; new Uint8Array(buf).forEach(b => { bin += String.fromCharCode(b); });
  return 'z=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function unpackSong(z) {
  const b64 = z.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  const out = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  return new TextDecoder().decode(out);
}
const fileNameOf = s => ((s.artist ? s.artist + ' - ' : '') + s.title).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() + '.cho';
function shareSheet(s) {
  const text = DB.songs[s.id];
  openSheet(`<h2>Partager le morceau</h2>
    <p class="hint">« ${esc(s.title)} » avec ses accords, ses remarques, ses repères de chanteurs et ses liens d'écoute
      (les enregistrements restent sur cet appareil).</p>
    <div class="share-opts">
      <div class="box"><h3>Lien d'import</h3>
        <p class="hint">La personne clique sur le lien : le morceau s'ouvre dans son Pupitre, prêt à enregistrer.</p>
        <button class="btn primary" id="shLink">Copier le lien</button></div>
      <div class="box"><h3>Fichier .cho</h3>
        <p class="hint">À envoyer par mail ou messagerie. Il s'importe sur PC (Ajouter › Fichiers) comme sur l'appli Android.</p>
        <button class="btn" id="shFile">Envoyer le fichier…</button> <button class="btn" id="shDl">Télécharger</button></div>
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="shClose2" style="flex:none">Fermer</button></div>`, el => {
    $('#shClose2', el).onclick = closeSheet;
    $('#shLink', el).onclick = async () => {
      const url = location.origin + location.pathname + '#/import?' + await packSong(text);
      try { await navigator.clipboard.writeText(url); toast('Lien copié : collez-le dans un mail ou un message'); }
      catch (e) { prompt('Copiez ce lien :', url); }
    };
    const file = () => new File([text], fileNameOf(s), { type: 'text/plain' });
    const download = () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file()); a.download = fileNameOf(s);
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    $('#shDl', el).onclick = download;
    $('#shFile', el).onclick = async () => {
      const f = file();
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        try { await navigator.share({ files: [f], title: s.title }); } catch (e) { /* annulé */ }
      } else { download(); toast('Fichier téléchargé : joignez-le à votre message'); }
    };
  });
}

// ======================= Notes =======================
function noteSheet(src, body, editBody) {
  const line = body.split('\n')[src] || '';
  const m = /^\{\s*x_note(_small)?\s*:\s*(.*?)\s*\}$/i.exec(line.trim());
  if (!m) return;
  let small = !!m[1];
  openSheet(`<h2>📝 Note</h2>
    <div class="form" style="padding:10px 0 0"><textarea id="nTxt" style="min-height:90px;font-family:var(--font)">${esc(m[2])}</textarea>
    <div class="row" style="flex-wrap:wrap">
      <button class="btn" id="nUp" style="flex:none">↑ Ligne au-dessus</button>
      <button class="btn" id="nDown" style="flex:none">↓ Ligne en dessous</button>
      <button class="btn" id="nSmall" style="flex:none">${small ? '🔍 Afficher en entier' : '🔽 Réduire en icône'}</button>
      <button class="btn danger" id="nDel" style="flex:none">🗑 Supprimer</button>
    </div>
    <div class="hint">Une note réduite n'est plus qu'une petite icône 📝 en bout de ligne : cliquez dessus pour la relire.</div>
    <div class="row" style="justify-content:flex-end"><button class="btn primary" id="nOk" style="flex:none">Enregistrer</button></div></div>`,
  el => {
    const txt = () => $('#nTxt', el).value.trim();
    $('#nOk', el).onclick = () => { closeSheet(); editBody(b => txt() ? BodyNotes.update(b, src, txt(), small) : BodyNotes.remove(b, src)); };
    $('#nDel', el).onclick = () => { closeSheet(); editBody(b => BodyNotes.remove(b, src)); };
    $('#nSmall', el).onclick = () => { closeSheet(); editBody(b => BodyNotes.update(b, src, txt(), !small)); };
    const mv = dir => { closeSheet(); editBody(b => BodyNotes.move(BodyNotes.update(b, src, txt(), small), src, dir)[0]); };
    $('#nUp', el).onclick = () => mv(-1);
    $('#nDown', el).onclick = () => mv(1);
  });
}

// ======================= Écouter =======================
const Players = {
  /** Reconnaît un lien Spotify / Apple Music / Deezer / YouTube et donne l'adresse de son lecteur intégré. */
  detect(url) {
    let m;
    if ((m = /open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist)\/([A-Za-z0-9]+)/.exec(url)) || (m = /spotify:(track|album|playlist):([A-Za-z0-9]+)/.exec(url)))
      return { sv: 'Spotify', url, embed: `https://open.spotify.com/embed/${m[1]}/${m[2]}?utm_source=generator`, h: m[1] === 'track' ? 80 : 352 };
    if ((m = /music\.apple\.com\/([a-z]{2})\/(album|song|playlist)\/([^?#\s]+)(\?[^#\s]*)?/.exec(url))) {
      const i = /[?&]i=(\d+)/.exec(m[4] || '');
      return { sv: 'Apple Music', url, embed: `https://embed.music.apple.com/${m[1]}/${m[2]}/${m[3]}${i ? '?i=' + i[1] : ''}`, h: i || m[2] === 'song' ? 175 : 450 };
    }
    if ((m = /deezer\.com\/(?:[a-z]{2}\/)?(track|album|playlist)\/(\d+)/.exec(url)))
      return { sv: 'Deezer', url, embed: `https://widget.deezer.com/widget/auto/${m[1]}/${m[2]}`, h: m[1] === 'track' ? 150 : 300 };
    if ((m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/.exec(url)))
      return { sv: 'YouTube', url, embed: `https://www.youtube.com/embed/${m[1]}`, h: 158, w: 280 };
    return null;
  },
  list: song => (song.listen || '').split('|').map(x => x.trim()).filter(Boolean).map(Players.detect).filter(Boolean),
};

/** Appel JSONP (les API de recherche d'Apple et de Deezer l'acceptent, sans clé). */
function jsonp(url) {
  return new Promise((res, rej) => {
    const cb = 'pupitreCb' + Math.random().toString(36).slice(2);
    const sc = document.createElement('script');
    const done = () => { delete window[cb]; sc.remove(); };
    const timer = setTimeout(() => { done(); rej(new Error('pas de réponse')); }, 10000);
    window[cb] = d => { clearTimeout(timer); done(); res(d); };
    sc.onerror = () => { clearTimeout(timer); done(); rej(new Error('réseau')); };
    sc.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
    document.head.appendChild(sc);
  });
}
const Finders = {
  'Apple Music': async q => (await jsonp('https://itunes.apple.com/search?entity=song&country=fr&limit=12&term=' + encodeURIComponent(q)))
    .results.map(r => ({ title: r.trackName, artist: r.artistName, album: r.collectionName, img: r.artworkUrl60, url: (r.trackViewUrl || '').replace(/[?&]uo=\d+/, '') })),
  'Deezer': async q => (await jsonp('https://api.deezer.com/search?output=jsonp&limit=12&q=' + encodeURIComponent(q)))
    .data.map(r => ({ title: r.title, artist: r.artist.name, album: r.album.title, img: r.album.cover_small, url: r.link })),
};

function findTrackSheet(song, saveLink) {
  const q = [song.title, song.artist].filter(Boolean).join(' ');
  const order = ['Spotify', 'Apple Music', 'Deezer', 'YouTube'];
  let tab = order.includes(P.service) ? P.service : 'Spotify';
  openSheet(`<h2>🎧 Trouver « ${esc(song.title)} »</h2>
    <div class="chips" id="fTabs">${order.map(o => `<button class="chip" data-ft="${o}">${o}</button>`).join('')}</div>
    <div id="fBody" style="margin-top:12px"></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="fClose" style="flex:none">Fermer</button></div>`,
  el => {
    $('#fClose', el).onclick = closeSheet;
    const body = $('#fBody', el);
    const pasteForm = (sv, searchUrl, steps) => {
      body.innerHTML = `<ol class="hint" style="line-height:1.7;margin:0 0 10px">
          <li><a href="${esc(searchUrl)}" target="_blank" rel="noopener">Ouvrir la recherche ${esc(sv)}</a> (nouvel onglet)</li>
          <li>${steps}</li><li>Revenir ici et coller le lien :</li></ol>
        <div class="row"><input class="search" id="fLink" placeholder="Collez le lien ${esc(sv)} ici" style="flex:3">
          <button class="btn primary" id="fSave" style="flex:none">Enregistrer</button></div>
        ${sv === 'Spotify' ? '<p class="hint">Morceau complet si vous êtes connecté à spotify.com dans ce navigateur (compte Premium), sinon extrait de 30 s.</p>' : ''}`;
      const inp = $('#fLink', body);
      inp.focus();
      $('#fSave', body).onclick = () => {
        const d = Players.detect(inp.value.trim());
        if (!d || d.sv !== sv) { toast(`Ce n'est pas un lien ${sv} reconnu`); return; }
        closeSheet(); saveLink(sv, inp.value.trim());
      };
    };
    const autoForm = sv => {
      body.innerHTML = `<div class="row"><input class="search" id="fQ" value="${esc(q)}" style="flex:3">
        <button class="btn primary" id="fGo" style="flex:none">Rechercher</button></div>
        ${sv === 'Deezer' ? '<p class="hint">Deezer n\'autorise que des extraits de 30 s dans un lecteur intégré.</p>'
          : '<p class="hint">Morceau complet après « Se connecter » dans le lecteur (abonnement Apple Music), sinon extrait.</p>'}
        <div class="pick-list" id="fRes"></div>
        <div class="row" style="margin-top:10px"><input class="search" id="fLink2" placeholder="… ou collez un lien ${esc(sv)}" style="flex:3">
          <button class="btn" id="fSave2" style="flex:none">OK</button></div>`;
      $('#fSave2', body).onclick = () => {
        const v = $('#fLink2', body).value.trim(), d = Players.detect(v);
        if (!d || d.sv !== sv) { toast(`Ce n'est pas un lien ${sv} reconnu`); return; }
        closeSheet(); saveLink(sv, v);
      };
      const go = async () => {
        const res = $('#fRes', body);
        res.innerHTML = '<p class="hint">Recherche…</p>';
        try {
          const items = await Finders[sv]($('#fQ', body).value.trim());
          res.innerHTML = items.length ? items.map((r, i) => `<div data-res="${i}" style="display:flex;gap:10px;align-items:center">
              ${r.img ? `<img src="${esc(r.img)}" width="44" height="44" style="border-radius:6px" alt="">` : ''}
              <span><b>${esc(r.title)}</b><br><span class="hint">${esc(r.artist)} · ${esc(r.album)}</span></span></div>`).join('')
            : '<p class="hint">Aucun résultat : essayez avec moins de mots.</p>';
          res.onclick = e => { const d = e.target.closest('[data-res]'); if (d) { closeSheet(); saveLink(sv, items[+d.dataset.res].url); } };
        } catch (err) { res.innerHTML = `<p class="hint">Recherche impossible (${esc(err.message)}). Vérifiez la connexion.</p>`; }
      };
      $('#fGo', body).onclick = go;
      $('#fQ', body).onkeydown = e => { if (e.key === 'Enter') go(); };
      go();
    };
    const show = t => {
      tab = t;
      $$('[data-ft]', el).forEach(b => b.classList.toggle('on', b.dataset.ft === t));
      if (t === 'Spotify') pasteForm('Spotify', 'https://open.spotify.com/search/' + encodeURIComponent(q),
        'Sur le bon titre : <b>⋯ › Partager › Copier le lien du titre</b>');
      else if (t === 'YouTube') pasteForm('YouTube', 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q),
        'Ouvrir la bonne vidéo et copier son adresse (barre d\'adresse ou <b>Partager › Copier</b>)');
      else autoForm(t);
    };
    $('#fTabs', el).onclick = e => { const b = e.target.closest('[data-ft]'); if (b) show(b.dataset.ft); };
    show(tab);
  });
}

// ======================= Enregistrements (gardés sur ce PC, dans le navigateur) =======================
const AudioDB = {
  _db: null,
  open() {
    if (!this._db) this._db = new Promise((res, rej) => {
      const r = indexedDB.open('pupitre-audio', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('rec', { keyPath: 'id' }).createIndex('song', 'songId');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return this._db;
  },
  async req(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const r = fn(db.transaction('rec', mode).objectStore('rec'));
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  },
  list: songId => AudioDB.req('readonly', st => st.index('song').getAll(songId)),
  put: rec => AudioDB.req('readwrite', st => st.put(rec)),
  del: id => AudioDB.req('readwrite', st => st.delete(id)),
  get: id => AudioDB.req('readonly', st => st.get(id)),
};
const fmtDur = sec => { sec = Math.round(sec || 0); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
const takeName = () => 'Prise du ' + new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const Recorder = {
  rec: null, stream: null, chunks: [], t0: 0, timer: 0, songId: null, onSaved: null,
  get active() { return !!this.rec; },
  async start(songId, onSaved) {
    if (this.rec) return;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) { toast('Micro inaccessible : autorisez le micro pour ce site'); return; }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
    this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.chunks = []; this.songId = songId; this.onSaved = onSaved; this.t0 = Date.now();
    this.rec.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.onstop = async () => {
      const blob = new Blob(this.chunks, { type: this.rec.mimeType || 'audio/webm' });
      const rec = { id: 'r' + Date.now().toString(36), songId: this.songId, name: takeName(), date: Date.now(), duration: (Date.now() - this.t0) / 1000, mime: blob.type, blob };
      this.stream.getTracks().forEach(t => t.stop());
      this.rec = null; this.stream = null;
      clearInterval(this.timer); $('#recBar')?.remove();
      await AudioDB.put(rec);
      toast('Enregistrement gardé : ' + rec.name);
      if (this.onSaved) this.onSaved();
    };
    this.rec.start(1000);
    const bar = document.createElement('div');
    bar.id = 'recBar';
    bar.innerHTML = '<span class="dot"></span><span id="recTime">0:00</span><button class="btn" id="recStop">■ Arrêter</button>';
    document.body.appendChild(bar);
    $('#recStop').onclick = () => this.stop();
    this.timer = setInterval(() => { const t = $('#recTime'); if (t) t.textContent = fmtDur((Date.now() - this.t0) / 1000); }, 500);
  },
  stop() { if (this.rec && this.rec.state !== 'inactive') this.rec.stop(); },
};

async function recordingsSheet(song) {
  const urls = [];
  const render = async el => {
    urls.forEach(u => URL.revokeObjectURL(u)); urls.length = 0;
    const recs = (await AudioDB.list(song.id)).sort((a, b) => b.date - a.date);
    $('#recList', el).innerHTML = recs.length ? recs.map(r => {
      const u = URL.createObjectURL(r.blob); urls.push(u);
      return `<div class="rec" data-rec="${r.id}">
        <div class="rec-head"><b>${esc(r.name)}</b><span class="hint">${new Date(r.date).toLocaleDateString('fr-FR')}${r.duration ? ' · ' + fmtDur(r.duration) : ''}</span>
          <span class="spacer"></span>
          <button class="icon-btn" data-ren="${r.id}" title="Renommer">✎</button>
          <a class="icon-btn" href="${u}" download="${esc(r.name)}.${/mp4/.test(r.mime) ? 'm4a' : /mpeg/.test(r.mime) ? 'mp3' : 'webm'}" title="Télécharger">⬇</a>
          <button class="icon-btn" data-del="${r.id}" title="Supprimer">🗑</button></div>
        <audio controls preload="metadata" src="${u}"></audio></div>`;
    }).join('') : '<p class="hint">Aucun enregistrement pour ce morceau.</p>';
  };
  openSheet(`<h2>🎙 Enregistrements — ${esc(song.title)}</h2>
    <div class="row" style="margin:10px 0">
      <button class="btn primary" id="recGo" style="flex:none">● Enregistrer</button>
      <button class="btn" id="recFile" style="flex:none">📂 Ajouter un fichier audio</button>
      <input type="file" id="recIn" accept="audio/*" multiple hidden>
    </div>
    <p class="hint">Pendant l'enregistrement, la partition reste visible : une petite barre rouge permet d'arrêter.
      Les enregistrements restent sur ce PC.</p>
    <div id="recList"></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="recClose" style="flex:none">Fermer</button></div>`,
  el => {
    render(el);
    const close = () => { urls.forEach(u => URL.revokeObjectURL(u)); closeSheet(); };
    $('#recClose', el).onclick = close;
    $('#recGo', el).onclick = () => { close(); Recorder.start(song.id); };
    $('#recFile', el).onclick = () => $('#recIn', el).click();
    $('#recIn', el).onchange = async e => {
      for (const f of e.target.files) {
        await AudioDB.put({ id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), songId: song.id,
          name: f.name.replace(/\.[^.]+$/, ''), date: Date.now(), duration: 0, mime: f.type, blob: f });
      }
      render(el);
    };
    $('#recList', el).onclick = async e => {
      const d = e.target.closest('[data-del]'), r = e.target.closest('[data-ren]');
      if (d) { await AudioDB.del(d.dataset.del); render(el); }
      if (r) {
        const rec = await AudioDB.get(r.dataset.ren);
        const name = prompt('Nom de l\'enregistrement', rec.name);
        if (name) { rec.name = name; await AudioDB.put(rec); render(el); }
      }
    };
  });
}

// ======================= Fiche d'accord =======================
function keyboardSvg(lh, rh, names, mini = false) {
  const all = lh.concat(rh);
  // Miniatures : toujours deux octaves (14 touches blanches) → même taille de touche partout
  let start = Math.floor(Math.min(...all) / 12) * 12, end = (Math.floor(Math.max(...all) / 12) + 1) * 12;
  if (mini) { if (Math.max(...all) >= start + 24) start += 12; end = start + 24; if (Math.min(...all) < start) { start -= 12; end -= 12; } }
  const isBlack = m => [1, 3, 6, 8, 10].includes(Notes.mod12(m));
  const whites = [];
  for (let m = start; m < end; m++) if (!isBlack(m)) whites.push(m);
  const W = 40, H = mini ? 120 : 160, BW = 25, BH = mini ? 74 : 98;
  const on = m => rh.includes(m) || lh.includes(m);
  const fill = (m, def) => rh.includes(m) ? 'var(--chord)' : lh.includes(m) ? 'var(--lh)' : def;
  let svg = `<svg class="kbd${mini ? ' mini' : ''}" viewBox="0 0 ${whites.length * W} ${H}" preserveAspectRatio="xMidYMid meet">`;
  whites.forEach((m, i) => {
    svg += `<rect x="${i * W}" y="0" width="${W}" height="${H}" rx="3" fill="${fill(m, 'var(--key)')}" stroke="var(--keyline)" stroke-width="${mini ? 4 : 1.5}"/>`;
    if (!mini && on(m)) svg += `<text x="${i * W + W / 2}" y="${H - 12}" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">${esc(names[Notes.mod12(m)] || '')}</text>`;
  });
  for (let m = start; m < end; m++) {
    if (!isBlack(m)) continue;
    const i = whites.indexOf(m - 1);
    if (i < 0) continue;
    const x = (i + 1) * W - BW / 2;
    svg += `<rect x="${x}" y="0" width="${BW}" height="${BH}" rx="3" fill="${fill(m, 'var(--keyblack)')}"/>`;
    if (!mini && on(m)) svg += `<text x="${x + BW / 2}" y="${BH - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">${esc(names[Notes.mod12(m)] || '')}</text>`;
  }
  return svg + '</svg>';
}

function chordSheet(chord, sugg) {
  const fr = P.frenchNotes;
  const info = ChordDictionary.info(chord.quality);
  const tones = ChordDictionary.tones(chord);
  const names = chordNames(chord);
  const nm = pc => names[Notes.mod12(pc)] || Notes.name(...Notes.spell(pc, P.accMode), fr);
  let ideas = '';
  if (sugg) {
    const b = nm(sugg.lh), fifth = nm(sugg.lh + 7);
    const th = tones.find(t => /^b?3$/.test(t.degree)) || tones[1] || tones[0];
    const third = nm(chord.rootPc + th.semi);
    const rhs = sugg.rh.map(nm), rhTxt = rhs.join('-');
    ideas = `<h3>🎹 Dans ce morceau</h3><div id="sugKbd"></div>
      <p class="hint">Position choisie pour passer d'un accord à l'autre sans grands sauts : main gauche ${esc(b)},
        main droite ${esc(rhs.join(' – '))}.</p>
      <h3>Idées de jeu</h3><ul class="ideas">
        <li><b>Plaqué (ballade)</b> : MG ${esc(b)} tenu · MD ${esc(rhTxt)} sur les temps 1 et 3.</li>
        <li><b>Basse alternée (pop, chanson)</b> : MG ${esc(b)} – ${esc(fifth)} – ${esc(b)} – ${esc(fifth)} · MD ${esc(rhTxt)} sur 2 et 4.</li>
        <li><b>Arpège main gauche</b> : MG ${esc(b)} – ${esc(fifth)} – ${esc(b)} (octave) – ${esc(third)} · MD mélodie ou accord tenu.</li>
        <li><b>Arpège main droite</b> : MG ${esc(b)} en ronde · MD ${esc(rhs.join(' – '))} en montant puis en redescendant.</li>
      </ul>`;
  }
  const rhPcs = [...new Set(tones.map(t => t.semi % 12))].sort((a, b) => a - b);
  const lhPc = chord.hasBass ? chord.bassPc : chord.rootPc;
  let inversion = 0;
  const bassBox = chord.hasBass && !tones.some(t => Notes.mod12(chord.rootPc + t.semi) === chord.bassPc)
    ? `<div><b>${esc(names[chord.bassPc])}</b><small>basse</small></div>` : '';
  const draw = el => {
    let rh = rhPcs.map(p => 12 + chord.rootPc + p);
    for (let k = 0; k < inversion; k++) rh = rh.slice(1).concat(rh[0] + 12);
    $('#kbdBox', el).innerHTML = keyboardSvg([lhPc], rh, names);
    $('#invBtn', el).textContent = inversion === 0 ? 'Position fondamentale' : `${inversion}ᵉ renversement`;
    $('#hands', el).textContent = `Main gauche : ${names[lhPc]}   ·   Main droite : ${rh.map(m => names[Notes.mod12(m)]).join(' – ')}`;
  };
  const bassTxt = ChordDictionary.bassExplanation(chord);
  openSheet(`
    <div style="display:flex;align-items:baseline;flex-wrap:wrap"><span class="big">${esc(chord.display())}</span>
      <span style="font-size:1.15rem">${esc(ChordDictionary.frenchName(chord))}</span></div>
    <div class="tones">${bassBox}${tones.map(t => `<div><b>${esc(t.name(fr))}</b><small>${esc(ChordDictionary.prettyDegree(t.degree))}</small></div>`).join('')}</div>
    <div id="kbdBox"></div>
    <div class="row" style="align-items:center"><button class="btn" id="invBtn" style="flex:none"></button>
      <span class="hint" id="hands"></span></div>
    <p>${esc(info.explanation)}</p>${bassTxt ? `<p>${esc(bassTxt)}</p>` : ''}
    ${ideas}
    ${P.saxOn ? `<h3>🎷 ${esc((SAXES[P.sax] || SAXES.alto).name)}</h3><div class="saxpanel in-sheet">${saxRowHtml(chord)}</div>
      <p class="hint">Une note à la fois : jouez ces notes en arpège, ou choisissez-en une qui complète le piano (la tierce ou la septième sonnent bien).</p>` : ''}
    <div class="row" style="justify-content:flex-end"><button class="btn primary" id="shClose" style="flex:none">Fermer</button></div>`,
  el => {
    draw(el);
    if (sugg) $('#sugKbd', el).innerHTML = keyboardSvg([sugg.lh], sugg.rh, names);
    $('#invBtn', el).onclick = () => { inversion = (inversion + 1) % rhPcs.length; draw(el); };
    $('#shClose', el).onclick = closeSheet;
  });
}

// ======================= Édition =======================
const ICONS = ['🎹', '🎸', '🎤', '🎻', '🥁', '❤️', '⭐', '🌊', '☀️', '🌙', '🎄', '🔥', '🍷', '👶', '🇫🇷', '🇬🇧'];
function renderEdit(id) {
  const s = id ? byId(id) : null;
  if (id && !s) return go('#/');
  const v = s || { title: '', artist: '', key: '', tempo: '', tags: [], icon: '', body: '' };
  let icon = v.icon;
  app.innerHTML = `
  <div class="topbar"><button class="icon-btn" data-act="back">←</button>
    <div class="titles"><div class="t">${s ? 'Modifier' : 'Nouveau morceau'}</div></div>
    <button class="btn primary" id="saveBtn">✓ Enregistrer</button></div>
  <div class="form">
    <label>Titre<input id="fTitle" value="${esc(v.title)}"></label>
    <label>Artiste<input id="fArtist" value="${esc(v.artist)}"></label>
    <div class="row"><label>Tonalité (ex. Dm)<input id="fKey" value="${esc(v.key)}"></label>
      <label>Tempo<input id="fTempo" value="${esc(v.tempo)}"></label></div>
    <label>Tags, séparés par des virgules<input id="fTags" value="${esc(v.tags.join(', '))}"></label>
    <label>Icône</label>
    <div class="emoji-pick" id="icons"><button data-i="" class="${!icon ? 'on' : ''}" style="font-size:.9rem">Aucune</button>
      ${ICONS.map(e => `<button data-i="${e}" class="${icon === e ? 'on' : ''}">${e}</button>`).join('')}</div>
    <div class="row"><button class="btn" id="convBtn" style="flex:none">Convertir les accords au-dessus des paroles</button></div>
    <div class="hint">Format : <code>[Am]Je marche [F]seul</code> · <code>{c: Refrain}</code> pour un titre de partie · <code>{soc}</code> … <code>{eoc}</code> autour d'un refrain.</div>
    <label>Paroles et accords (ChordPro)<textarea id="fBody" spellcheck="false">${esc(v.body)}</textarea></label>
  </div>`;
  $('#icons').onclick = e => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    icon = b.dataset.i; $$('#icons button').forEach(x => x.classList.toggle('on', x === b));
  };
  $('#convBtn').onclick = () => { $('#fBody').value = ChordImport.toChordPro($('#fBody').value); };
  $('#saveBtn').onclick = () => {
    const nid = putSong({
      id: s ? s.id : '', title: $('#fTitle').value.trim() || 'Sans titre', artist: $('#fArtist').value.trim(),
      key: $('#fKey').value.trim(), tempo: $('#fTempo').value.trim(),
      tags: $('#fTags').value.split(',').map(x => x.trim()).filter(Boolean), icon, body: $('#fBody').value,
      listen: s ? s.listen : '',
    });
    location.replace('#/song/' + encodeURIComponent(nid));
  };
}

// ======================= Import (coller / depuis un site) =======================
const DEFAULT_SITES = [
  { name: 'La Boîte à chansons', url: 'https://www.boiteachansons.net', icon: '🎵' },
  { name: 'Le Carnet de notes', url: 'https://lecarnetdenotes.com', icon: '📒' },
  { name: 'Ultimate Guitar', url: 'https://www.ultimate-guitar.com', icon: '🎸' },
  { name: 'Cifra Club', url: 'https://www.cifraclub.com', icon: '🎼' },
  { name: 'Google', url: 'https://www.google.com', icon: '🔎' },
];

// Script lancé par le favori « → Pupitre » sur la page d'un morceau.
// Mêmes règles que l'appli Android. Écrit sur une ligne par instruction, sans commentaires (favori).
const EXTRACT_SRC = `(function(){
function tc(s){s=(s||'').replace(/\\s+/g,' ').trim();if(s&&s===s.toUpperCase()&&/[A-Z]/.test(s)){s=s.toLowerCase();s=s.charAt(0).toUpperCase()+s.slice(1);}return s;}
function fromTitle(r){var dt=(document.title||'').split(/ [-–] /);r.title=tc(dt[0]||'');r.artist=tc((dt[1]||'').split(/ [:|] /)[0]);}
var res={title:'',artist:'',key:'',text:''};
var sel=window.getSelection?String(window.getSelection()):'';
var bac=document.querySelector('#divPartition');
var carnet=document.querySelector('article.song-partition');
var lines=[],i,e;
if(bac&&!sel.trim()){
fromTitle(res);
var k=document.querySelector('.liTonalElmtSlct');res.key=k?(k.getAttribute('data-note')||k.textContent||'').trim():'';
var walk=function(n){var out='';for(var j=0;j<n.childNodes.length;j++){var c=n.childNodes[j];if(c.nodeType===3){out+=c.nodeValue.replace(/\\n/g,' ');}else if(c.nodeType===1){if(c.classList&&c.classList.contains('a')){out+='['+(c.getAttribute('data-a')||c.getAttribute('data-aff')||c.textContent||'').trim()+']';}else if(c.tagName!=='SCRIPT'&&c.tagName!=='STYLE'){out+=walk(c);}}}return out;};
for(i=0;i<bac.children.length;i++){e=bac.children[i];if(e.classList.contains('tab'))continue;if(e.classList.contains('pLVV')){lines.push('');continue;}lines.push(walk(e).replace(/^\\s+|\\s+$/g,''));}
res.text=lines.join('\\n').replace(/\\n{3,}/g,'\\n\\n').trim();
var fc=res.text.match(/\\[([A-G][#b]?)(m(?!aj))?/);if(fc&&res.key&&fc[1]===res.key&&fc[2])res.key+='m';
}else if(carnet&&!sel.trim()){
fromTitle(res);
var walkC=function(n){var out='';for(var j=0;j<n.childNodes.length;j++){var c=n.childNodes[j];if(c.nodeType===3)out+=c.nodeValue;else if(c.nodeType===1){if(c.classList.contains('chord-token'))out+='['+c.textContent.trim()+']';else out+=walkC(c);}}return out;};
for(i=0;i<carnet.children.length;i++){e=carnet.children[i];var cl=e.classList;
if(e.querySelector('[data-toolbar-tight], [data-beginner-switch], button:not([aria-label])')&&!e.querySelector('.chord-token'))continue;
if(cl.contains('print:hidden')||cl.contains('h-0'))continue;
if(cl.contains('h-5')){lines.push('');continue;}
if(cl.contains('lyric-line')){lines.push([].map.call(e.children,walkC).join(' ').replace(/\\s+/g,' ').trim());continue;}
if(e.querySelector('.chord-token')){lines.push([].map.call(e.querySelectorAll('.chord-token'),function(t){return '['+t.textContent.trim()+']';}).join(' '));continue;}
var t=(e.innerText||'').replace(/\\s+/g,' ').trim();if(t){if(lines.length&&lines[lines.length-1]!=='')lines.push('');lines.push('{c: '+tc(t)+'}');}}
res.text=lines.join('\\n').replace(/\\n{3,}/g,'\\n\\n').trim();
}else{
var txt=sel;
if(!txt.trim()){var pres=document.querySelectorAll('pre');var best='';for(var j=0;j<pres.length;j++){var p=pres[j].innerText||'';if(p.length>best.length)best=p;}txt=best.length>200?best:(document.body?document.body.innerText:'');}
res.text=txt;fromTitle(res);
var ug=(document.title||'').match(/^(.*)\\s+by\\s+(.*?)\\s*@\\s*Ultimate/i);
if(ug){res.title=tc(ug[1].replace(/\\s*\\(ver \\d+\\)\\s*$/i,'').replace(/\\s+(UKULELE CHORDS|CHORDS|TABS?|BASS TAB|PRO|OFFICIAL)$/i,''));res.artist=tc(ug[2]);}
}
return JSON.stringify(res);
})()`;

function bookmarkletHref() {
  const appUrl = location.href.split('#')[0];
  const code = `(function(){var r=${EXTRACT_SRC.replace(/\n/g, '')};` +
    `var w=window.open(${JSON.stringify(appUrl)}+'#/import?d='+encodeURIComponent(r),'pupitre');if(w)w.focus();})();`;
  return 'javascript:' + encodeURIComponent(code);
}

// Code pour le raccourci iPad « → Pupitre » (action « Exécuter du JavaScript sur la page web »)
const SHORTCUT_JS = `var r=${EXTRACT_SRC.replace(/\n/g, '')};completion('PUPITRE:'+r);`;
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function countChords(lines) { return lines.reduce((a, l) => a + (l.units ? l.units.filter(u => u.chord !== null).length : 0), 0); }
function previewHtml(lines) {
  return lines.map(l => {
    if (l.type === 'blank') return '<div class="blank"></div>';
    if (l.type === 'comment') return `<div><span class="comment">${esc(l.text)}</span></div>`;
    if (l.type === 'tab') return `<div class="tabline">${esc(l.text)}</div>`;
    if (l.type === 'note') return `<div><span class="note">${esc(l.text)}</span></div>`;
    if (!l.hasChords) return `<div class="line plain">${esc(l.plain)}</div>`;
    return '<div class="line">' + l.units.map(u => `<span class="u${u.space ? ' sp' : ''}"><span class="c">${esc(u.chord !== null ? (Chord.parse(u.chord)?.display() ?? u.chord) : '')}</span><span class="w">${esc(u.text)}</span></span>`).join('') + '</div>';
  }).join('');
}

// ======================= Améliorer avec Claude =======================
// Claude ne recopie pas des paroles protégées : on lui demande seulement OÙ placer les accords
// (numéro de ligne, numéro de mot), et Pupitre applique les corrections lui-même.
const CLAUDE_PROMPT = `Voici les lignes numérotées d'un morceau que j'ai importé dans mon appli de partitions de piano. Les accords sont entre crochets juste avant le mot sur lequel ils tombent ; les lignes entre accolades {…} sont des titres de parties ou des remarques.
L'import est incomplet. J'ai besoin que tu m'indiques uniquement où placer les accords, sans recopier les paroles :
1. Accords restés en texte : une ligne qui ne contient que des noms d'accords sans crochets, juste au-dessus d'une ligne de paroles, doit être répartie sur cette ligne de paroles, et la ligne d'accords supprimée.
2. Accords manquants : une partie (couplet, refrain…) sans accords alors que la même partie en a ailleurs dans le morceau reçoit la même grille, aux mêmes endroits du vers.
3. N'invente rien pour une partie qui n'a aucun modèle dans le morceau.

Réponds avec un seul bloc de code contenant une ligne par ligne à modifier, et rien d'autre dans le bloc :
- pour une ligne de paroles : son numéro, deux-points, puis la liste COMPLÈTE de ses accords sous la forme mot=accord, où mot est le numéro du mot (1 = premier mot de la ligne, en comptant les mots séparés par des espaces, sans compter les accords entre crochets) devant lequel l'accord se place. Un numéro plus grand que le nombre de mots place l'accord en fin de ligne. Exemple : 14: 1=Am 4=F 9=C 12=G
- pour une ligne d'accords en texte à supprimer : son numéro, deux-points, supprimer. Exemple : 13: supprimer
Après le bloc, tu peux résumer en une ou deux phrases ce que tu as changé.`;

function claudeMessage(s) {
  const lines = s.body.trim().split('\n');
  return CLAUDE_PROMPT + '\n\n```\n' + lines.map((l, i) => `${i + 1}: ${l}`).join('\n') + '\n```';
}

// Mots d'une ligne de paroles (les accords [..] sont retirés)
function placeChords(line, pairs) {
  const text = line.replace(/\[[^\]]*\]/g, '').replace(/\s+$/, '');
  const parts = text.split(/(\s+)/);           // mots et espaces alternés
  const lead = parts[0] === '' ? parts.splice(0, 2).join('') : '';
  const words = parts.filter((_, i) => i % 2 === 0), seps = parts.filter((_, i) => i % 2 === 1);
  const at = {}; let tail = '';
  for (const [k, c] of pairs) { if (k >= 1 && k <= words.length) at[k] = (at[k] || '') + `[${c}]`; else tail += ` [${c}]`; }
  let out = lead;
  words.forEach((w, i) => { out += (at[i + 1] || '') + w + (seps[i] || ''); });
  return (out + tail).trim() ? out + tail : line;
}

function parseClaudeReply(txt, body) {
  const blocks = [...txt.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map(m => m[1]);
  const src = blocks.length ? blocks.join('\n') : txt;
  const lines = body.trim().split('\n');
  const del = new Set(); let n = 0;
  for (const raw of src.split('\n')) {
    const m = /^\s*(?:L|ligne\s*)?(\d+)\s*[:|]\s*(.*)$/i.exec(raw);
    if (!m) continue;
    const i = +m[1] - 1, rest = m[2].trim();
    if (i < 0 || i >= lines.length) continue;
    if (/^supprim/i.test(rest)) { del.add(i); n++; continue; }
    const pairs = [...rest.matchAll(/(\d+)\s*=\s*([^\s,;]+)/g)].map(x => [+x[1], x[2]]).filter(p => Chord.parse(p[1]));
    if (!pairs.length) continue;
    lines[i] = placeChords(lines[i], pairs); n++;
  }
  if (n) return { body: lines.filter((_, i) => !del.has(i)).join('\n'), n };
  // Ancienne forme : morceau complet recopié dans un bloc de code
  if (blocks.length && /\[[^\]]+\]/.test(blocks[0])) {
    let b = blocks.sort((x, y) => y.length - x.length)[0];
    if (/\{\s*(title|t)\s*:/.test(b)) b = SongFormat.parse('', b).body;
    return { body: ChordImport.toChordPro(b.trim()), n: -1 };
  }
  return { body, n: 0 };
}

function claudeSheet(s) {
  const before = ChordPro.render(s.body);
  const keepLines = t => t.split('\n').filter(l => /^\{\s*x_(note|note_small|voice)\b/.test(l.trim())).length;
  openSheet(`<h2>Améliorer avec Claude</h2>
    <p class="hint">Claude complète les parties restées sans accords (en reprenant la grille des parties identiques) et remet
      au-dessus des paroles les accords restés en texte. Il travaille avec votre compte Claude : connectez-vous sur claude.ai dans ce navigateur si besoin.</p>
    <ol class="steps">
      <li><b>Envoyer le morceau à Claude.</b> Claude s'ouvre dans un autre onglet avec le morceau et les consignes ; s'ils n'apparaissent pas, collez-les avec <kbd>Ctrl</kbd>+<kbd>V</kbd> et envoyez.
        <div style="margin-top:8px"><button class="btn primary" id="clOpen">Ouvrir Claude avec ce morceau</button>
        <button class="btn" id="clCopy">Copier seulement</button></div></li>
      <li><b>Rapporter la réponse.</b> Claude répond par une courte liste de corrections (« 14: 1=Am 4=F… ») : copiez sa réponse et collez-la ici, Pupitre place les accords lui-même.
        <textarea id="clIn" class="cl-in" spellcheck="false" placeholder="Collez ici la réponse de Claude"></textarea>
        <div><button class="btn" id="clCheck">Voir le résultat</button></div></li>
    </ol>
    <div id="clOut"></div>
    <details class="quickfix"><summary>Réparation rapide, sans Claude</summary>
      <p class="hint">Remet au-dessus des paroles les lignes d'accords restées en texte. Ne complète pas les accords manquants.</p>
      <button class="btn" id="clQuick">Réparer maintenant</button></details>`, el => {
    const msg = claudeMessage(s);
    const copy = async () => { try { await navigator.clipboard.writeText(msg); return true; } catch (e) { return false; } };
    $('#clCopy', el).onclick = async () => toast(await copy() ? 'Morceau et consignes copiés : collez-les dans Claude' : 'Copie impossible');
    $('#clOpen', el).onclick = async () => {
      await copy();
      const url = 'https://claude.ai/new' + (msg.length < 7000 ? '?q=' + encodeURIComponent(msg) : '');
      const w = window.open(url, 'claude');
      if (w) w.focus();
      if (msg.length >= 7000) toast('Morceau long : collez-le dans Claude avec Ctrl+V');
      setTimeout(() => $('#clIn', el)?.focus(), 300);
    };
    const apply = (body, label) => {
      DB.undo = { id: s.id, text: DB.songs[s.id] };
      putSong(Object.assign({}, s, { body }));
      closeSheet(); toast(label + ' · menu ⋮ pour annuler'); route();
    };
    $('#clCheck', el).onclick = () => {
      const txt = $('#clIn', el).value.trim();
      const out = $('#clOut', el);
      if (!txt) { out.innerHTML = '<p class="warn">Collez d\'abord la réponse de Claude.</p>'; return; }
      const res = parseClaudeReply(txt, s.body);
      if (!res.n) { out.innerHTML = '<p class="warn">Aucune correction reconnue. Copiez tout le bloc de code de la réponse de Claude (les lignes du type « 14: 1=Am 4=F »).</p>'; return; }
      const body = res.body;
      const after = ChordPro.render(body);
      const n0 = countChords(before), n1 = countChords(after);
      if (!n1) { out.innerHTML = '<p class="warn">Cette réponse ne contient pas d\'accords entre crochets. Copiez le bloc de code de Claude en entier.</p>'; return; }
      const lost = keepLines(s.body) - keepLines(body);
      out.innerHTML = `<h3>Résultat : ${n0} → ${n1} accords${res.n > 0 ? ` (${res.n} ligne${res.n > 1 ? 's' : ''} corrigée${res.n > 1 ? 's' : ''})` : ''}</h3>
        ${lost > 0 ? `<p class="warn">Attention : ${lost} remarque(s) ou repère(s) de chanteur ont disparu dans la réponse.</p>` : ''}
        <div class="preview cl-prev">${previewHtml(after)}</div>
        <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" style="flex:none" id="clNo">Ne pas appliquer</button>
        <button class="btn primary" style="flex:none" id="clYes">Remplacer le morceau</button></div>`;
      $('#clNo', el).onclick = () => { out.innerHTML = ''; };
      $('#clYes', el).onclick = () => apply(body, 'Morceau corrigé');
    };
    $('#clQuick', el).onclick = () => {
      const r = ChordImport.repairBody(s.body);
      if (!r.changed) { toast('Aucune ligne d\'accords en texte trouvée'); return; }
      apply(r.body, `${r.changed} ligne(s) réparée(s)`);
    };
  });
}

function renderImport(params) {
  if (params.get('z')) {
    unpackSong(params.get('z')).then(text => renderImport(new URLSearchParams({ d: JSON.stringify({ text }) })))
      .catch(() => { toast('Lien de partage abîmé : demandez à la personne de le renvoyer'); renderImport(new URLSearchParams()); });
    return;
  }
  let pre = { title: '', artist: '', key: '', text: '' };
  let extra = { tempo: '', tags: [], icon: '', listen: '' };
  if (params.get('d')) { try { pre = Object.assign(pre, JSON.parse(params.get('d'))); } catch (e) { /* ignoré */ } }
  if (/\{\s*(title|t)\s*:/.test(pre.text)) {
    const p = SongFormat.parse('', pre.text);
    pre = { title: pre.title || p.title, artist: pre.artist || p.artist, key: pre.key || p.key, text: p.body };
    extra = { tempo: p.tempo, tags: p.tags, icon: p.icon, listen: p.listen };
  }
  const sites = DEFAULT_SITES.concat(DB.sites);
  app.innerHTML = `
  <div class="topbar"><button class="icon-btn" data-act="back">←</button>
    <div class="titles"><div class="t">Importer un morceau</div></div>
    <button class="btn primary" id="saveBtn">✓ Enregistrer</button></div>
  <div class="form">
    ${pre.text ? '' : `
    <div class="box"><h3>Depuis un site</h3>
      <div class="sites">${sites.map((s, i) => `<a class="site" href="${esc(s.url)}" target="pupitre-web" ${i >= DEFAULT_SITES.length ? `data-custom="${i - DEFAULT_SITES.length}"` : ''}><span>${esc(s.icon)}</span>${esc(s.name)}</a>`).join('')}
        <a class="site" href="#" id="addSite"><span>➕</span>Ajouter un site</a></div>
      <p class="hint" style="margin-top:14px"><b>Import en un clic :</b> faites glisser ce bouton dans votre barre de favoris
        (<kbd>Ctrl</kbd>+<kbd>Maj</kbd>+<kbd>B</kbd> pour l'afficher) :
        &nbsp;<a class="bookmarklet" id="bm" href="#" title="Glissez-moi dans la barre de favoris">→ Pupitre</a><br>
        Ensuite, sur la page d'un morceau (Boîte à chansons, Carnet de notes, Ultimate Guitar…), cliquez sur ce favori :
        le morceau s'ouvre ici, prêt à enregistrer. Sur les autres sites, sélectionnez d'abord le texte du morceau.<br>
        Sans favori : copiez le texte du morceau sur le site et collez-le ci-dessous.</p>
    </div>`}
    ${pre.text ? '' : `<div class="paste-box">
      <button class="btn primary" id="pasteBtn">📋 Coller le morceau copié</button>
      <span class="hint">Copiez le morceau sur le site (ou avec le raccourci iPad), puis touchez ce bouton.</span></div>
    <details class="box ios-sc" ${IS_IOS ? 'open' : ''}><summary><b>Sur iPad / iPhone : le raccourci « → Pupitre »</b> (plus besoin de sélectionner le texte)</summary>
      <ol class="steps">
        <li>Touchez <button class="btn" id="scCopy">Copier le code du raccourci</button></li>
        <li>Ouvrez l'app <b>Raccourcis</b> › <b>+</b> › nommez-le <b>→ Pupitre</b>. Touchez <b>ⓘ</b> (ou le nom en haut) › activez
          <b>« Afficher dans la feuille de partage »</b>, et choisissez « Pages web Safari » comme seul type reçu.</li>
        <li>Ajoutez l'action <b>« Exécuter du JavaScript sur la page web »</b> : effacez le texte proposé, puis collez le code.</li>
        <li>Ajoutez l'action <b>« Copier dans le presse-papiers »</b>. C'est fini.</li>
      </ol>
      <p class="hint">Ensuite, sur la page d'un morceau dans Safari : <b>Partager › → Pupitre</b>, puis ouvrez Pupitre › Ajouter › <b>📋 Coller le morceau copié</b>.</p>
    </details>`}
    <div class="row"><label>Titre<input id="fTitle" value="${esc(pre.title)}"></label>
      <label>Artiste<input id="fArtist" value="${esc(pre.artist)}"></label>
      <label style="max-width:140px">Tonalité<input id="fKey" value="${esc(pre.key)}"></label></div>
    <div class="chips"><button class="chip ${pre.text ? '' : 'on'}" id="tabText">Texte</button>
      <button class="chip ${pre.text ? 'on' : ''}" id="tabPrev">Aperçu</button><span class="hint" id="nChords" style="align-self:center"></span></div>
    <textarea id="fRaw" spellcheck="false" placeholder="Collez ici un morceau : accords au-dessus des paroles, ou au format [Am]paroles. Les lignes « Refrain », « Couplet 2 »… deviennent des titres de partie.">${esc(pre.text)}</textarea>
    <div class="preview" id="prev" hidden></div>
  </div>`;
  const raw = $('#fRaw'), prev = $('#prev');
  const showPrev = on => {
    $('#tabText').classList.toggle('on', !on); $('#tabPrev').classList.toggle('on', on);
    raw.hidden = on; prev.hidden = !on;
    if (on) {
      const cp = ChordImport.toChordPro(raw.value);
      const lines = ChordPro.render(cp);
      const n = countChords(lines);
      $('#nChords').textContent = `${n} accords reconnus`;
      prev.innerHTML = previewHtml(lines);
    } else $('#nChords').textContent = '';
  };
  $('#tabText').onclick = () => showPrev(false);
  $('#tabPrev').onclick = () => showPrev(true);
  showPrev(!!pre.text);
  const fillFrom = txt => {
    txt = (txt || '').trim();
    if (!txt) { toast('Le presse-papiers est vide : copiez d\'abord le morceau'); return; }
    if (txt.startsWith('PUPITRE:')) {
      try {
        const r = JSON.parse(txt.slice(8));
        if (!r.text) { toast('Aucun morceau trouvé sur cette page : sélectionnez le texte avant de lancer le raccourci'); return; }
        $('#fTitle').value = r.title || ''; $('#fArtist').value = r.artist || ''; $('#fKey').value = r.key || '';
        txt = r.text;
      } catch (e) { /* texte brut */ }
    }
    raw.value = txt; showPrev(true);
    toast('Morceau collé : vérifiez le titre puis Enregistrer');
  };
  if ($('#pasteBtn')) $('#pasteBtn').onclick = async () => {
    try { fillFrom(await navigator.clipboard.readText()); }
    catch (e) { raw.focus(); toast('Touchez la case de texte puis « Coller »'); }
  };
  raw.addEventListener('paste', e => {
    const t = (e.clipboardData && e.clipboardData.getData('text')) || '';
    if (t.startsWith('PUPITRE:')) { e.preventDefault(); fillFrom(t); }
  });
  if ($('#scCopy')) $('#scCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(SHORTCUT_JS); toast('Code copié : collez-le dans l\'app Raccourcis'); }
    catch (e) { prompt('Copiez ce code :', SHORTCUT_JS); }
  };
  const bm = $('#bm');
  if (bm) {
    bm.href = bookmarkletHref();
    bm.onclick = e => { e.preventDefault(); toast('Faites glisser ce bouton dans la barre de favoris'); };
    $('#addSite').onclick = async e => {
      e.preventDefault();
      let url = await ask('Adresse du site (ex. www.e-chords.com)', '', 'Suivant');
      if (!url) return;
      if (!/^https?:\/\//.test(url)) url = 'https://' + url;
      const name = await ask('Nom du site', new URL(url).hostname.replace(/^www\./, ''), 'Ajouter');
      if (name === null) return;
      DB.sites.push({ name: name || url, url, icon: '🌐' }); save(); route();
    };
    $$('[data-custom]').forEach(a => a.oncontextmenu = async e => {
      e.preventDefault();
      const i = +a.dataset.custom;
      if (await confirmBox(`Retirer « ${DB.sites[i].name} » ?`, 'Le site ne sera plus proposé.', 'Retirer')) { DB.sites.splice(i, 1); save(); route(); }
    });
  }
  $('#saveBtn').onclick = () => {
    if (!raw.value.trim()) { toast('Collez d\'abord un morceau'); return; }
    const id = putSong({
      id: '', title: $('#fTitle').value.trim() || 'Sans titre', artist: $('#fArtist').value.trim(),
      key: $('#fKey').value.trim(), tempo: extra.tempo, tags: extra.tags, icon: extra.icon, listen: extra.listen,
      body: ChordImport.toChordPro(raw.value),
    });
    location.replace('#/song/' + encodeURIComponent(id));
  };
}

// ======================= Setlist =======================
function renderSetlist(setId) {
  const sl = DB.setlists.find(x => x.id === setId);
  if (!sl) return go('#/');
  sl.songs = sl.songs.filter(byId);
  app.innerHTML = `
  <div class="topbar"><button class="icon-btn" data-act="back">←</button>
    <div class="titles"><div class="t">🎶 ${esc(sl.name)}</div><div class="a">${sl.songs.length} morceau(x)</div></div>
    ${sl.songs.length ? '<button class="btn primary" id="playSet">▶ Jouer</button>' : ''}
    <div class="menu-wrap"><button class="icon-btn" data-menu="setMenu">⋮</button>
      <div class="menu" id="setMenu"><button id="mRename">Renommer</button><button id="mDelSet">Supprimer la setlist</button></div></div>
  </div>
  <div class="form">
    <div><button class="btn" id="addSongs">＋ Ajouter des morceaux</button></div>
    ${sl.songs.length ? '' : '<div class="empty">Setlist vide. Ajoutez des morceaux ici, ou depuis un morceau : ⋮ › Ajouter à une setlist.</div>'}
    <div>${sl.songs.map((sid, i) => {
      const s = byId(sid);
      return `<div class="list-item">${avatar(s)}<div class="info" data-open="${i}"><b>${i + 1}. ${esc(s.title)}</b><div class="hint">${esc(s.artist)}</div></div>
        <button class="icon-btn" data-up="${i}" ${i === 0 ? 'disabled' : ''} title="Monter">↑</button>
        <button class="icon-btn" data-down="${i}" ${i === sl.songs.length - 1 ? 'disabled' : ''} title="Descendre">↓</button>
        <button class="icon-btn" data-rm="${i}" title="Retirer">✕</button></div>`;
    }).join('')}</div>
  </div>`;
  const open = i => go(`#/song/${encodeURIComponent(sl.songs[i])}?set=${encodeURIComponent(sl.id)}&i=${i}`);
  if (sl.songs.length) $('#playSet').onclick = () => open(0);
  app.querySelector('.form').onclick = e => {
    const t = e.target.closest('[data-open],[data-up],[data-down],[data-rm]');
    if (!t) return;
    const d = t.dataset;
    if (d.open !== undefined) return open(+d.open);
    const i = +(d.up ?? d.down ?? d.rm);
    if (d.up !== undefined) [sl.songs[i - 1], sl.songs[i]] = [sl.songs[i], sl.songs[i - 1]];
    else if (d.down !== undefined) [sl.songs[i + 1], sl.songs[i]] = [sl.songs[i], sl.songs[i + 1]];
    else sl.songs.splice(i, 1);
    save(); renderSetlist(setId);
  };
  $('#mRename').onclick = async () => { const n = await ask('Renommer', sl.name); if (n) { sl.name = n; save(); renderSetlist(setId); } };
  $('#mDelSet').onclick = async () => {
    if (await confirmBox(`Supprimer « ${sl.name} » ?`, 'Les morceaux restent dans la bibliothèque.', 'Supprimer')) {
      DB.setlists = DB.setlists.filter(x => x.id !== sl.id); save(); go('#/');
    }
  };
  $('#addSongs').onclick = () => {
    openSheet(`<h2>Ajouter des morceaux</h2><input class="search" id="pq" placeholder="Rechercher" autocomplete="off">
      <div class="pick-list" id="pl"></div>
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn primary" id="pDone" style="flex:none">Terminé</button></div>`,
    el => {
      const draw = () => {
        const w = normalizeForSearch($('#pq', el).value.trim());
        $('#pl', el).innerHTML = SONGS.filter(s => !w || s.searchText.includes(w)).map(s =>
          `<div data-pick="${esc(s.id)}"><b>${esc(s.title)}</b> <span class="hint">${esc(s.artist)}</span></div>`).join('');
      };
      draw();
      $('#pq', el).oninput = draw;
      $('#pl', el).onclick = e => {
        const p = e.target.closest('[data-pick]'); if (!p) return;
        sl.songs.push(p.dataset.pick); save(); toast(`« ${byId(p.dataset.pick).title} » ajouté`);
      };
      $('#pDone', el).onclick = () => { closeSheet(); renderSetlist(setId); };
      $('#pq', el).focus();
    });
  };
}

// ======================= Démarrage =======================
applyTheme();
rebuild();
window.name = 'pupitre';
window.addEventListener('storage', e => {
  if (e.key !== KEY || !e.newValue) return;
  try {
    const n = JSON.parse(e.newValue);
    DB.songs = n.songs || {}; DB.setlists = n.setlists || []; DB.sites = n.sites || []; DB.undo = n.undo;
    Object.assign(P, n.prefs || {}); rebuild();
    if (!location.hash || location.hash === '#/' || location.hash === '#') renderLibrary();
  } catch (err) { /* ignoré */ }
});
if ('launchQueue' in window) window.launchQueue.setConsumer(p => {
  if (p.targetURL) { const h = new URL(p.targetURL).hash; if (h && h !== location.hash) location.hash = h; }
});
route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
