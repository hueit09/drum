// 実際に出ている音を録って、1打ごとの「鳴っている長さ」を測る（-30dB まで）
const L = require('./lib');
const REC = () => {
  window.__rec = []; window.__st = []; window.__k = 0; window.__m = 0;
  const o = AudioBufferSourceNode.prototype.start, oo = OscillatorNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (w) { window.__st.push(w || 0); return o.apply(this, arguments); };
  OscillatorNode.prototype.start = function (w) { window.__st.push(w || 0); return oo.apply(this, arguments); };
  const oc = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (d) {
    const r = oc.apply(this, arguments);
    if (d && d === this.context.destination && !this.__tap) {
      const c = this.context;
      if (!c.__sp) { c.__sp = c.createScriptProcessor(1024, 1, 1); c.__sp.onaudioprocess = e => { if (!window.__on) { window.__k = 0; window.__m = 0; return; } const x = e.inputBuffer.getChannelData(0); const n = c.sampleRate / 1000; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > window.__m) window.__m = v; if (++window.__k >= n) { window.__rec.push(window.__m); window.__k -= n; window.__m = 0; } } }; oc.call(c.__sp, c.destination); }
      this.__tap = 1; oc.call(this, c.__sp);
    }
    return r;
  };
};
// 録った包絡（1ms ごとの最大値）から、打点と長さを出す。
// 長さ＝打点から、その音の山の -30dB を 5ms 続けて下回るまで（次の打点の手前で打ち切り）
function analyse(env, pulseMs) {
  const pk = Math.max(...env), on = [];
  for (let i = 1; i < env.length; i++) if (env[i] > pk * 0.3 && env[i - 1] <= pk * 0.3 && (!on.length || i - on[on.length - 1] > pulseMs * 0.6)) on.push(i);
  const out = [];
  for (let k = 0; k < Math.min(4, on.length); k++) {
    // 打点の手前の、音が出始めた所（子音など）まで戻る
    let a = on[k]; while (a > 0 && env[a - 1] > pk * 0.003 && on[k] - a < 150) a--;
    const lim = k + 1 < on.length ? on[k + 1] - 1 : Math.min(env.length, on[k] + pulseMs);
    let np = 0; for (let i = a; i < Math.min(lim, on[k] + 60); i++) np = Math.max(np, env[i]);
    let end = lim, run = 0;
    for (let i = on[k]; i < lim; i++) { if (env[i] < np * 0.0316) { if (++run >= 5) { end = i - 4; break; } } else run = 0; }
    out.push(end - on[k]);
  }
  return out;
}
(async () => {
  const o = await L.open({}); const p = o.page;
  await p.addInitScript(REC); await p.reload(); await L.start(p); await L.tab(p, 'met');
  const sounds = (process.argv[2] || 'click,beep,wood,cow,stick,drum,voice,voice2').split(',');
  const lens = (process.argv[3] || 'nat,32,16,t,8,4').split(',');
  const bpm = +(process.argv[4] || 120);
  await p.evaluate(v => { const r = document.getElementById('mRng'); r.value = v; r.dispatchEvent(new Event('input')); }, bpm);
  const q = 60000 / bpm, want = { nat: null, '32': q / 8, '16': q / 4, t: q / 3, '8': q / 2, '4': q };
  console.log(`${bpm} BPM・4/4・4分基準・刻みなし（1打 ${q.toFixed(0)}ms）  鳴っている長さ ms（-30dB まで）`);
  console.log('音'.padEnd(8) + lens.map(l => (l === 'nat' ? '自然' : l === 't' ? '3連' : l + '分') + '(' + (want[l] ? want[l].toFixed(0) : '-') + ')').map(s => s.padStart(11)).join(''));
  for (const s of sounds) {
    await p.click(`#mSnd [data-s="${s}"]`); await p.waitForTimeout(400);
    const row = [];
    for (const l of lens) {
      await p.click(`#mLen [data-v="${l}"]`);
      await p.evaluate(() => { window.__rec = []; window.__on = 1; });
      await p.click('#mGo'); await p.waitForTimeout(q * 4 + 700); await p.click('#mGo');
      await p.waitForTimeout(150);
      const env = await p.evaluate(() => { window.__on = 0; return window.__rec; });
      const d = analyse(env, q);
      row.push(d.length ? (Math.min(...d) === Math.max(...d) ? String(d[0]) : Math.min(...d) + '-' + Math.max(...d)) : '-');
    }
    console.log(s.padEnd(8) + row.map(x => x.padStart(11)).join(''));
  }
  console.log('errs', o.errs);
  await o.browser.close();
})();
