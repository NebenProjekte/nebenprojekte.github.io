/* Forever Questlog – DPS-Simulator, Kern ohne Oberflaeche: Talentregeln und Anfrage an den Rechenkern.
   Laeuft im Browser (globales FQK) und in Node (module.exports) fuer die Pruefungen. */
(function (root) {
  'use strict';
  const PUNKTE = 51;
  const ZIEL = { level: 63, stats: (() => { const a = new Array(40).fill(0); a[27] = 3731; a[14] = 320; return a; })(), mobType: 'MobTypeUnknown', swingSpeed: 2, minBaseDamage: 2601, parryHaste: true, canCrush: true, damageSpread: 0.5 };

  function leer(K) { return K.trees.map(t => t.t.map(() => 0)); }
  function ausText(K, txt) {
    const teile = String(txt || '').split('-');
    return K.trees.map((t, i) => t.t.map((x, j) => Math.min(x.m, +((teile[i] || '')[j] || 0) || 0)));
  }
  function alsText(pts) { return pts.map(a => a.join('').replace(/0+$/, '')).join('-').replace(/-+$/, ''); }
  const summe = a => a.reduce((s, x) => s + x, 0);
  function vergeben(pts) { return pts.reduce((s, a) => s + summe(a), 0); }
  function inReihenDavor(K, pts, b, reihe) { let s = 0; K.trees[b].t.forEach((x, j) => { if (x.r < reihe) s += pts[b][j]; }); return s; }
  function kannPlus(K, pts, b, i) {
    const x = K.trees[b].t[i];
    if (pts[b][i] >= x.m) return false;
    if (vergeben(pts) >= PUNKTE) return false;
    if (summe(pts[b]) < 5 * x.r) return false;
    if (x.p != null && pts[b][x.p] < K.trees[b].t[x.p].m) return false;
    return true;
  }
  function gueltig(K, pts) {
    if (vergeben(pts) > PUNKTE) return false;
    for (let b = 0; b < K.trees.length; b++) {
      const T = K.trees[b].t;
      for (let j = 0; j < T.length; j++) {
        if (!pts[b][j]) continue;
        if (pts[b][j] > T[j].m) return false;
        if (inReihenDavor(K, pts, b, T[j].r) < 5 * T[j].r) return false;
        if (T[j].p != null && pts[b][T[j].p] < T[T[j].p].m) return false;
      }
    }
    return true;
  }
  function kannMinus(K, pts, b, i) {
    if (pts[b][i] <= 0) return false;
    const k = pts.map(a => a.slice()); k[b][i]--;
    return gueltig(K, k);
  }

  // Welche Spielweise (Rotation) passt zu Talenten und Waffen?
  function rotation(K, kl, st, items) {
    if (st.rot && st.rot !== 'auto' && K.rot[st.rot]) return st.rot;
    const p = st.pts.map(summe);
    if (kl === 'mage') {
      if (p[0] >= 30) return 'arkan';
      if (p[2] >= 30) return 'frost';
      if (p[1] >= 20 && p[2] >= 15) return 'ffb';
      return 'feuer';
    }
    if (kl === 'hunter') return st.pts[0][10] > 0 ? 'falke' : 'turm';          // Talent "Falke beschwoeren"
    if (kl === 'warlock') {
      if (st.pts[0][16] > 0) return 'wrack';                                    // Zermuerben
      if (st.pts[1][13] > 0) return st.pts[2][1] > 0 ? 'demoschatten' : 'demofeuer'; // Daemonisches Brandmal; mit Verb. Schattenblitz = Schatten
      if (st.pts[2][10] > 0 || p[2] >= 31) return 'destro';                     // Feuersbrunst
      return 'smruin';
    }
    if (kl === 'paladin') {
      if (p[1] > p[0] && p[1] > p[2]) return 'prot';                             // die meisten Punkte in Schutz
      return st.pts[K.hsT[0]][K.hsT[1]] > 0 ? 'hs' : 'uw';                       // Talent "Heiliger Schock"
    }
    if (kl === 'priest') return 'schatten';
    if (kl === 'druid') return p[0] > p[1] ? 'bal' : 'cat';                       // Baer nur ueber Vorlage oder Auswahl
    if (kl === 'rogue') {
      const w = items[st.gear[14][0]];                                            // Meucheln braucht einen Dolch; Verstuemmeln und Blutsturz gehen vor
      return (w && w.w === 2 && !(st.pts[K.mutT[0]][K.mutT[1]] > 0) && !(st.pts[K.hemT[0]][K.hemT[1]] > 0)) ? 'bs' : (K.sndT && st.pts[K.sndT[0]][K.sndT[1]] === 3 && K.rot.snd) ? 'snd' : 'std';   // Verb. Zerhaeckseln 3/3 = mit Zerhaeckseln
    }
    if (kl === 'warrior' && p[2] > p[0] && p[2] > p[1]) return 'prot';
    if (kl === 'shaman') return p[1] > p[0] ? 'enh' : 'ele';                      // mehr Punkte in Verstaerkung als in Elementar
    const mh = items[st.gear[14][0]];
    const zweihand = mh && mh.h === 4;
    const toedlich = st.pts[0][st.pts[0].length - 1] > 0;
    if (toedlich) return 'arms';
    return zweihand ? 'fury2h' : 'fury';
  }

  // Einstellungen der Klasse (Begleiter, Daemon): Vorgabe der Klasse, darueber die Wahl des Spielers.
  // Manche Klassen (Schamane) haben je Spielweise eine eigene Spezialisierung im Rechenkern: dann stehen
  // Einstellungen (o), Umfeld (b), Verbrauchsgueter (k) und Kennung (s) an der Spielweise.
  function basisOpt(K, R) { return (R && R.o) || (K.proto[K.spec] && K.proto[K.spec].options.classOptions) || {}; }
  function optionen(K, st, R) {
    const basis = basisOpt(K, R), o = Object.assign({}, basis);
    for (const d of (K.opt || [])) { const v = st.opt && st.opt[d.k]; if (v != null && d.w.some(x => x[0] === v)) o[d.k] = v; }
    return o;
  }

  function anfrage(SD, st, iter, seed) {
    const K = SD.classes[st.kl], I = SD.items;
    const eq = { items: st.gear.map(([id, en, suf]) => { if (!id) return {}; const o = { id }; if (st.ench && en) o.enchant = en; if (suf) o.randomSuffix = suf; return o; }) };   // suf = Zufallsverzauberung eines Vorlagen-Teils
    const R = K.rot[rotation(K, st.kl, st, I)];
    let cons = {};
    if (st.cons) {
      cons = JSON.parse(JSON.stringify(R.k || K.cons));
      if (R.c) Object.assign(cons, JSON.parse(JSON.stringify(R.c)));
      const mh = I[st.gear[14][0]], oh = I[st.gear[15][0]];
      const ohWaffe = oh && oh.t === 13 && oh.w !== 7 && oh.w !== 5 && !(mh && mh.h === 4);
      if (st.kl === 'warrior') {
        const stein = w => (w && (w.w === 4 || w.w === 3 || w.w === 8)) ? K.stein.stumpf : K.stein.scharf;
        if (mh) cons.mhImbueId = stein(mh); else delete cons.mhImbueId;
        if (ohWaffe) cons.ohImbueId = stein(oh); else delete cons.ohImbueId;
      } else {
        if (!mh) { delete cons.mhImbueId; delete cons.mhWeaponImbueId; }
        if (!ohWaffe) { delete cons.ohImbueId; delete cons.ohWeaponImbueId; }
      }
    }
    const U = R.b || K;
    const spieler = Object.assign({}, K.proto, R.p || {}, {
      equipment: eq, consumables: cons, buffs: st.buffs ? U.buffs : {},
      talentsString: alsText(st.pts), rotation: R.a
    });
    if (R.s && R.s !== K.spec) delete spieler[K.spec];                            // nur eine Spezialisierung je Spieler
    // so = fertige Einstellungen der Spezialisierung (Druide: nicht unter classOptions)
    spieler[R.s || K.spec] = { options: R.so ? Object.assign({}, R.so) : { classOptions: optionen(K, st, R) } };
    const bonus = new Array(40).fill(0); let hat = false;
    for (const [, , idx, faktor] of K.bonus) { const v = +(st.bonus && st.bonus[idx]) || 0; if (v) { bonus[idx] = v * (faktor || 1); hat = true; } }
    if (hat) spieler.bonusStats = { stats: bonus };
    const raid = { parties: [{ players: [spieler], buffs: st.buffs ? U.party : {} }], buffs: st.buffs ? U.raid : {}, debuffs: st.buffs ? U.debuffs : {} };
    if (R.tank) raid.tanks = [{ type: 'Player', index: 0 }];                      // der Boss schlaegt auf den Spieler
    return {
      raid,
      encounter: { duration: st.dauer || 180, durationVariation: 5, executeProportion20: 0.2, executeProportion35: 0.35, targets: [ZIEL] },
      simOptions: { iterations: iter, randomSeed: seed }, type: 'SimTypeIndividual'
    };
  }

  function optStart(K, b) {
    const o = {}, basis = basisOpt(K, null);
    for (const d of (K.opt || [])) o[d.k] = (b && b.o && b.o[d.k] != null) ? b.o[d.k] : basis[d.k];
    return o;
  }
  function start(SD, kl, buildId) {
    const K = SD.classes[kl], b = K.builds.find(x => x.id === buildId) || K.builds[0];
    return { kl, build: b.id, pts: ausText(K, b.t), gear: K.gear[b.g].g.map(x => x.slice()), gearSet: b.g, rot: b.r || 'auto', opt: optStart(K, b), bonus: {}, dauer: 180, buffs: true, cons: true, ench: true };
  }

  const FQK = { PUNKTE, ZIEL, leer, ausText, alsText, vergeben, kannPlus, kannMinus, gueltig, rotation, optionen, optStart, anfrage, start, summe };
  if (typeof module !== 'undefined' && module.exports) module.exports = FQK; else root.FQK = FQK;
})(typeof self !== 'undefined' ? self : this);
