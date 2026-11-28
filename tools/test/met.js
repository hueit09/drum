// メトロノーム：鳴る時刻・強弱・休み・刻み・音色・タップ・保存・チューナーで止まる
const L = require('./lib');
let bad = 0; const say = (ok, m) => { if (!ok) bad++; console.log((ok ? 'ok ' : 'NG ') + m); };
// 鳴らした時刻と、出口の音の大きさを横取りして記録する
const HOOK = () => {
  window.__st = []; window.__pk = 0; window.__vox = []; window.__fv = []; window.__rate = []; window.__dur = [];
  const sv = AudioParam.prototype.setValueAtTime; AudioParam.prototype.setValueAtTime = function (v, t) { window.__fv.push([v, t]); return sv.apply(this, arguments); };
  const os = OscillatorNode.prototype.stop; OscillatorNode.prototype.stop = function (t) { window.__dur.push(t - (this.__t0 || 0)); return os.apply(this, arguments); };
  const wrap = (P, name) => { const o = P.prototype.start; P.prototype.start = function (w, off, du) { this.__t0 = w || 0; window.__st.push({ t: w || 0, k: name }); if (name === 'buf' && this.buffer && this.buffer.duration > 3) window.__rate.push([this.playbackRate.value, du]); if (name === 'buf' && this.buffer && this.buffer.duration > 3) window.__vox.push(off); return o.apply(this, arguments); }; };
  wrap(OscillatorNode, 'osc'); wrap(AudioBufferSourceNode, 'buf');
  const oc = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (d) {
    const r = oc.apply(this, arguments);
    if (d && d === this.context.destination && !this.__tap) {
      const c = this.context; if (!c.__sp) { c.__sp = c.createScriptProcessor(1024, 1, 1); c.__sp.onaudioprocess = e => { const x = e.inputBuffer.getChannelData(0); for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > window.__pk) window.__pk = v; } }; oc.call(c.__sp, c.destination); }
      this.__tap = 1; oc.call(this, c.__sp);
    }
    return r;
  };
};
const onsets = st => { const t = [...new Set(st.map(x => Math.round(x.t * 1000)))].sort((a, b) => a - b); return t; };
(async () => {
  const o = await L.open({}); const p = o.page;
  await p.addInitScript(HOOK); await p.reload(); await L.start(p);
  await L.tab(p, 'met');
  say(await p.isVisible('#vMet'), 'メトロのタブで画面が出る');
  say(await p.$$eval('#mBeats .mb', b => b.length) === 4, '既定は4拍');
  say(await p.textContent('#mBpm') === '120', '既定は 120 BPM');

  // 1) 120 BPM・4分：0.5 秒おき
  await p.evaluate(() => { window.__st = []; });
  await p.click('#mGo'); await p.waitForTimeout(2600);
  say(await p.getAttribute('#mGo', 'aria-pressed') === 'true', 'スタートで鳴り始める');
  let t = onsets(await p.evaluate(() => window.__st));
  let iv = t.slice(1).map((x, i) => x - t[i]);
  say(t.length >= 5 && iv.every(d => Math.abs(d - 500) <= 1), `120 BPM は 500ms おき（${iv.slice(0, 6).join(',')}）`);
  const fl = await p.evaluate(() => [...document.querySelectorAll('#mBeats .mb.on')].length);
  say(fl === 1, '鳴っている拍が1つ光る');

  // 2) 90 BPM・3連：222ms おき
  await p.click('#mGo');
  await p.evaluate(() => { const r = document.getElementById('mRng'); r.value = 90; r.dispatchEvent(new Event('input')); });
  await p.click('#mSubSeg [data-s="3"]');
  await p.evaluate(() => { window.__st = []; }); await p.click('#mGo'); await p.waitForTimeout(2400); await p.click('#mGo');
  t = onsets(await p.evaluate(() => window.__st)); iv = t.slice(1).map((x, i) => x - t[i]);
  say(t.length >= 8 && iv.every(d => Math.abs(d - 222.2) <= 1.2), `90 BPM の3連は 222ms おき（${iv.slice(0, 6).join(',')}）`);
  say(await p.$$eval('#mSubs i', e => e.length) === 3, '3連の刻みの点が3つ出る');

  // 3) 休み：2拍目を休みにすると、その時刻は鳴らない（刻みは鳴る）
  await p.click('#mSubSeg [data-s="1"]');
  await p.evaluate(() => { const r = document.getElementById('mRng'); r.value = 120; r.dispatchEvent(new Event('input')); });
  await p.click('#mBeats .mb:nth-child(2)');   // 普通 → 休み
  say(await p.getAttribute('#mBeats .mb:nth-child(2)', 'data-l') === '0', '2回タップで休みになる');
  await p.evaluate(() => { window.__st = []; }); await p.click('#mGo'); await p.waitForTimeout(2200); await p.click('#mGo');
  t = onsets(await p.evaluate(() => window.__st)); iv = t.slice(1).map((x, i) => x - t[i]);
  say(iv.includes(1000) && iv.filter(d => d === 500).length >= 1, `休みの拍は鳴らない（${iv.join(',')}）`);
  await p.click('#mBeats .mb:nth-child(2)'); await p.click('#mBeats .mb:nth-child(2)');   // 休み → 強い → 普通
  say(await p.getAttribute('#mBeats .mb:nth-child(2)', 'data-l') === '1', '休み → 強い → 普通 と一周する');

  // 4) 音ごとに：鳴る・割れない（音量 100 で 1.0 未満）・エラーなし
  await p.evaluate(() => { const r = document.getElementById('mVol'); r.value = 100; r.dispatchEvent(new Event('input')); });
  for (const k of ['click', 'beep', 'wood', 'cow', 'stick', 'drum', 'voice', 'voice2']) {
    if (/^voice/.test(k)) await p.evaluate(() => { window.__vox = []; });
    await p.click(`#mSnd [data-s="${k}"]`); await p.waitForTimeout(700);
    if (/^voice/.test(k)) say((await p.evaluate(() => window.__vox)).length === 1, `${k}：選んだ1回目から声で鳴る（電子音にならない）`);
    await p.evaluate(() => { window.__pk = 0; window.__vox = []; });
    await p.click('#mSubSeg [data-s="4"]');
    await p.click('#mGo'); await p.waitForTimeout(2300); await p.click('#mGo');
    const pk = await p.evaluate(() => window.__pk);
    say(pk > 0.05 && pk < 1, `${k}：鳴って割れない（最大 ${pk.toFixed(2)}）`);
    if (k === 'voice') {
      const vx = await p.evaluate(() => window.__vox.map(x => Math.round(x * 1000)));
      // one e and a two の素材の位置（ms）
      const EXP = [0, 5477, 5126, 5807, 401];
      say(vx.slice(0, 5).every((x, i) => x === EXP[i]), `ボイス：16分で one e and a two の順（${vx.slice(0, 5).join(',')}）`);
    }
  }
  await p.click('#mSubSeg [data-s="1"]');
  // 4b) 声は子音のぶん早く鳴らし始め、母音の頭が 500ms おきにそろう（ボイス 女・120・4分）
  { const LEAD = {"0": 0.057, "407": 0.1, "886": 0.062, "1298": 0.1, "1750": 0.035, "2134": 0.089, "2573": 0.089, "3012": 0.019, "3381": 0.035, "3766": 0.065, "4182": 0.043, "4575": 0.076, "5000": 0.047, "5357": 0.087, "5755": 0.038, "6102": 0.1, "6517": 0.051};
    await p.evaluate(() => { const r = document.getElementById('mRng'); r.value = 120; r.dispatchEvent(new Event('input')); window.__st = []; window.__vx2 = []; const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w, off) { if (this.buffer && this.buffer.duration > 3) window.__vx2.push([w, off]); return o.apply(this, arguments); }; });
    await p.click('#mGo'); await p.waitForTimeout(2300); await p.click('#mGo');
    const v = await p.evaluate(() => window.__vx2);
    const beat = v.map(([w, off]) => Math.round((w + (LEAD[Math.round(off * 1000)] || 0)) * 1000));
    const d = beat.slice(1).map((x, i) => x - beat[i]);
    const early = v.some(([w, off]) => (LEAD[Math.round(off * 1000)] || 0) > 0.03);
    say(v.length >= 4 && early && d.every(x => Math.abs(x - 500) <= 1), `声の母音の頭が 500ms おき（${d.join(',')}）`); }

  // 4c) 拍子と基準の音符：6/8・付点4分=60 は 333ms おき、2/2・2分=60 は 1000ms おき
  const setBpm = v => p.evaluate(v => { const r = document.getElementById('mRng'); r.value = v; r.dispatchEvent(new Event('input')); }, v);
  const grid = async (ms) => { await p.evaluate(() => { window.__st = []; }); await p.click('#mGo'); await p.waitForTimeout(ms); await p.click('#mGo'); const t = onsets(await p.evaluate(() => window.__st)); return t.slice(1).map((x, i) => x - t[i]); };
  await p.click('#mSnd [data-s="beep"]'); await p.waitForTimeout(300);
  for (let i = 0; i < 2; i++) await p.click('#mBtUp');   // 4 → 6 拍
  say(await p.textContent('#mBt') === '6 / 4', '拍を 6 に');
  await p.click('#mDen [data-v="8"]'); await p.click('#mRef [data-v="dq"]'); await setBpm(60);
  let g = await grid(2300);
  say(g.length >= 5 && g.every(d => Math.abs(d - 333.3) <= 1.2), `6/8・付点4分=60 は 333ms おき（${g.slice(0, 5).join(',')}）`);
  say(/6\/8/.test(await p.textContent('#mSum')) && /付点4分/.test(await p.textContent('#mUnit')), '表示が 6/8・付点4分 になる');
  await p.click('#mRef [data-v="e"]'); await setBpm(180); g = await grid(1500);
  say(g.every(d => Math.abs(d - 333.3) <= 1.2), `6/8・8分=180 も 333ms おき（${g.slice(0, 4).join(',')}）`);
  // ドラムの 6/8：キック(150Hz)は1拍目、スネア(190Hz)は4拍目だけ
  await p.click('#mSnd [data-s="drum"]'); await p.waitForTimeout(300); await setBpm(180);
  await p.evaluate(() => { window.__fv = []; }); await p.click('#mGo'); await p.waitForTimeout(2100); await p.click('#mGo');
  { const fv = await p.evaluate(() => window.__fv); const kt = fv.filter(x => Math.abs(x[0] - 146.83) < 0.01).map(x => x[1]), sn = fv.filter(x => x[0] === 196).map(x => x[1]);
    const gap = kt.slice(1).map((x, i) => Math.round((x - kt[i]) * 1000)); const ks = sn.length && kt.length ? Math.round((sn[0] - kt[0]) * 1000) : -1;
    say(kt.length >= 2 && gap.every(x => Math.abs(x - 2000) <= 2) && Math.abs(ks - 1000) <= 2, `6/8 のドラムはキックが小節頭、スネアが4拍目（キック間隔 ${gap.join(',')}、スネアまで ${ks}ms）`); }
  for (let i = 0; i < 2; i++) await p.click('#mBtDn');
  await p.click('#mDen [data-v="2"]'); await p.click('#mRef [data-v="h"]'); await setBpm(60); await p.click('#mSnd [data-s="beep"]'); await p.waitForTimeout(300);
  g = await grid(3300);
  say(g.length >= 2 && g.every(d => Math.abs(d - 1000) <= 1.2), `2/2・2分=60 は 1000ms おき（${g.join(',')}）`);
  await p.click('#mDen [data-v="4"]'); await p.click('#mRef [data-v="q"]'); await setBpm(120);
  // 4d) 高さ：+12 半音で電子音の強い拍が 1760→3520Hz、ボイスは再生の速さが 2 倍
  for (let i = 0; i < 12; i++) await p.click('#mPUp');
  say(await p.textContent('#mPit') === 'A7（+12）', `高さは +12 まで、電子音は A6 → A7 と表示（${await p.textContent('#mPit')}）`);
  await p.click('#mPUp'); say(await p.textContent('#mPit') === 'A7（+12）', '+12 より上には行かない');
  for (let i = 0; i < 3; i++) await p.click('#mPDn'); say(await p.textContent('#mPit') === 'G♭7（+9）', `黒鍵は ♭ で表示（${await p.textContent('#mPit')}）`);
  for (let i = 0; i < 3; i++) await p.click('#mPUp');
  await p.evaluate(() => { window.__fv = []; }); await p.click('#mGo'); await p.waitForTimeout(1100); await p.click('#mGo');
  say((await p.evaluate(() => window.__fv)).some(x => x[0] === 3520), '+12 で電子音が1オクターブ上（3520Hz）');
  await p.click('#mSnd [data-s="voice2"]'); await p.waitForTimeout(300);
  for (let i = 0; i < 17; i++) await p.click('#mPDn');
  say(await p.textContent('#mPit') === '声 −5 半音', `ボイスは音名でなく半音で表示（${await p.textContent('#mPit')}）`);
  await p.evaluate(() => { window.__rate = []; }); await p.click('#mGo'); await p.waitForTimeout(1100); await p.click('#mGo');
  { const r = await p.evaluate(() => window.__rate); say(r.length >= 2 && r.every(x => Math.abs(x[0] - Math.pow(2, -5 / 12)) < 1e-4), `ボイスの再生の速さが 2^(-5/12)（${r.length ? r[0][0].toFixed(4) : '-'}）`); }
  for (let i = 0; i < 5; i++) await p.click('#mPUp');
  // 4e) 長さは音価。120 BPM（4分=0.5秒）で、ボイスの16分は 先出し＋0.125 秒で切る。電子音の4分は 0.5 秒、8分は 0.25 秒伸ばす
  await p.click('#mLen [data-v="16"]');
  await p.evaluate(() => { window.__rate = []; }); await p.click('#mGo'); await p.waitForTimeout(1100); await p.click('#mGo');
  { const r = await p.evaluate(() => window.__rate); say(r.length >= 2 && r.every(x => x[1] <= 0.226), `ボイスの16分は 0.226 秒以内（${r.map(x => x[1].toFixed(3)).join(',')}）`); }
  await p.click('#mSnd [data-s="beep"]'); await p.waitForTimeout(300);
  for (const [v, sec] of [['4', 0.5], ['8', 0.25], ['t', 1 / 6], ['32', 0.0625]]) {
    await p.click(`#mLen [data-v="${v}"]`);
    await p.evaluate(() => { window.__dur = []; }); await p.click('#mGo'); await p.waitForTimeout(1300); await p.click('#mGo');
    const d = await p.evaluate(() => window.__dur);
    say(d.length >= 2 && d.every(x => Math.abs(x - (sec + 0.03)) < 0.002), `電子音の ${v === 't' ? '3連' : v + '分'} は ${sec.toFixed(3)} 秒伸ばす（${d.slice(0, 3).map(x => (x - 0.03).toFixed(3)).join(',')}）`);
  }
  // 音価はテンポに合わせる：60 BPM の8分は 0.5 秒
  await setBpm(60); await p.click('#mLen [data-v="8"]');
  await p.evaluate(() => { window.__dur = []; }); await p.click('#mGo'); await p.waitForTimeout(2300); await p.click('#mGo');
  { const d = await p.evaluate(() => window.__dur); say(d.length >= 2 && d.every(x => Math.abs(x - 0.53) < 0.002), `60 BPM の8分は 0.5 秒（${d.slice(0, 2).map(x => (x - 0.03).toFixed(3)).join(',')}）`); }
  await setBpm(120);
  say(/8分の長さ/.test(await p.textContent('#mSum')), '下の行に「8分の長さ」と出る');
  await p.click('#mLen [data-v="nat"]'); await p.click('#mSnd [data-s="voice2"]'); await p.waitForTimeout(300);

  // 5) ＋− と長押し
  let b0 = +(await p.textContent('#mBpm'));
  await p.click('#mUp'); say(+(await p.textContent('#mBpm')) === b0 + 1, '＋で1上がる');
  await p.click('#mDn'); await p.click('#mDn'); say(+(await p.textContent('#mBpm')) === b0 - 1, '−で1下がる');
  b0 = +(await p.textContent('#mBpm'));
  const bx = await p.locator('#mUp').boundingBox();
  await p.mouse.move(bx.x + 20, bx.y + 20); await p.mouse.down(); await p.waitForTimeout(1500); await p.mouse.up(); await p.waitForTimeout(100);
  const b1 = +(await p.textContent('#mBpm'));
  say(b1 - b0 >= 8, `長押しで速く進む（${b0}→${b1}）`);
  await p.mouse.move(5, 5);
  for (let i = 0; i < 40; i++) await p.click('#mUp');
  say(+(await p.textContent('#mBpm')) <= 300, '300 で止まる');

  // 6) タップ：400ms おき → 150 前後
  // テスト側の操作の遅れが混ざらないよう、ページの中で 400ms おきに押す
  await p.evaluate(() => new Promise(res => { let n = 0; const f = () => { document.getElementById('mTap').click(); if (++n < 5) setTimeout(f, 400); else res(); }; f(); }));
  const tb = +(await p.textContent('#mBpm'));
  say(tb >= 147 && tb <= 153, `400ms おきのタップで 150 前後（${tb}）`);

  // 7) 拍子 1〜12
  for (let i = 0; i < 15; i++) await p.click('#mBtUp');
  say(await p.$$eval('#mBeats .mb', b => b.length) === 12, '拍は12まで');
  for (let i = 0; i < 15; i++) await p.click('#mBtDn');
  say(await p.$$eval('#mBeats .mb', b => b.length) === 1, '拍は1まで');
  for (let i = 0; i < 2; i++) await p.click('#mBtUp');

  // 8) 鳴らしたまま他のタブへ。チューナーに入ると止まる
  await p.click('#mGo'); await L.tab(p, 'recipe'); await p.waitForTimeout(300);
  let n1 = await p.evaluate(() => window.__st.length); await p.waitForTimeout(800);
  say(await p.evaluate(() => window.__st.length) > n1, 'レシピの画面では鳴り続ける');
  await L.tab(p, 'tune'); await p.waitForTimeout(400); n1 = await p.evaluate(() => window.__st.length); await p.waitForTimeout(800);
  say(await p.evaluate(() => window.__st.length) === n1, 'チューナーに入ると止まる');
  await L.tab(p, 'met'); say(await p.getAttribute('#mGo', 'aria-pressed') === 'false', '戻るとスタートの表示');

  // 9) 保存：読み込み直しても同じ設定
  await p.click('#mDen [data-v="8"]'); await p.click('#mRef [data-v="dq"]'); await p.click('#mLen [data-v="16"]'); await p.click('#mPUp'); await p.click('#mPUp');
  const keep = await p.evaluate(() => [document.getElementById('mBpm').textContent, document.getElementById('mBt').textContent]);
  const keep2 = await p.evaluate(() => [document.getElementById('mUnit').textContent, document.querySelector('#mLen [aria-pressed="true"]').dataset.v, document.getElementById('mPit').textContent]);
  await p.reload(); await L.start(p); await L.tab(p, 'met');
  const got = await p.evaluate(() => [document.getElementById('mBpm').textContent, document.getElementById('mBt').textContent, document.querySelector('#mSnd [aria-pressed="true"]').dataset.s]);
  say(got[0] === keep[0] && got[1] === keep[1] && got[2] === 'voice2', `読み込み直しても設定が残る（${got.join(' / ')}）`);
  const got2 = await p.evaluate(() => [document.getElementById('mUnit').textContent, document.querySelector('#mLen [aria-pressed="true"]').dataset.v, document.getElementById('mPit').textContent]);
  say(got2.join('|') === keep2.join('|') && got2[1] === '16' && got2[2] === '声 +2 半音', `拍子の音符・基準・長さ・高さも残る（${got2.join(' / ')}）`);
  // 10) 壊れた保存値でも起動する
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('tuning4')); s.met = { bpm: 9999, beats: 'x', sub: 7, snd: 'zzz', acc: [5, null], vol: -3, den: 3, ref: 'x', len: 2, pitch: 40 }; localStorage.setItem('tuning4', JSON.stringify(s)); });
  await p.reload(); await L.start(p); await L.tab(p, 'met');
  const g2 = await p.evaluate(() => [document.getElementById('mBpm').textContent, document.querySelectorAll('#mBeats .mb').length, document.getElementById('mVol').value]);
  say(g2[0] === '120' && g2[1] === 4 && g2[2] === '80', `壊れた保存値は既定に戻す（${g2.join(' / ')}）`);
  say(await p.textContent('#mBt') === '4 / 4' && await p.textContent('#mPit') === 'E7（±0）' && /4分/.test(await p.textContent('#mUnit')) && await p.getAttribute('#mLen [data-v="nat"]', 'aria-pressed') === 'true', `壊れた拍子・高さ・長さも既定に戻す（${await p.textContent('#mPit')}）`);
  // 11) 声はファイルを取りに行かない（通信が切れていても声で鳴る）
  { const o2 = await L.open({}); const q = o2.page; await q.addInitScript(HOOK); await q.reload(); await L.start(q);
    await q.route('**/*.wav', r => r.abort()); await q.context().setOffline(true);
    await L.tab(q, 'met'); await q.click('#mSnd [data-s="voice"]'); await q.evaluate(() => { window.__vox = []; });
    await q.click('#mGo'); await q.waitForTimeout(1300); await q.click('#mGo');
    const n = (await q.evaluate(() => window.__vox)).length;
    say(n >= 2 && o2.errs.length === 0, `通信が切れていても声で鳴る（${n}回）`); await o2.browser.close(); }
  say(o.errs.length === 0, 'エラーなし ' + o.errs.join(' | '));
  await o.browser.close();
  console.log(bad ? 'MET NG ' + bad : 'MET OK');
  process.exit(bad ? 1 : 0);
})();
