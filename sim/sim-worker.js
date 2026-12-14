/* Forever Questlog – DPS-Simulator, Rechen-Worker.
   Rechenkern: WoWSims Forever (MIT-Lizenz), https://github.com/wowsims/forever – siehe LIZENZEN.txt */
importScripts('wasm_exec.js');
let bereit = null;
function start(mod) {
  bereit = new Promise((ok, fehler) => {
    try {
      const go = new Go();
      self.fqlReady = () => ok();
      WebAssembly.instantiate(mod, go.importObject).then(inst => { go.run(inst); }, fehler);
    } catch (e) { fehler(e); }
  });
  return bereit;
}
function kurz(res) {
  // Nur das Noetige zurueckgeben: Mittelwert, Streuung, Schaden je Zauber.
  if (res.error) return { err: res.error.message || 'Fehler' };
  const d = res.raidMetrics.dps, n = (d.aggregatorData && d.aggregatorData.n) || res.iterationsDone || 0;
  const p = res.raidMetrics.parties[0].players[0], act = [];
  const sammle = (liste, tier) => {
    for (const a of liste || []) {
      let dmg = 0;
      for (const t of a.targets || []) dmg += t.damage || 0;
      if (dmg > 0) act.push(tier ? { id: a.id, dmg, tier } : { id: a.id, dmg });
    }
  };
  sammle(p.actions, '');
  // Begleiter und Daemonen zaehlen zum Schaden des Spielers; ihr Schaden wird unter ihrem Namen gefuehrt.
  for (const t of p.pets || []) sammle(t.actions, t.name || 'Begleiter');
  // Bedrohung und erlittener Schaden (fuer Tanks), als Summe ueber die Kaempfe
  const tps = ((p.threat && p.threat.avg) || 0) * n, dtps = ((p.dtps && p.dtps.avg) || 0) * n;
  return { n, sum: d.avg * n, sumSq: (d.aggregatorData && d.aggregatorData.sumSq) || 0, dauer: res.avgIterationDuration || 0, act, tps, dtps };
}
self.onmessage = async ev => {
  const m = ev.data;
  try {
    if (m.typ === 'init') { await start(m.mod); self.postMessage({ typ: 'bereit' }); return; }
    await bereit;
    if (m.typ === 'sim') {
      const res = JSON.parse(self.fqlRaidSim(m.req));
      self.postMessage({ typ: 'sim', gen: m.gen, ...kurz(res) });
    } else if (m.typ === 'werte') {
      const res = JSON.parse(self.fqlComputeStats(m.req));
      if (res.errorResult) { self.postMessage({ typ: 'werte', gen: m.gen, err: res.errorResult }); return; }
      const p = res.raidStats.parties[0].players[0];
      self.postMessage({ typ: 'werte', gen: m.gen, s: p.finalStats.stats, ps: p.finalStats.pseudoStats, cap: p.meleeCritCap || null, sets: p.sets || [] });
    }
  } catch (e) {
    self.postMessage({ typ: m.typ === 'init' ? 'fehler' : m.typ, gen: m.gen, err: String(e && e.message || e) });
  }
};
