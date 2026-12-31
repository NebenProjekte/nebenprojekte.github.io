/* Forever Questlog – DPS-Simulator, Oberflaeche.
   Rechenkern: WoWSims Forever (MIT-Lizenz), https://github.com/wowsims/forever – siehe sim/LIZENZEN.txt */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const zahl = (n, st) => Number(n).toLocaleString('de-DE', { minimumFractionDigits: st || 0, maximumFractionDigits: st || 0 });
  const VERSION = SD.engineRev;
  const SLOTS = [['Kopf', 1], ['Hals', 2], ['Schultern', 3], ['Rücken', 4], ['Brust', 5], ['Handgelenke', 6], ['Hände', 7], ['Taille', 8], ['Beine', 9], ['Füße', 10], ['Ring 1', 11], ['Ring 2', 11], ['Schmuck 1', 12], ['Schmuck 2', 12], ['Waffenhand', 13], ['Schildhand', 13], ['Distanz', 14]];
  const QF = { 1: '#d8d8d8', 2: '#3ddc5a', 3: '#3a9bff', 4: '#c77dff', 5: '#ff9a2e' };
  const DATEI_V = '4';      // Stand von sim-worker.js (der Rechenkern selbst haengt an VERSION)
  const TIERE = { hawk: 'Falken' };
  const OHNE_NACHBRENNEN = { paladin: 1, rogue: 1, priest: 1, druid: 1 };   // dort kennzeichnet die Nummer 1 keinen Nachbrenn-Schaden

  let st = null;            // aktueller Stand (Klasse, Talente, Ausruestung …)
  let minusModus = false;
  let gen = 0, lauf = null, vorher = null, basis = null, grund = '', verlauf = [];
  let arbeiter = [], kernBereit = false, kernFehler = '';

  /* ---------- Stand <-> Adresse ---------- */
  function alsHash() {
    const p = ['k=' + st.kl, 't=' + FQK.alsText(st.pts), 'g=' + st.gear.map(x => x[0] ? (x[2] ? x[0] + '.' + (x[1] || 0) + '.' + x[2] : x[1] ? x[0] + '.' + x[1] : x[0]) : '').join(',')];
    if (st.rot !== 'auto') p.push('r=' + st.rot);
    if (st.dauer !== 180) p.push('d=' + st.dauer);
    const sch = (st.buffs ? 1 : 0) + (st.cons ? 2 : 0) + (st.ench ? 4 : 0); if (sch !== 7) p.push('s=' + sch);
    const b = Object.entries(st.bonus).filter(([, v]) => +v).map(([k, v]) => k + ':' + v).join(','); if (b) p.push('x=' + b);
    const o = Object.entries(st.opt || {}).map(([k, v]) => k + ':' + v).join(','); if (o) p.push('o=' + o);
    return '#' + p.join('&');
  }
  function ausHash() {
    const h = location.hash.replace(/^#/, ''); if (!h || h.indexOf('k=') < 0) return null;
    const q = {}; h.split('&').forEach(t => { const i = t.indexOf('='); if (i > 0) q[t.slice(0, i)] = decodeURIComponent(t.slice(i + 1)); });
    if (!SD.classes[q.k]) return null;
    const s = FQK.start(SD, q.k), K = SD.classes[q.k];
    if (q.t != null) { const pts = FQK.ausText(K, q.t); if (FQK.gueltig(K, pts)) s.pts = pts; }
    if (q.g) { const g = q.g.split(','); if (g.length === 17) s.gear = g.map(x => { const [a, b, c] = x.split('.'); const id = +a || 0; return SD.items[id] ? (+c ? [id, +b || 0, +c] : [id, +b || 0]) : [0, 0]; }); }
    if (q.r && K.rot[q.r]) s.rot = q.r;
    if (q.d) s.dauer = Math.max(30, Math.min(600, +q.d || 180));
    if (q.s != null) { const n = +q.s; s.buffs = !!(n & 1); s.cons = !!(n & 2); s.ench = !!(n & 4); }
    if (q.x) q.x.split(',').forEach(t => { const [k, v] = t.split(':'); if (K.bonus.some(b => b[2] === +k)) s.bonus[+k] = +v || 0; });
    if (q.o) q.o.split(',').forEach(t => { const [k, v] = t.split(':'); const d = (K.opt || []).find(x => x.k === k); if (d && d.w.some(x => x[0] === v)) s.opt[k] = v; });
    if (!q.r) s.rot = 'auto';
    s.build = ''; s.gearSet = '';
    return s;
  }
  let hashTimer = 0;
  function merkeHash() { clearTimeout(hashTimer); hashTimer = setTimeout(() => { try { history.replaceState(null, '', alsHash()); } catch (e) { } }, 400); }

  /* ---------- Rechenkern laden ---------- */
  async function ladeKern() {
    const anz = $('#sim-lade');
    try {
      if (typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') throw new Error('Dein Browser ist zu alt für den Simulator.');
      const r = await fetch('sim/fql.wasm.gz?v=' + VERSION);
      if (!r.ok) throw new Error('Der Rechenkern konnte nicht geladen werden (' + r.status + ').');
      const ges = +r.headers.get('Content-Length') || 5700000;
      const leser = r.body.getReader(), teile = []; let da = 0;
      for (;;) { const { done, value } = await leser.read(); if (done) break; teile.push(value); da += value.length; anz.textContent = 'Rechenkern wird geladen … ' + Math.min(99, Math.round(da / ges * 100)) + ' %'; }
      let bytes = new Uint8Array(da), o = 0; for (const t of teile) { bytes.set(t, o); o += t.length; }
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        if (typeof DecompressionStream === 'undefined') throw new Error('Dein Browser ist zu alt für den Simulator.');
        anz.textContent = 'Rechenkern wird entpackt …';
        bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      }
      anz.textContent = 'Rechenkern wird vorbereitet …';
      const mod = await WebAssembly.compile(bytes);
      const kerne = navigator.hardwareConcurrency || 4, ram = navigator.deviceMemory || 4, mobil = matchMedia('(max-width:760px)').matches;
      const n = mobil ? (ram >= 6 && kerne >= 6 ? 2 : 1) : Math.max(1, Math.min(4, kerne - 1, ram >= 8 ? 4 : 2));
      await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, fehler) => {
        const w = new Worker('sim/sim-worker.js?v=' + VERSION + '-' + DATEI_V); const a = { w, frei: false, nr: i };
        w.onmessage = ev => { const m = ev.data; if (m.typ === 'bereit') { a.frei = true; arbeiter.push(a); w.onmessage = e => antwort(a, e.data); ok(); } else if (m.typ === 'fehler') fehler(new Error(m.err)); };
        w.onerror = e => fehler(new Error(e.message || 'Worker-Fehler'));
        w.postMessage({ typ: 'init', mod });
      })));
      kernBereit = true; anz.hidden = true;
      rechne('');
    } catch (e) {
      kernFehler = String(e && e.message || e);
      anz.textContent = '⚠ ' + kernFehler; anz.classList.add('fehler');
      $('#sim-dps').textContent = '–';
    }
  }

  /* ---------- Rechnen ---------- */
  function rechne(warum) {
    merkeHash();
    if (lauf && lauf.n >= 300 && !lauf.err) {
      vorher = { dps: lauf.sum / lauf.n, se: fehlerbreite(lauf), n: lauf.n };
      if (lauf.n >= 600 && !lauf.imVerlauf) merkeVerlauf();
    }
    grund = warum || '';
    gen++;
    lauf = { gen, n: 0, sum: 0, sumSq: 0, act: new Map(), stuecke: 0, geschickt: 0, ziel: SD.classes[st.kl].kaempfe, err: '', grund, werte: null, fertig: false };
    zeigeErgebnis();
    if (!kernBereit) return;
    const frei = arbeiter.find(a => a.frei);
    if (frei) werteAnfrage(frei);
    arbeiter.forEach(a => { if (a.frei) schicke(a); });
  }
  let werteOffen = 0;
  function werteAnfrage(a) {
    werteOffen = gen; a.frei = false;
    const q = FQK.anfrage(SD, st, 1, 1);
    a.w.postMessage({ typ: 'werte', gen, req: JSON.stringify({ raid: q.raid, encounter: q.encounter }) });
  }
  function schicke(a) {
    if (!lauf || lauf.err || lauf.geschickt >= lauf.ziel) return;
    if (lauf.werte == null && werteOffen !== gen) { werteAnfrage(a); return; }
    const brocken = SD.classes[st.kl].brocken, it = lauf.stuecke < arbeiter.length ? Math.round(brocken / 2) : brocken;
    a.frei = false;
    a.w.postMessage({ typ: 'sim', gen, req: JSON.stringify(FQK.anfrage(SD, st, it, 1 + lauf.stuecke * 100003)) });
    lauf.stuecke++; lauf.geschickt += it;
  }
  function antwort(a, m) {
    a.frei = true;
    if (lauf && m.gen === gen) {
      if (m.typ === 'werte') { lauf.werte = m.err ? false : m; zeigeWerte(); }
      else if (m.err) { lauf.err = m.err; zeigeErgebnis(); }
      else {
        lauf.n += m.n; lauf.sum += m.sum; lauf.sumSq += m.sumSq; lauf.dauer = m.dauer; lauf.tps = (lauf.tps || 0) + (m.tps || 0); lauf.dtps = (lauf.dtps || 0) + (m.dtps || 0);
        for (const x of m.act) { const k = x.tier ? 'tier|' + x.tier : schluessel(x.id); const e = lauf.act.get(k); if (e) e.dmg += x.dmg; else lauf.act.set(k, { id: x.id, dmg: x.dmg, tier: x.tier || '' }); }
        if (lauf.n >= lauf.ziel && !lauf.fertig) { lauf.fertig = true; }
        zeigeErgebnis();
      }
    }
    schicke(a);
  }
  function fehlerbreite(l) { if (l.n < 2) return 0; const m = l.sum / l.n, v = Math.max(0, l.sumSq / l.n - m * m); return Math.sqrt(v / l.n); }
  function schluessel(id) { return (id.spellId || '') + '|' + (id.itemId || '') + '|' + (id.otherId || '') + '|' + (id.tag || 0); }
  // Begleiter (Jaeger) und Daemonen (Hexenmeister) stehen mit ihrem ganzen Schaden in einer Zeile.
  function tierName(name) {
    const K = SD.classes[st.kl], roh = String(name).replace(/\s*\d+$/, ''), norm = roh.replace(/\s+/g, '').toLowerCase();
    if (TIERE[norm]) return TIERE[norm];
    for (const d of (K.opt || [])) { const w = d.w.find(x => x[0].toLowerCase() === norm); if (w) return (st.kl === 'warlock' ? 'Dämon: ' : 'Begleiter: ') + w[1]; }
    return null;
  }
  function aktionsName(id) {
    if (id.otherId === 'OtherActionAttack') return id.tag === 14 ? 'Automatische Angriffe (Waffenhand)' : id.tag === 15 ? 'Automatische Angriffe (Schildhand)' : 'Zusatzangriffe';
    if (id.otherId === 'OtherActionShoot') return st.kl === 'hunter' ? 'Automatischer Schuss' : 'Schießen';
    if (id.spellId) {
      let n = SD.sp[id.spellId]; if (!n) return null;
      if (id.spellId === 1680) n += id.tag === 15 ? ' (Schildhand)' : '';
      else if (st.kl === 'shaman') n += id.tag === 6 ? ' (Überladung)' : '';
      else if (id.tag === 1 && !OHNE_NACHBRENNEN[st.kl]) n += ' (Nachbrennen)';
      return n;
    }
    if (id.itemId) return (SD.items[id.itemId] && SD.items[id.itemId].n) || SD.itn[id.itemId] || null;
    return null;
  }
  function merkeVerlauf() {
    const d = lauf.sum / lauf.n; const letzter = verlauf[0];
    verlauf.unshift({ text: lauf.grund || 'Start', dps: d, diff: letzter ? d - letzter.dps : null });
    if (verlauf.length > 6) verlauf.length = 6;
    lauf.imVerlauf = true;
  }

  /* ---------- Anzeige: Ergebnis ---------- */
  function zeigeErgebnis() {
    const K = SD.classes[st.kl];
    const dpsEl = $('#sim-dps'), sub = $('#sim-sub'), bar = $('#sim-bar'), dl = $('#sim-delta'), fix = $('#sim-fix');
    if (!kernBereit) { dpsEl.textContent = kernFehler ? '–' : '…'; return; }
    if (lauf.err) {
      dpsEl.textContent = '–'; sub.textContent = 'Diese Kombination kann der Simulator nicht berechnen.'; dl.hidden = true; bar.style.width = '0';
      console.warn('Sim-Fehler:', lauf.err); fix.textContent = '–'; return;
    }
    if (!lauf.n) { dpsEl.classList.add('rechnet'); sub.textContent = 'Kämpfe werden simuliert …'; bar.style.width = '2%'; bar.parentNode.classList.remove('fertig'); return; }
    const d = lauf.sum / lauf.n, se = fehlerbreite(lauf);
    dpsEl.classList.toggle('rechnet', !lauf.fertig);
    dpsEl.textContent = zahl(d);
    const ant = Math.min(1, lauf.n / lauf.ziel);
    bar.style.width = (ant * 100).toFixed(1) + '%'; bar.parentNode.classList.toggle('fertig', lauf.fertig);
    sub.textContent = lauf.fertig ? zahl(lauf.n) + ' Kämpfe simuliert · genau auf ± ' + zahl(se * 2, 1) + ' DPS' : zahl(lauf.n) + ' von ' + zahl(lauf.ziel) + ' Kämpfen · wird noch genauer';
    // Vergleich
    const ref = basis || vorher;
    if (ref) {
      const diff = d - ref.dps, unsicher = 2 * Math.sqrt(se * se + ref.se * ref.se), proz = diff / ref.dps * 100;
      dl.hidden = false; dl.className = 'sim-delta';
      const wem = basis ? 'gegenüber deinem gemerkten Stand' : 'gegenüber vorher';
      if (Math.abs(diff) <= unsicher) {
        dl.classList.add('gleich');
        dl.innerHTML = '<b>≈ gleich</b> <span></span>';
        dl.lastChild.textContent = lauf.fertig ? 'Kein messbarer Unterschied ' + wem + '.' : 'Noch kein klarer Unterschied – rechnet weiter …';
      } else {
        dl.classList.add(diff > 0 ? 'plus' : 'minus');
        dl.innerHTML = '<b></b> <span></span>';
        dl.firstChild.textContent = (diff > 0 ? '▲ +' : '▼ −') + zahl(Math.abs(diff)) + ' DPS (' + (diff > 0 ? '+' : '−') + zahl(Math.abs(proz), 1) + ' %)';
        dl.lastChild.textContent = wem + (lauf.grund && !basis ? ' · ' + lauf.grund : '');
      }
      fix.textContent = zahl(d) + ' DPS' + (Math.abs(diff) > unsicher ? ' · ' + (diff > 0 ? '+' : '−') + zahl(Math.abs(diff)) : '');
      fix.className = 'sim-fix ' + (Math.abs(diff) <= unsicher ? '' : diff > 0 ? 'plus' : 'minus');
    } else { dl.hidden = true; fix.textContent = zahl(d) + ' DPS'; fix.className = 'sim-fix'; }
    if (lauf.fertig && !lauf.imVerlauf) { merkeVerlauf(); }
    zeigeAufteilung(); zeigeVerlauf();
    const R = K.rot[FQK.rotation(K, st.kl, st, SD.items)];
    // Tanks: der Boss schlaegt auf dich – Bedrohung und erlittener Schaden stehen dabei.
    $('#sim-rot').textContent = R.n + (R.tank && lauf.n ? ' · Bedrohung ' + zahl(lauf.tps / lauf.n) + ' pro Sek. · du erleidest ' + zahl(lauf.dtps / lauf.n) + ' Schaden pro Sek.' : '');
  }
  function zeigeAufteilung() {
    const box = $('#sim-auf'); if (!lauf || !lauf.n) return;
    const sek = lauf.n * (lauf.dauer || st.dauer), liste = []; let rest = 0, ges = 0;
    for (const e of lauf.act.values()) { ges += e.dmg; const n = e.tier ? tierName(e.tier) : aktionsName(e.id); if (n) { const v = liste.find(x => x.n === n); if (v) v.dmg += e.dmg; else liste.push({ n, dmg: e.dmg }); } else rest += e.dmg; }
    liste.sort((a, b) => b.dmg - a.dmg);
    const top = liste.slice(0, 9); rest += liste.slice(9).reduce((s, x) => s + x.dmg, 0);
    if (rest > 0) top.push({ n: 'Sonstiges (Ausrüstung, Verbrauchsgüter)', dmg: rest });
    top.sort((a, b) => (a.n.startsWith('Sonstiges') ? 1 : 0) - (b.n.startsWith('Sonstiges') ? 1 : 0) || b.dmg - a.dmg);
    const max = top.length ? top[0].dmg : 1;
    box.textContent = '';
    for (const x of top) {
      const z = el('div', 'sim-az'); const l = el('div', 'sim-al');
      l.append(el('span', '', x.n), el('b', '', zahl(x.dmg / sek) + ' · ' + zahl(x.dmg / ges * 100, 1) + ' %'));
      const b = el('div', 'sim-ab'); const f = el('i'); f.style.width = Math.max(1, x.dmg / max * 100) + '%'; b.append(f);
      z.append(l, b); box.append(z);
    }
  }
  function zeigeVerlauf() {
    const box = $('#sim-verlauf'); box.textContent = '';
    if (verlauf.length < 2) { box.append(el('div', 'sim-leer', 'Ändere ein Talent oder ein Teil – hier siehst du dann, was es gebracht hat.')); return; }
    for (const v of verlauf) {
      const z = el('div', 'sim-vz'); z.append(el('span', '', v.text));
      const r = el('b', v.diff == null ? '' : Math.abs(v.diff) < 1.5 ? 'gleich' : v.diff > 0 ? 'plus' : 'minus', v.diff == null ? zahl(v.dps) : (Math.abs(v.diff) < 1.5 ? '≈ 0' : (v.diff > 0 ? '+' : '−') + zahl(Math.abs(v.diff))));
      z.append(r); box.append(z);
    }
  }
  function zeigeWerte() {
    const box = $('#sim-werte'); box.textContent = '';
    const w = lauf && lauf.werte; if (!w) return;
    const s = w.s, p = w.ps, zeilen = [];
    const K = SD.classes[st.kl];
    // Die Art der Werte richtet sich nach der Spielweise, wo eine Klasse beides kann (Schamane: Zauber oder Nahkampf).
    const art = K.rot[FQK.rotation(K, st.kl, st, SD.items)].art || K.art;
    const schulen = K.schulen || (st.kl === 'warlock' ? [['Schatten', 11], ['Feuer', 7]] : [['Feuer', 7], ['Frost', 8]]);
    if (art === 'zauber') {
      const zusatz = schulen.filter(x => s[x[1]]).length ? ' (' + schulen.map(x => x[0] + ' ' + zahl(s[5] + (s[x[1]] || 0))).join(', ') + ')' : '';
      zeilen.push(['Zaubermacht', zahl(s[5]) + zusatz]);
      zeilen.push(['Kritische Treffer', zahl(p[15], 1) + ' %']);
      zeilen.push(['Trefferchance', '+' + zahl(p[13], 1) + ' %', p[13] >= 16.95 ? 'Maximum erreicht – mehr bringt nichts' : 'Maximum gegen Bosse: 17 %']);
      zeilen.push(['Tempo', '+' + zahl(p[22] || 0, 1) + ' %']);
      zeilen.push(['Intelligenz', zahl(s[3])]); zeilen.push(['Mana', zahl(s[30])]);
    } else if (art === 'fern') {
      zeilen.push(['Distanzangriffskraft', zahl(s[15])]);
      zeilen.push(['Kritische Treffer', zahl(p[25], 1) + ' %']);
      zeilen.push(['Trefferchance', '+' + zahl(p[24], 1) + ' %', p[24] >= 7.95 ? 'Schüsse verfehlen nicht mehr' : 'Schüsse brauchen 8 %']);
      zeilen.push(['Tempo', '+' + zahl(p[21] || 0, 1) + ' %']);
      zeilen.push(['Beweglichkeit', zahl(s[1])]);
      zeilen.push(['Angriffskraft im Nahkampf', zahl(s[14])]);
      zeilen.push(['Mana', zahl(s[30])]);
    } else {
      zeilen.push(['Angriffskraft', zahl(s[14])]);
      zeilen.push(['Kritische Treffer', zahl(p[14], 1) + ' %', w.cap && w.cap.delta > 0 ? 'über dem Krit-Maximum der weißen Treffer' : '']);
      const zwei = SD.items[st.gear[15][0]] && !(SD.items[st.gear[14][0]] && SD.items[st.gear[14][0]].h === 4);
      zeilen.push(['Trefferchance', '+' + zahl(p[12], 1) + ' %', p[12] >= 7.95 ? 'Spezialangriffe verfehlen nicht mehr' + (zwei ? ' · weiße Treffer profitieren weiter' : '') : 'Spezialangriffe brauchen 8 %']);
      zeilen.push(['Waffenkunde', '+' + zahl(p[27] || 0, 1) + ' %', 'weniger Ausweichen des Bosses']);
      zeilen.push(['Tempo', '+' + zahl(p[20] || 0, 1) + ' %']);
      zeilen.push(['Stärke / Beweglichkeit', zahl(s[0]) + ' / ' + zahl(s[1])]);
      if (art === 'hybrid') {
        // Paladin und Verstaerkungs-Schamane schlagen zu und zaubern: Zauberwerte dazu.
        const zusatz = schulen.filter(x => s[x[1]]).length ? ' (' + schulen.filter(x => s[x[1]]).map(x => x[0] + ' ' + zahl(s[5] + s[x[1]])).join(', ') + ')' : '';
        zeilen.push(['Zaubermacht', zahl(s[5]) + zusatz]);
        zeilen.push(['Zauberkrit', zahl(p[15], 1) + ' %']);
        zeilen.push(['Mana', zahl(s[30])]);
      }
    }
    for (const [a, b, c] of zeilen) { const z = el('div', 'sim-wz'); z.append(el('span', '', a), el('b', '', b)); if (c) z.append(el('small', '', c)); box.append(z); }
  }

  /* ---------- Anzeige: Talente ---------- */
  function baueTalente() {
    const K = SD.classes[st.kl], box = $('#sim-trees'); box.textContent = '';
    K.trees.forEach((T, b) => {
      const tr = el('div', 'sim-tr'); tr.style.setProperty('--t', T.f);
      const kopf = el('div', 'sim-th'); kopf.append(el('span', '', T.n), el('b', '', '0')); tr.append(kopf);
      const g = el('div', 'sim-grid');
      T.t.forEach((x, i) => {
        const k = el('button', 'sim-t'); k.type = 'button'; k.style.gridRow = x.r + 1; k.style.gridColumn = x.c + 1; k.dataset.b = b; k.dataset.i = i;
        const im = el('img'); im.alt = ''; im.src = SD.icons[x.ic] || ''; im.draggable = false;
        k.append(im, el('span', 'sim-tp', '0/' + x.m)); k.setAttribute('aria-label', x.n);
        g.append(k);
      });
      tr.append(g); box.append(tr);
    });
    zeigeTalente();
  }
  function zeigeTalente() {
    const K = SD.classes[st.kl], frei = FQK.PUNKTE - FQK.vergeben(st.pts);
    document.querySelectorAll('#sim-trees .sim-tr').forEach((tr, b) => {
      $('.sim-th b', tr).textContent = FQK.summe(st.pts[b]);
      tr.querySelectorAll('.sim-t').forEach(k => {
        const i = +k.dataset.i, x = K.trees[b].t[i], p = st.pts[b][i];
        $('.sim-tp', k).textContent = p + '/' + x.m;
        k.classList.toggle('voll', p >= x.m); k.classList.toggle('hat', p > 0 && p < x.m);
        k.classList.toggle('zu', p === 0 && !FQK.kannPlus(K, st.pts, b, i));
        k.title = x.n + ' ' + p + '/' + x.m + (x.p != null ? ' · braucht ' + K.trees[b].t[x.p].n : '');
      });
    });
    $('#sim-frei').textContent = frei;
    $('#sim-split').textContent = st.pts.map(a => FQK.summe(a)).join(' / ');
  }
  function talentKlick(k, minus) {
    const K = SD.classes[st.kl], b = +k.dataset.b, i = +k.dataset.i, x = K.trees[b].t[i];
    if (minus) { if (!FQK.kannMinus(K, st.pts, b, i)) { wackel(k); hinweisMinus(x, b, i); return; } st.pts[b][i]--; }
    else { if (!FQK.kannPlus(K, st.pts, b, i)) { wackel(k); hinweis(x, b, i); return; } st.pts[b][i]++; }
    st.build = ''; $('#sim-build').value = '';
    zeigeTalente(); zeigeInfo(x, b, i);
    rechne('Talent: ' + x.n + ' ' + st.pts[b][i] + '/' + x.m);
  }
  function wackel(k) { k.classList.remove('wackel'); void k.offsetWidth; k.classList.add('wackel'); }
  function zeigeInfo(x, b, i) { $('#sim-tinfo').textContent = x.n + ' · ' + st.pts[b][i] + '/' + x.m; }
  function hinweis(x, b, i) {
    const K = SD.classes[st.kl]; let t = x.n + ': ';
    if (st.pts[b][i] >= x.m) t += 'schon voll.';
    else if (FQK.vergeben(st.pts) >= FQK.PUNKTE) t += 'alle 51 Punkte sind vergeben – nimm erst woanders einen Punkt weg.';
    else if (FQK.summe(st.pts[b]) < 5 * x.r) t += 'braucht ' + (5 * x.r) + ' Punkte in ' + K.trees[b].n + '.';
    else if (x.p != null) t += 'braucht zuerst ' + K.trees[b].t[x.p].n + ' (voll).';
    $('#sim-tinfo').textContent = t;
  }

  function hinweisMinus(x, b, i) {
    const K = SD.classes[st.kl]; let t = x.n + ': ';
    if (st.pts[b][i] <= 0) t += 'hier ist kein Punkt gesetzt.';
    else { const dep = K.trees[b].t.find((y, j) => y.p === i && st.pts[b][j] > 0); t += dep ? 'wird für ' + dep.n + ' gebraucht – nimm dort zuerst den Punkt weg.' : 'die Talente weiter unten brauchen diese Punkte – nimm zuerst unten einen Punkt weg.'; }
    $('#sim-tinfo').textContent = t;
  }
  /* ---------- Anzeige: Ausruestung ---------- */
  // Paladin und Schamane tragen im letzten Platz ein Relikt (Buchband, Totem) statt einer Distanzwaffe.
  function platzName(slot) { return slot === 16 && SD.classes[st.kl].oh === 'schild' ? 'Relikt' : SLOTS[slot][0]; }
  function slotErlaubt(slot, e) {
    const K = SD.classes[st.kl]; if (!(e.k & K.bit) || e.t !== SLOTS[slot][1]) return false;
    if (slot === 14) return e.h === 1 || e.h === 2 || e.h === 4;
    if (slot === 15) return K.oh === 'neben' ? e.w === 5 : K.oh === 'schild' ? (e.w === 5 || e.w === 7) : (e.h === 2 || e.h === 3);
    return true;
  }
  function itemZeile(e) {
    const t = [];
    if ((e.t === 13 || e.t === 14) && e.d) t.push(zahl(e.d, 1) + ' Schaden/Sek. · Tempo ' + zahl(e.sp, 1));
    if (e.s) t.push(e.s);
    if (e.fx) t.push('Effekt');
    return t.join(' · ');
  }
  function itemTyp(e) { if (e.t === 13) return (SD.txt.HT[e.h] || '') + ' · ' + (SD.txt.WT[e.w] || ''); if (e.t === 14) return SD.txt.RT[e.r] || ''; return ''; }
  function bild(e) { const s = el('span', 'sim-ic'); s.style.setProperty('--q', QF[e ? e.q : 1] || '#555'); if (e && e.ic) { const im = el('img'); im.alt = ''; im.loading = 'lazy'; im.src = 'items/' + e.ic + '.jpg'; im.onerror = () => im.remove(); s.append(im); } return s; }
  function zeigeGear() {
    const box = $('#sim-gear'); box.textContent = '';
    const mh = SD.items[st.gear[14][0]], zweihand = mh && mh.h === 4;
    SLOTS.forEach((_, slot) => {
      const name = platzName(slot);
      const [id, en] = st.gear[slot], e = SD.items[id];
      const k = el('button', 'sim-g'); k.type = 'button'; k.dataset.slot = slot;
      const tx = el('span', 'sim-gx'); tx.append(el('small', '', name));
      if (slot === 15 && zweihand) { k.disabled = true; tx.append(el('b', 'leer', 'frei – Zweihandwaffe angelegt')); k.append(bild(null), tx); box.append(k); return; }
      const nm = el('b', e ? '' : 'leer', e ? e.n : 'leer – antippen zum Auswählen'); if (e) nm.style.color = QF[e.q] || '';
      tx.append(nm);
      if (e) { const z = itemZeile(e); const vz = [st.gear[slot][2] ? 'mit Zufallsverzauberung' : '', st.ench && en && SD.ench[en] ? 'Verzauberung' : ''].filter(Boolean).join(' · '); tx.append(el('i', '', [z, vz].filter(Boolean).join(' · '))); }
      k.append(bild(e), tx); box.append(k);
    });
  }
  let wahlSlot = -1;
  function oeffneWahl(slot) {
    wahlSlot = slot; const d = $('#sim-wahl');
    $('#sim-wtitel').textContent = platzName(slot) + ' auswählen';
    $('#sim-wsuche').value = ''; fuelleWahl(); d.showModal();
    if (!matchMedia('(max-width:760px)').matches) $('#sim-wsuche').focus();
  }
  function fuelleWahl() {
    const slot = wahlSlot, q = $('#sim-wsuche').value.trim().toLowerCase(), box = $('#sim-wliste'); box.textContent = '';
    const akt = st.gear[slot][0];
    let l = Object.entries(SD.items).filter(([, e]) => slotErlaubt(slot, e)).map(([id, e]) => [+id, e]);
    if (q) l = l.filter(([, e]) => e.n.toLowerCase().includes(q) || (e.s || '').toLowerCase().includes(q) || itemTyp(e).toLowerCase().includes(q));
    l.sort((a, b) => (b[1].l - a[1].l) || (b[1].q - a[1].q) || a[1].n.localeCompare(b[1].n));
    $('#sim-wzahl').textContent = l.length + ' Gegenstände' + (l.length > 120 ? ' · die 120 besten werden gezeigt, tippe zum Suchen' : '');
    const leer = el('button', 'sim-w'); leer.type = 'button'; leer.dataset.id = 0; leer.append(bild(null)); const lt = el('span', 'sim-gx'); lt.append(el('b', 'leer', 'Nichts anlegen')); leer.append(lt); box.append(leer);
    for (const [id, e] of l.slice(0, 120)) {
      const k = el('button', 'sim-w' + (id === akt ? ' an' : '')); k.type = 'button'; k.dataset.id = id;
      const tx = el('span', 'sim-gx'); const nm = el('b', '', e.n); nm.style.color = QF[e.q] || ''; tx.append(nm);
      const typ = itemTyp(e); tx.append(el('i', '', [typ, itemZeile(e)].filter(Boolean).join(' · ')));
      k.append(bild(e), tx, el('em', '', 'Stufe ' + e.l)); box.append(k);
    }
  }
  function waehle(id) {
    const slot = wahlSlot, alt = SD.items[st.gear[slot][0]], neu = SD.items[id];
    st.gear[slot][0] = id;
    if (slot === 14 && neu && neu.h === 4) st.gear[15][0] = 0;
    st.gearSet = ''; $('#sim-gset').value = '';
    $('#sim-wahl').close(); zeigeGear();
    rechne(platzName(slot) + ': ' + (neu ? neu.n : 'leer') + (alt && neu ? ' statt ' + alt.n : ''));
  }

  /* ---------- Bedienleiste ---------- */
  function baueLeiste() {
    const K = SD.classes[st.kl];
    const kb = $('#sim-klassen'); kb.textContent = '';
    for (const [id, c] of Object.entries(SD.classes)) { const b = el('button', 'sim-kl' + (id === st.kl ? ' an' : ''), c.name); b.type = 'button'; b.dataset.kl = id; b.style.setProperty('--k', c.farbe); kb.append(b); }
    kb.append(el('span', 'sim-bald', 'Heiler folgen'));
    const fuelle = (sel, liste, wert, leerText) => { sel.textContent = ''; if (leerText) { const o = el('option', '', leerText); o.value = ''; sel.append(o); } for (const [v, t] of liste) { const o = el('option', '', t); o.value = v; sel.append(o); } sel.value = wert; };
    fuelle($('#sim-build'), K.builds.map(b => [b.id, b.n]), st.build || '', 'Eigene Verteilung');
    fuelle($('#sim-gset'), Object.entries(K.gear).map(([k, g]) => [k, g.n]), st.gearSet || '', 'Eigene Auswahl');
    fuelle($('#sim-rotw'), [['auto', 'Automatisch passend']].concat(Object.entries(K.rot).map(([k, r]) => [k, r.n])), st.rot);
    const ob = $('#sim-optk'); ob.textContent = '';
    for (const d of (K.opt || [])) {
      const z = el('div', 'sim-zeile'); z.append(el('span', '', d.n)); const sel = el('select'); sel.dataset.opt = d.k; sel.setAttribute('aria-label', d.n);
      fuelle(sel, d.w, st.opt[d.k]); z.append(sel); ob.append(z);
      if (d.h) ob.append(el('p', 'sim-hinw', d.h));
    }
    $('#sim-dauer').value = st.dauer; $('#sim-dauerz').textContent = st.dauer + ' Sek.';
    $('#sim-buffs').checked = st.buffs; $('#sim-cons').checked = st.cons; $('#sim-ench').checked = st.ench;
    const bb = $('#sim-bonus'); bb.textContent = '';
    for (const [name, , idx] of K.bonus) {
      const l = el('label', 'sim-bf'); l.append(el('span', '', name)); const i = el('input'); i.type = 'number'; i.inputMode = 'decimal'; i.step = 'any'; i.placeholder = '0'; i.dataset.idx = idx; if (st.bonus[idx]) i.value = st.bonus[idx];
      l.append(i); bb.append(l);
    }
  }
  function alles() { baueLeiste(); baueTalente(); zeigeGear(); $('#sim-tinfo').textContent = 'Tippe auf ein Talent, um einen Punkt zu setzen.'; }

  function binde() {
    $('#sim-klassen').addEventListener('click', ev => { const b = ev.target.closest('[data-kl]'); if (!b || b.dataset.kl === st.kl) return; st = FQK.start(SD, b.dataset.kl); vorher = basis = null; verlauf = []; lauf = null; zeigeBasis(); alles(); rechne(''); });
    const tb = $('#sim-trees');
    tb.addEventListener('click', ev => { const k = ev.target.closest('.sim-t'); if (k) talentKlick(k, minusModus || ev.shiftKey); });
    tb.addEventListener('contextmenu', ev => { const k = ev.target.closest('.sim-t'); if (k) { ev.preventDefault(); talentKlick(k, true); } });
    tb.addEventListener('mouseover', ev => { const k = ev.target.closest('.sim-t'); if (k) { const K = SD.classes[st.kl], b = +k.dataset.b, i = +k.dataset.i; zeigeInfo(K.trees[b].t[i], b, i); } });
    $('#sim-minus').addEventListener('click', ev => { minusModus = !minusModus; ev.currentTarget.classList.toggle('an', minusModus); ev.currentTarget.textContent = minusModus ? 'Punkte abziehen: an' : 'Punkte abziehen'; $('#sim-trees').classList.toggle('minus', minusModus); });
    $('#sim-leeren').addEventListener('click', () => { st.pts = FQK.leer(SD.classes[st.kl]); st.build = ''; $('#sim-build').value = ''; zeigeTalente(); rechne('Alle Talente entfernt'); });
    $('#sim-build').addEventListener('change', ev => {
      const K = SD.classes[st.kl], b = K.builds.find(x => x.id === ev.target.value); if (!b) return;
      const vorherR = K.rot[FQK.rotation(K, st.kl, st, SD.items)];
      st.build = b.id; st.pts = FQK.ausText(K, b.t); st.opt = FQK.optStart(K, b); st.rot = b.r || 'auto';
      $('#sim-rotw').value = st.rot; document.querySelectorAll('#sim-optk select').forEach(sel => { sel.value = st.opt[sel.dataset.opt]; });
      // Wechselt die Vorlage zwischen Zaubern und Nahkampf (Schamane), kommt die passende Ausruestung gleich mit –
      // sonst stuende ein Nahkaempfer in Zauberausruestung da.
      const nachherR = K.rot[FQK.rotation(K, st.kl, st, SD.items)]; let mitGear = false;
      // Unveraenderte Vorlagen-Ausruestung passt sich der Skillung an; eine eigene Auswahl bleibt liegen.
      if (K.gear[b.g] && st.gearSet !== b.g && (st.gearSet || (nachherR.gw && vorherR.gw !== nachherR.gw))) { st.gearSet = b.g; st.gear = K.gear[b.g].g.map(x => x.slice()); $('#sim-gset').value = b.g; zeigeGear(); mitGear = true; }
      // Schurke: Braucht die Vorlage Dolche (Meucheln, Verstuemmeln) und es sind keine angelegt – oder umgekehrt –,
      // kommt die Ausruestung der Vorlage mit. Sonst stuende Verstuemmeln mit einem Schwert in der Waffenhand da.
      if (!mitGear && st.kl === 'rogue' && K.gear[b.g]) {
        const dolche = g => [14, 15].map(i => { const it = g[i] && SD.items[g[i][0]]; return it && it.w === 2 ? 1 : 0; }).join('');
        if (dolche(st.gear) !== dolche(K.gear[b.g].g)) { st.gearSet = b.g; st.gear = K.gear[b.g].g.map(x => x.slice()); $('#sim-gset').value = b.g; zeigeGear(); mitGear = true; }
      }
      zeigeTalente(); rechne((mitGear ? 'Talente und Ausrüstung: ' : 'Talente: ') + b.n);
    });
    $('#sim-optk').addEventListener('change', ev => { const sel = ev.target; if (!sel.dataset.opt) return; st.opt[sel.dataset.opt] = sel.value; rechne(sel.parentNode.firstChild.textContent + ': ' + sel.options[sel.selectedIndex].textContent); });
    $('#sim-gset').addEventListener('change', ev => { const g = SD.classes[st.kl].gear[ev.target.value]; if (!g) return; st.gearSet = ev.target.value; st.gear = g.g.map(x => x.slice()); zeigeGear(); rechne('Ausrüstung: ' + g.n); });
    $('#sim-rotw').addEventListener('change', ev => { st.rot = ev.target.value; rechne('Spielweise geändert'); });
    $('#sim-dauer').addEventListener('input', ev => { $('#sim-dauerz').textContent = ev.target.value + ' Sek.'; });
    $('#sim-dauer').addEventListener('change', ev => { st.dauer = +ev.target.value; rechne('Kampfdauer ' + st.dauer + ' Sek.'); });
    for (const [id, feld, an, aus] of [['sim-buffs', 'buffs', 'Buffs an', 'Buffs aus'], ['sim-cons', 'cons', 'Tränke und Essen an', 'Tränke und Essen aus'], ['sim-ench', 'ench', 'Verzauberungen an', 'Verzauberungen aus']])
      $('#' + id).addEventListener('change', ev => { st[feld] = ev.target.checked; if (feld === 'ench') zeigeGear(); rechne(ev.target.checked ? an : aus); });
    let bt = 0;
    $('#sim-bonus').addEventListener('input', ev => { const i = ev.target; if (!i.dataset.idx) return; st.bonus[+i.dataset.idx] = parseFloat(String(i.value).replace(',', '.')) || 0; clearTimeout(bt); const name = i.parentNode.firstChild.textContent; bt = setTimeout(() => rechne('Eigener Wert: ' + name), 500); });
    $('#sim-gear').addEventListener('click', ev => { const k = ev.target.closest('.sim-g'); if (k && !k.disabled) oeffneWahl(+k.dataset.slot); });
    $('#sim-wsuche').addEventListener('input', fuelleWahl);
    $('#sim-wliste').addEventListener('click', ev => { const k = ev.target.closest('.sim-w'); if (k) waehle(+k.dataset.id); });
    $('#sim-wzu').addEventListener('click', () => $('#sim-wahl').close());
    $('#sim-wahl').addEventListener('click', ev => { if (ev.target === ev.currentTarget) ev.currentTarget.close(); });
    $('#sim-merken').addEventListener('click', () => { if (basis) basis = null; else if (lauf && lauf.n >= 300) basis = { dps: lauf.sum / lauf.n, se: fehlerbreite(lauf), n: lauf.n }; zeigeBasis(); zeigeErgebnis(); });
    $('#sim-link').addEventListener('click', ev => {
      const url = location.origin + location.pathname + alsHash(), k = ev.currentTarget, alt = k.textContent;
      const fertig = () => { k.textContent = 'Link kopiert ✓'; setTimeout(() => { k.textContent = alt; }, 1800); };
      const ersatz = () => { try { history.replaceState(null, '', alsHash()); } catch (e) { } k.textContent = 'Link steht oben in der Adresszeile'; setTimeout(() => { k.textContent = alt; }, 2600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(fertig, ersatz); else ersatz();
    });
  }
  function zeigeBasis() { const k = $('#sim-merken'); k.classList.toggle('an', !!basis); k.textContent = basis ? 'Gemerkt: ' + zahl(basis.dps) + ' DPS ✕' : 'Diesen Stand merken'; }

  /* ---------- Start ---------- */
  st = ausHash() || FQK.start(SD, 'mage');
  binde(); alles(); zeigeBasis(); zeigeVerlauf();
  $('#sim-stand').textContent = SD.stand;
  ladeKern();
})();
