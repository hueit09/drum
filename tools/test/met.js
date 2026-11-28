// メトロノーム：鳴る時刻・強弱・休み・刻み・音色・タップ・保存・チューナーで止まる
const L = require('./lib');
let bad = 0; const say = (ok, m) => { if (!ok) bad++; console.log((ok ? 'ok ' : 'NG ') + m); };
// 鳴らした時刻と、出口の音の大きさを横取りして記録する
const HOOK = () => {
  window.__st = []; window.__pk = 0; window.__vox = [];
  const wrap = (P, name) => { const o = P.prototype.start; P.prototype.start = function (w, off) { window.__st.push({ t: w || 0, k: name }); if (name === 'buf' && this.buffer && this.buffer.duration > 3) window.__vox.push(off); return o.apply(this, arguments); }; };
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
      const EXP = [0, 7705, 7175, 8225, 510];
      say(vx.slice(0, 5).every((x, i) => x === EXP[i]), `ボイス：16分で one e and a two の順（${vx.slice(0, 5).join(',')}）`);
    }
  }
  await p.click('#mSubSeg [data-s="1"]');
  // 4b) 声は子音のぶん早く鳴らし始め、母音の頭が 500ms おきにそろう（ボイス 女・120・4分）
  { const LEAD = {"0": 0.025, "485": 0.065, "1000": 0.065, "1540": 0.09, "2085": 0.045, "2645": 0.085, "3190": 0.09, "3765": 0.0, "4270": 0.005, "4825": 0.0, "5335": 0.0, "5940": 0.065, "6510": 0.01, "6960": 0.0, "7415": 0.0, "7875": 0.085, "8420": 0.005};
    await p.evaluate(() => { const r = document.getElementById('mRng'); r.value = 120; r.dispatchEvent(new Event('input')); window.__st = []; window.__vx2 = []; const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w, off) { if (this.buffer && this.buffer.duration > 3) window.__vx2.push([w, off]); return o.apply(this, arguments); }; });
    await p.click('#mGo'); await p.waitForTimeout(2300); await p.click('#mGo');
    const v = await p.evaluate(() => window.__vx2);
    const beat = v.map(([w, off]) => Math.round((w + (LEAD[Math.round(off * 1000)] || 0)) * 1000));
    const d = beat.slice(1).map((x, i) => x - beat[i]);
    const early = v.some(([w, off]) => (LEAD[Math.round(off * 1000)] || 0) > 0.03);
    say(v.length >= 4 && early && d.every(x => Math.abs(x - 500) <= 1), `声の母音の頭が 500ms おき（${d.join(',')}）`); }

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
  for (let i = 0; i < 5; i++) { await p.click('#mTap'); await p.waitForTimeout(400); }
  const tb = +(await p.textContent('#mBpm'));
  say(tb >= 140 && tb <= 160, `400ms おきのタップで約150（${tb}）`);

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
  const keep = await p.evaluate(() => [document.getElementById('mBpm').textContent, document.getElementById('mBt').textContent]);
  await p.reload(); await L.start(p); await L.tab(p, 'met');
  const got = await p.evaluate(() => [document.getElementById('mBpm').textContent, document.getElementById('mBt').textContent, document.querySelector('#mSnd [aria-pressed="true"]').dataset.s]);
  say(got[0] === keep[0] && got[1] === keep[1] && got[2] === 'voice2', `読み込み直しても設定が残る（${got.join(' / ')}）`);
  // 10) 壊れた保存値でも起動する
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('tuning4')); s.met = { bpm: 9999, beats: 'x', sub: 7, snd: 'zzz', acc: [5, null], vol: -3 }; localStorage.setItem('tuning4', JSON.stringify(s)); });
  await p.reload(); await L.start(p); await L.tab(p, 'met');
  const g2 = await p.evaluate(() => [document.getElementById('mBpm').textContent, document.querySelectorAll('#mBeats .mb').length, document.getElementById('mVol').value]);
  say(g2[0] === '120' && g2[1] === 4 && g2[2] === '80', `壊れた保存値は既定に戻す（${g2.join(' / ')}）`);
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
