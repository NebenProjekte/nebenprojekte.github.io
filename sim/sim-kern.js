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
    const mh = items[st.gear[14][0]];
    const zweihand = mh && mh.h === 4;
    const toedlich = st.pts[0][st.pts[0].length - 1] > 0;
    if (toedlich) return 'arms';
    return zweihand ? 'fury2h' : 'fury';
  }

  function anfrage(SD, st, iter, seed) {
    const K = SD.classes[st.kl], I = SD.items;
    const eq = { items: st.gear.map(([id, en]) => id ? (st.ench && en ? { id, enchant: en } : { id }) : {}) };
    let cons = {};
    if (st.cons) {
      cons = JSON.parse(JSON.stringify(K.cons));
      const mh = I[st.gear[14][0]], oh = I[st.gear[15][0]];
      if (st.kl === 'warrior') {
        const stein = w => (w && (w.w === 4 || w.w === 3 || w.w === 8)) ? K.stein.stumpf : K.stein.scharf;
        if (mh) cons.mhImbueId = stein(mh); else delete cons.mhImbueId;
        if (oh && oh.t === 13 && oh.w !== 7 && !(mh && mh.h === 4)) cons.ohImbueId = stein(oh); else delete cons.ohImbueId;
      } else if (!mh) { delete cons.mhImbueId; delete cons.mhWeaponImbueId; }
    }
    const spieler = Object.assign({}, K.proto, {
      equipment: eq, consumables: cons, buffs: st.buffs ? K.buffs : {},
      talentsString: alsText(st.pts), rotation: K.rot[rotation(K, st.kl, st, I)].a
    });
    const bonus = new Array(40).fill(0); let hat = false;
    for (const [, , idx, faktor] of K.bonus) { const v = +(st.bonus && st.bonus[idx]) || 0; if (v) { bonus[idx] = v * (faktor || 1); hat = true; } }
    if (hat) spieler.bonusStats = { stats: bonus };
    return {
      raid: { parties: [{ players: [spieler], buffs: st.buffs ? K.party : {} }], buffs: st.buffs ? K.raid : {}, debuffs: st.buffs ? K.debuffs : {} },
      encounter: { duration: st.dauer || 180, durationVariation: 5, executeProportion20: 0.2, executeProportion35: 0.35, targets: [ZIEL] },
      simOptions: { iterations: iter, randomSeed: seed }, type: 'SimTypeIndividual'
    };
  }

  function start(SD, kl, buildId) {
    const K = SD.classes[kl], b = K.builds.find(x => x.id === buildId) || K.builds[0];
    return { kl, build: b.id, pts: ausText(K, b.t), gear: K.gear[b.g].g.map(x => x.slice()), gearSet: b.g, rot: 'auto', bonus: {}, dauer: 180, buffs: true, cons: true, ench: true };
  }

  const FQK = { PUNKTE, ZIEL, leer, ausText, alsText, vergeben, kannPlus, kannMinus, gueltig, rotation, anfrage, start, summe };
  if (typeof module !== 'undefined' && module.exports) module.exports = FQK; else root.FQK = FQK;
})(typeof self !== 'undefined' ? self : this);
