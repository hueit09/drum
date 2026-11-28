// 音価の検証：実際に出ている音を録り、音価の終わり（拍＋D）の 30ms 前にはまだ鳴っていて、
// 10ms 後には -30dB より下がっているかを、1打ずつ確かめる
const L = require('./lib');
let bad = 0; const say = (ok, m) => { if (!ok) bad++; console.log((ok ? 'ok ' : 'NG ') + m); };
const REC = () => {
  window.__bins = []; window.__rel = []; window.__chk = []; window.__on = 0; window.__st = []; window.__stop = 1e9;
  const dc = AudioNode.prototype.disconnect; AudioNode.prototype.disconnect = function () { if (this.context && this.context.currentTime) window.__stop = Math.min(window.__stop, this.context.currentTime); return dc.apply(this, arguments); };
  const so = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (w) { window.__st.push(w || 0); return so.apply(this, arguments); };
  const st = AudioParam.prototype.setTargetAtTime;
  AudioParam.prototype.setTargetAtTime = function (v, t, tc) { if (v === 0 && tc === 0.004) window.__rel.push(t + 0.012); if (v === 0 && tc === 0.006) window.__chk.push(t); return st.apply(this, arguments); };
  const oc = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (d) {
    const r = oc.apply(this, arguments);
    if (d && d === this.context.destination && !this.__tap) {
      const c = this.context;
      if (!c.__sp) {
        c.__sp = c.createScriptProcessor(1024, 1, 1);
        c.__sp.onaudioprocess = e => {
          if (!window.__on) return;
          const x = e.inputBuffer.getChannelData(0), sr = c.sampleRate, n = Math.round(sr / 1000);
          for (let i = 0; i < x.length; i += n) { let m = 0; for (let j = i; j < Math.min(i + n, x.length); j++) { const v = Math.abs(x[j]); if (v > m) m = v; } window.__bins.push([e.playbackTime + i / sr, m]); }
        };
        oc.call(c.__sp, c.destination);
      }
      this.__tap = 1; oc.call(this, c.__sp);
    }
    return r;
  };
};
(async () => {
  const o = await L.open({}); const p = o.page;
  await p.addInitScript(REC); await p.reload(); await L.start(p); await L.tab(p, 'met');
  const setBpm = v => p.evaluate(v => { const r = document.getElementById('mRng'); r.value = v; r.dispatchEvent(new Event('input')); }, v);
  const run = async ms => { await p.evaluate(() => { window.__bins = []; window.__rel = []; window.__chk = []; window.__st = []; window.__stop = 1e9; window.__on = 1; }); await p.click('#mGo'); await p.waitForTimeout(ms); await p.click('#mGo'); await p.waitForTimeout(200); return p.evaluate(() => { window.__on = 0; return { bins: window.__bins, rel: window.__rel, chk: window.__chk, st: window.__st, stop: window.__stop }; }); };
  // 録音の時刻ずれを、電子音の立ち上がりで測っておく
  await p.click('#mSnd [data-s="beep"]'); await p.click('#mLen [data-v="nat"]'); await setBpm(120); await p.waitForTimeout(300);
  let r = await run(2600);
  const pk0 = Math.max(...r.bins.map(b => b[1]));
  const ons = []; for (let i = 1; i < r.bins.length; i++) if (r.bins[i][1] > pk0 * 0.3 && r.bins[i - 1][1] <= pk0 * 0.3) ons.push(r.bins[i][0]);
  const sts = [...new Set(r.st.map(x => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
  const offs = ons.map(t => { let best = 9; for (const s of sts) if (Math.abs(t - s) < Math.abs(best)) best = t - s; return best; }).sort((a, b) => a - b);
  const C = offs[offs.length >> 1];
  console.log(`録音の時刻ずれ ${(C * 1000).toFixed(1)}ms（${ons.length} 打から）`);
  const at = (bins, t0, t1) => { let m = 0; for (const [t, v] of bins) if (t - C >= t0 && t - C <= t1 && v > m) m = v; return m; };
  // [BPM, 刻み, 分母, 基準, 高さ]。最後の2つは 6/8・付点4分=60 と、高さを変えたとき
  const QN = { h: 2, q: 1, dq: 1.5, e: 0.5 };
  let retried = 0;
  async function measure(D, pulse, snd, len) {
        r = await run(Math.max(1600, pulse * 6000) + 300);
        // 止めた時点より後に終わる音（止めたので途中で切れる）は数えない
        const ends = [...new Set(r.rel.map(x => Math.round(x * 10000) / 10000))].sort((a, b) => a - b).filter(E => E + 0.03 < r.stop);
        let n = 0, okOn = 0, okOff = 0, offN = 0;
        for (const E of ends) {
          const b0 = E - D; const pk = at(r.bins, b0, b0 + 0.06); if (!pk) continue;
          n++;
          // ボイスは、次の言葉が子音のぶん早く始まった所で前の言葉を切る。その手前まで鳴っていればよい
          const ch = r.chk.filter(c => c > b0 + 0.02).sort((x, y) => x - y)[0], Ee = ch !== undefined ? Math.min(E, ch) : E;
          // 声は「trip」の p の前のように、言葉の中に口を閉じた無音（30〜60ms）がある。声だけ確かめる幅を広げる
          const w0 = /voice/.test(snd) ? 0.07 : 0.032;
          if (at(r.bins, Ee - w0, Ee - 0.022) > pk * 0.0316) okOn++; else if (process.env.DBG) console.log('  on NG', snd, len, 'E', E.toFixed(3), 'Ee', Ee.toFixed(3), 'pk', pk.toFixed(3), 'v', at(r.bins, E - 0.032, E - 0.022).toFixed(4));
          const lead = /voice/.test(snd) ? 0.105 : 0;
          if (D <= pulse - lead - 0.025) { offN++; if (at(r.bins, E + 0.008, E + 0.018) < pk * 0.0316) okOff++; else if (process.env.DBG) console.log('  off NG', snd, len, 'E', E.toFixed(3), 'stop', r.stop.toFixed(3), 'pk', pk.toFixed(3), 'v', at(r.bins, E + 0.008, E + 0.018).toFixed(4), 'next', ends.find(x => x > E + 1e-4), '\n   ', r.bins.filter(b => b[0] - C > E - D - 0.03 && b[0] - C < E + 0.04).map(b => ((b[0] - C - E) * 1000).toFixed(0) + ':' + (b[1] / pk).toFixed(2)).join(' ')); }
        }
        return { pass: n >= 3 && okOn === n && okOff === offN, n, okOn, offN, okOff };
  }
  for (const [bpm, sub, den = 4, ref = 'q', pit = 0] of (process.env.CASES ? JSON.parse(process.env.CASES) : [[120, 1], [60, 1], [100, 2], [90, 3], [60, 1, 8, 'dq', 0], [80, 1, 4, 'q', 7], [80, 1, 4, 'q', -5]])) {
    await p.click('#mLen [data-v="nat"]');   // 高さを変えると試しに鳴るので、長く鳴らないよう先に「自然」へ
    await setBpm(bpm); await p.click(`#mSubSeg [data-s="${sub}"]`); await p.click(`#mDen [data-v="${den}"]`); await p.click(`#mRef [data-v="${ref}"]`);
    while (true) { const t = await p.textContent('#mPit'); const m = /([+−±])(\d+)/.exec(t); const v = m[1] === '−' ? -m[2] : +m[2]; if (v === pit) break; await p.click(v < pit ? '#mPUp' : '#mPDn'); }
    const q = 60 / bpm / QN[ref], pulse = q * (4 / den) / sub;
    await p.waitForTimeout(400);
    for (const snd of (process.env.SNDS ? process.env.SNDS.split(',') : ['click', 'beep', 'wood', 'cow', 'stick', 'drum', 'voice', 'voice2'])) {
      // 音を選ぶと試しに1つ鳴る。前の音価のままだと長く鳴って最初の打に重なるので、先に「自然」に戻す
      await p.click('#mLen [data-v="nat"]'); await p.click(`#mSnd [data-s="${snd}"]`); await p.waitForTimeout(300);
      const row = [];
      for (const [len, f] of [['32', 1 / 8], ['16', 1 / 4], ['t', 1 / 3], ['8', 1 / 2], ['4', 1]]) {
        const D = q * f; if (D > pulse + 1e-6) { row.push('  -  '); continue; }   // 刻みより長い音価は次の音に重なる
        await p.click(`#mLen [data-v="${len}"]`);
        // 録音（ブラウザの実時間の音声）はまれに取りこぼすので、落ちた枠だけ1回録り直す。2回とも落ちたら NG
        let res, tries = 0;
        for (; tries < 2; tries++) { res = await measure(D, pulse, snd, len); if (res.pass) break; }
        if (tries) retried++;
        const { pass, n, okOn, offN, okOff } = res;
        if (!pass) bad++;
        row.push((pass ? (tries ? ' ok*' : ' ok ') : ' NG ') + `${okOn}/${n}` + (offN ? `,${okOff}/${offN}` : ''));
      }
      console.log(`${bpm}BPM ${den === 4 && ref === 'q' ? '' : '4/' + den + '・' + ref + ' '}${pit ? '高さ' + pit + ' ' : ''}刻み${sub} ${snd.padEnd(7)} ` + ['32分', '16分', '3連', '8分', '4分'].map((h, i) => h + row[i]).join('  '));
    }
  }
  say(o.errs.length === 0, 'エラーなし ' + o.errs.join(' | '));
  await o.browser.close();
  console.log(bad ? 'LEN NG ' + bad : 'LEN OK' + (retried ? `（録り直し ${retried} 枠）` : ''));
  process.exit(bad ? 1 : 0);
})();
