// 試し打ちと「張れない高さ」：レシピの実音でその太鼓の音が鳴るか、張れない高さが選べないか
const L = require('./lib');
const LA = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
const KN = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const TAB = [[10, 196, 277], [12, 165, 233], [14, 123, 174], [16, 104, 147]];
// 画面とは別に書き直した帯（同じ考え方を独立に実装して突き合わせる）
function rangeFor(d) {
  let a, b; if (d <= 10) { a = TAB[0]; b = TAB[1]; } else if (d >= 16) { a = TAB[2]; b = TAB[3]; }
  else for (let i = 0; i < 3; i++) if (d >= TAB[i][0] && d <= TAB[i + 1][0]) { a = TAB[i]; b = TAB[i + 1]; break; }
  const t = (Math.log(d) - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
  const ip = (x, y) => Math.round(Math.exp(Math.log(x) + t * (Math.log(y) - Math.log(x))));
  return [ip(a[1], b[1]), ip(a[2], b[2])];
}
function band(kind, dia) {
  if (kind === 'tom') { const r = rangeFor(dia); return { t: [r[0] * 2 ** (-3 / 12), r[1] * 2 ** (3 / 12)], b: [r[0] * 2 ** (-7 / 12), r[1] * 2 ** (7 / 12)] }; }
  if (kind === 'kick') return { t: [44, 120] };
  if (kind === 'snare') return { t: [140, 480] };
}
function inBand(c) {
  const b = band(c.kind, c.dia);
  if (c.top < b.t[0] - 0.5 || c.top > b.t[1] + 0.5) return false;
  if (b.b && (c.bot < b.b[0] - 0.5 || c.bot > b.b[1] + 0.5)) return false;
  return true;
}
// 音の高さ：FFT の山を放物線で補間
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const k = i + j + len / 2, ur = re[i + j], ui = im[i + j], vr = re[k] * cr - im[k] * ci, vi = re[k] * ci + im[k] * cr; re[i + j] = ur + vr; im[i + j] = ui + vi; re[k] = ur - vr; im[k] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}
function pitch(x, sr, f, t0, t1) {
  const N = 1 << 18, re = new Float64Array(N), im = new Float64Array(N), a = Math.floor(t0 * sr), b = Math.min(x.length, Math.floor(t1 * sr));
  for (let i = a; i < b; i++) re[i - a] = x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i - a) / (b - a)));
  fft(re, im); const m = k => Math.hypot(re[k], im[k]);
  // 0.5f〜1.5f でいちばん強い山（＝その太鼓のいちばん下の音）
  const lo = Math.floor(f * 0.5 * N / sr), hi = Math.ceil(f * 1.5 * N / sr); let bk = lo;
  for (let k = lo; k <= hi; k++) if (m(k) > m(bk)) bk = k;
  const y0 = Math.log(m(bk - 1)), y1 = Math.log(m(bk)), y2 = Math.log(m(bk + 1));
  return (bk + 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2)) * sr / N;
}
const cards = p => p.evaluate(() => [...document.querySelectorAll('#cards .card')].map(c => {
  const bd = c.querySelector('.badge'), sz = c.querySelector('.sz').textContent;
  return {
    name: bd.textContent, kind: bd.className.split(' ')[1], dia: parseFloat(sz), dep: parseFloat(sz.split('×')[1]),
    top: parseInt(c.querySelector('.hr.t .hrv').textContent), bot: parseInt(c.querySelector('.hr.b .hrv').textContent),
    hz: parseFloat(c.querySelector('.pv span').textContent), iv: parseFloat(c.querySelector('select').value),
    pv: !c.querySelector('button.pv').disabled, hard: !!c.querySelector('.warn.hard'), fixd: !!c.querySelector('.warn.fixd'),
    dn: c.querySelector('.step button:first-child').disabled, up: c.querySelector('.step button:last-child').disabled,
  };
}));
async function key(p, k) { await p.click(`#accs [data-acc="${LA[k][1]}"]`); await p.click(`#keys .k:nth-child(${LA[k][0] + 1})`); await p.waitForTimeout(60); }
async function preset(p, pre) {
  await L.tab(p, 'kit'); await p.click(`#presets [data-pre="${pre}"]`); await L.tab(p, 'recipe');
  if (!(await p.evaluate(() => document.getElementById('keyPane').open))) { await p.click('#keySum'); await p.waitForTimeout(300); }
  await p.click('#modes [data-mode="major"]');
}
(async () => {
  let bad = 0; const say = (ok, s) => { if (!ok) bad++; console.log((ok ? 'ok  ' : 'NG  ') + s); };
  // 鳴らした数を数えられるようにしておく
  const o = await L.open({}); const p = o.page;
  // 読み込み直しても数え続けられるように、ページより先に仕込む
  const hook = () => {
    window.__st = 0; window.__sp = 0;
    const S = AudioBufferSourceNode.prototype, s0 = S.start, p0 = S.stop;
    S.start = function () { window.__st++; return s0.apply(this, arguments); };
    S.stop = function () { window.__sp++; try { return p0.apply(this, arguments); } catch (e) { } };
  };
  await p.addInitScript(hook); await p.evaluate(hook);
  await L.start(p);

  // 1) 全プリセット×全キー：初めから張れない高さが出ていない。試し打ちの音がレシピの実音で鳴る
  let nOut = 0, nCard = 0, worst = { c: 0, s: '' }, nSyn = 0, peakBad = 0, tMax = 0, tSum = 0, lateMin = 1e9, lateMax = -1e9;
  for (const pre of ['std1', 'std2', 't13', 'cmp', 'heritage']) {
    await preset(p, pre);
    for (let k = 0; k < 12; k++) {
      await key(p, k);
      const cs = await cards(p);
      for (const c of cs) {
        nCard++;
        if (!inBand(c) || c.hard || c.fixd || !c.pv) { nOut++; console.log('  外れ', pre, KN[k], c.name, c.top, c.bot, c.hard ? '張れない表示' : '', c.fixd ? '寄せた表示' : ''); }
      }
      if (k % 6 === 0) for (const c of cs) {
        const t0 = Date.now();
        const r = await p.evaluate(async a => { const x = await window.__tautPM({ kind: a.kind, f: a.hz, dia: a.dia, dep: a.dep, iv: a.iv }); let pk = 0, nan = 0; for (const v of x) { if (!(v === v)) nan++; pk = Math.max(pk, Math.abs(v)); } return { x, pk, nan, sr: (window.AudioContext ? 48000 : 48000) }; }, c);
        const ms = Date.now() - t0; tMax = Math.max(tMax, ms); tSum += ms;
        const sr = await p.evaluate(() => { try { return new (window.AudioContext || window.webkitAudioContext)().sampleRate; } catch (e) { return 48000; } });
        // TAUT の実音モードと同じ読み方で読んだ高さ（マイクを通す確認は 7) で別に行う）
        const f = await p.evaluate(a => window.__tautRead(a.x, a.sr, a.hz), { x: r.x, sr, hz: c.hz }), ce = Math.abs(1200 * Math.log2(f / c.hz));
        // 叩いた直後の上ずりが落ち着いた所の高さ（参考）
        if (c.kind === 'tom') { const fl = pitch(r.x, sr, c.hz * 0.97, 0.6, 1.2), cl = 1200 * Math.log2(fl / c.hz); lateMin = Math.min(lateMin, cl); lateMax = Math.max(lateMax, cl); }
        nSyn++; if (ce > worst.c) worst = { c: ce, s: `${pre} ${KN[k]} ${c.name} ${c.hz}Hz→${f.toFixed(2)}` };
        if (r.pk > 0.95 || r.nan || r.x.length < sr * 0.5) peakBad++;
      }
    }
  }
  say(nOut === 0, `全5キット×12キー（${nCard}台）：最初から張れない高さ ${nOut}台`);
  say(worst.c <= 3, `作った音を TAUT の読み方で読む：${nSyn}台、レシピの実音から最大 ${worst.c.toFixed(1)}¢（${worst.s}）`);
  console.log(`      タムが落ち着いたあと（0.6〜1.2秒）の高さはレシピの ${lateMin.toFixed(0)}〜${lateMax.toFixed(0)}¢（叩いた直後の上ずりの分）`);
  console.log(`      作る時間（この環境・Worker）：1台 平均 ${(tSum / nSyn / 1000).toFixed(2)} 秒、最大 ${(tMax / 1000).toFixed(2)} 秒`);
  say((await p.evaluate(() => window.__tautPMstate())).worker, 'Worker で作っている（画面が固まらない）');
  say(peakBad === 0, `試し打ちの音：割れ・NaN・短すぎ ${peakBad}件`);

  // 2) 実音を押すと鳴る。キット全体は 4+タム+1 打
  await preset(p, 'heritage'); await key(p, 6);
  let s0 = await p.evaluate(() => window.__st);
  await p.click('#cards .card:nth-child(3) button.pv');
  await p.waitForFunction(n => window.__st > n, s0, { timeout: 8000 }).catch(() => { });
  let s1 = await p.evaluate(() => window.__st);
  const on = await p.evaluate(() => document.querySelector('#cards .card:nth-child(3) button.pv').classList.contains('on'));
  say(s1 - s0 === 1 && on, `テンタムの実音を押す：${s1 - s0}打鳴る、押した表示 ${on}`);
  await p.waitForTimeout(4200);   // 余韻 3 秒＋部屋の響き
  const off = await p.evaluate(() => !document.querySelector('#cards .card:nth-child(3) button.pv').classList.contains('on'));
  say(off, '鳴り終わると押した表示が消える');
  s0 = await p.evaluate(() => window.__st);
  await p.click('#kitPly');
  await p.waitForFunction(n => window.__st >= n + 9, s0, { timeout: 20000 }).catch(() => { });
  s1 = await p.evaluate(() => window.__st);
  const lbl = await p.textContent('#kitPly');
  say(s1 - s0 === 4 + 4 + 1 && lbl === '止める', `キット全体（Heritage タム4台）：${s1 - s0}打を予約、ボタン「${lbl}」`);
  const sp0 = await p.evaluate(() => window.__sp);
  await p.click('#kitPly'); await p.waitForTimeout(80);
  const sp1 = await p.evaluate(() => window.__sp), lbl2 = await p.textContent('#kitPly');
  say(sp1 - sp0 === 9 && lbl2 === '▶ キット全体を鳴らす', `もう一度押すと止まる：${sp1 - sp0}打を止め、ボタン「${lbl2}」`);
  await p.click('#kitPly'); await p.waitForFunction(() => document.getElementById('kitPly').textContent === '止める', null, { timeout: 20000 }).catch(() => { });
  const sp2 = await p.evaluate(() => window.__sp);
  await L.tab(p, 'tune'); const sp3 = await p.evaluate(() => window.__sp);
  say(sp3 - sp2 === 9, `鳴っている途中でチューナーへ移ると止まる：${sp3 - sp2}打を止めた`);
  await L.tab(p, 'recipe');
  // 鳴らし終わるまで待ってから、ボタンが元に戻るか
  await p.click('#kitPly'); await p.waitForTimeout(9000);
  say(await p.textContent('#kitPly') === '▶ キット全体を鳴らす', '鳴り終わるとボタンが元に戻る: ' + await p.textContent('#kitPly'));

  // 2b) 試し打ちの響き：部屋／なし を切り替えられて、保存される。どちらでも鳴る
  {
    const pr = () => p.evaluate(() => [...document.querySelectorAll('#smRoom button')].map(b => b.dataset.room + ':' + b.getAttribute('aria-pressed')).join(' '));
    const r0 = await pr();
    await p.click('#smRoom [data-room="0"]'); await p.waitForTimeout(60);
    const r1 = await pr(), saved = await p.evaluate(() => JSON.parse(localStorage.getItem('tuning4')).room);
    const n0 = await p.evaluate(() => window.__st);
    await p.click('#cards .card:nth-child(2) button.pv');
    await p.waitForFunction(n => window.__st > n, n0, { timeout: 8000 }).catch(() => { });
    const n1 = await p.evaluate(() => window.__st);
    await p.click('#smRoom [data-room="1"]'); await p.waitForTimeout(60);
    await p.click('#cards .card:nth-child(2) button.pv');
    await p.waitForFunction(n => window.__st > n, n1, { timeout: 8000 }).catch(() => { });
    const n2 = await p.evaluate(() => window.__st), r2 = await pr();
    say(r0 === '1:true 0:false' && r1 === '1:false 0:true' && saved === false && n1 - n0 === 1 && n2 - n1 === 1 && r2 === r0,
      `響きの切り替え：はじめ「${r0}」→ なし「${r1}」（保存 ${saved}）で鳴る ${n1 - n0}、部屋に戻して鳴る ${n2 - n1}`);
  }

  // 3) −／＋：張れない高さへは進めない（例：10" タムで 160Hz 以下は出ない）
  for (const [pre, k, idx] of [['heritage', 6, 3], ['heritage', 0, 6], ['std1', 6, 1], ['std1', 0, 2], ['heritage', 11, 4]]) {
    await preset(p, pre); await key(p, k);
    // いったん真ん中に戻す
    await p.click('#hgts [data-hgt="0"]').catch(() => { });
    for (const dir of ['first', 'last']) {
      let n = 0, seen = [], c;
      for (; n < 20; n++) {
        c = (await cards(p))[idx - 1];
        seen.push(c.top);
        if (!inBand(c)) break;
        if (dir === 'first' ? c.dn : c.up) break;
        await p.click(`#cards .card:nth-child(${idx}) .step button:${dir}-child`); await p.waitForTimeout(40);
      }
      c = (await cards(p))[idx - 1];
      const b = band(c.kind, c.dia);
      // 止まった所の1段先は帯の外（＝張れる所までは行けている）
      const edge = dir === 'first' ? c.top < b.t[0] * 2 ** (2.2 / 12) || c.bot < (b.b ? b.b[0] : 0) * 2 ** (2.2 / 12) : c.top > b.t[1] * 2 ** (-2.2 / 12);
      const ok = seen.every((t, i) => i === 0 || t !== seen[i - 1] || true) && inBand(c) && !c.hard && (edge || n >= 7);
      say(ok, `${pre} ${KN[k]} ${c.name}${c.dia}" ${dir === 'first' ? '−' : '＋'}を押し続ける：${seen.join('→')} で止まる（張れる帯 ${Math.round(b.t[0])}–${Math.round(b.t[1])}）`);
      if (c.kind === 'tom' && c.dia === 10 && dir === 'first') say(Math.min(...seen) > 160, `10" タムは 160Hz 以下にならない（最低 ${Math.min(...seen)}）`);
      // 表裏の差：選べるものは全部張れる高さ
      if (dir === 'first') {
        const opts = await p.evaluate(i => [...document.querySelectorAll(`#cards .card:nth-child(${i}) select option`)].map(x => x.value), idx);
        let badIv = [];
        for (const v of opts) {
          await p.selectOption(`#cards .card:nth-child(${idx}) select`, v); await p.waitForTimeout(40);
          const c2 = (await cards(p))[idx - 1]; if (!inBand(c2)) badIv.push(v + ':' + c2.top + '/' + c2.bot);
        }
        say(badIv.length === 0, `　その高さで選べる表裏の差 ${opts.length}通り：張れない組み合わせ ${badIv.length}${badIv.length ? ' ' + badIv.join(' ') : ''}`);
        await preset(p, pre); await key(p, k);   // 表裏の差を既定に戻す
      }
    }
  }

  // 4) タムの高さ：押せる段は、押すと全部のタムが張れる高さ
  let hgtBad = 0, hgtDis = 0;
  for (const pre of ['std1', 'std2', 't13', 'cmp', 'heritage']) {
    await preset(p, pre);
    for (let k = 0; k < 12; k += 2) {
      await key(p, k);
      for (const h of ['-1', '0', '1']) {
        const dis = await p.evaluate(h => document.querySelector(`#hgts [data-hgt="${h}"]`).disabled, h);
        if (dis) { hgtDis++; continue; }
        await p.click(`#hgts [data-hgt="${h}"]`); await p.waitForTimeout(40);
        const cs = (await cards(p)).filter(c => c.kind === 'tom');
        if (cs.some(c => !inBand(c))) { hgtBad++; console.log('  張れない', pre, KN[k], h); }
      }
      await p.click('#hgts [data-hgt="0"]');
    }
  }
  say(hgtBad === 0, `タムの高さ（5キット×6キー×3段）：押せる段で張れないタム ${hgtBad}件（押せない段 ${hgtDis}）`);

  // 5) 保存してあった高さがこのキーで張れないときは、張れるいちばん近い高さで出して、そう書く。
  //    選んだ段は覚えたまま（キーを戻せば元に戻る）
  await preset(p, 'heritage'); await key(p, 6);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('tuning4')); s.drums.forEach(d => { if (d.kind === 'tom' && d.dia === 10) d.deg = 7; if (d.kind === 'tom' && d.dia === 16) d.deg = -7; }); localStorage.setItem('tuning4', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(400);
  if (await p.locator('#btnStart').isVisible().catch(() => false)) await L.start(p);
  await L.tab(p, 'recipe');
  const cs5 = await cards(p), t10 = cs5.find(c => c.dia === 10), t16 = cs5.find(c => c.kind === 'tom' && c.dia === 16);
  say(inBand(t10) && t10.fixd && inBand(t16) && t16.fixd, `保存してあった 10" +7段・16" −7段 → ${t10.top}/${t10.bot}・${t16.top}/${t16.bot} で表示して「寄せています」`);
  const st5 = await p.evaluate(() => JSON.parse(localStorage.getItem('tuning4')).drums.filter(d => d.kind === 'tom').map(d => d.deg));
  say(st5[0] === 7 && st5[st5.length - 1] === -7, '選んだ段は書き換えない: ' + st5.join(','));
  // チューナーの目標も、表示と同じ張れる高さ
  const tgt = await p.evaluate(() => { const c = document.querySelector('#cards .card:nth-child(3)'); return parseInt(c.querySelector('.hr.t .hrv').textContent); });
  await p.click('#cards .card:nth-child(3) .go'); await p.waitForTimeout(350);
  const tuneT = await p.textContent('#tS');
  say(new RegExp('\\b' + tgt + '\\b').test(tuneT), `チューナーの目標もその値（${tgt}）: ${tuneT.slice(0, 40)}`);
  await L.tab(p, 'recipe');
  // −を押すと、表示していた高さから1段下がり、「寄せています」は消える
  await p.click(`#cards .card:nth-child(3) .step button:first-child`); await p.waitForTimeout(60);
  const a5 = (await cards(p))[2];
  say(!a5.fixd && inBand(a5) && a5.top < t10.top, `−を押す：${t10.top} → ${a5.top}、「寄せています」が消える`);

  // 6) 音作りの輪：張れない目盛りは選べない。回して離すと鳴る
  await preset(p, 'heritage'); await key(p, 6);
  await p.click('#cards .card:nth-child(3) .rbtn'); await p.waitForTimeout(300);
  const bb = await p.evaluate(() => { const r = document.getElementById('whSvg').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
  const pt = (rr, t) => { const th = (-150 + 300 * t) * Math.PI / 180; return { x: bb.x + (120 + rr * Math.sin(th)) * bb.w / 240, y: bb.y + (120 - rr * Math.cos(th)) * bb.w / 240 }; };
  const whTop = () => p.evaluate(() => parseInt(document.querySelector('#whVals .c1 b').textContent));
  const whBot = () => p.evaluate(() => parseInt(document.querySelector('#whVals .c2 b').textContent));
  for (const t of [1, 0]) {   // 1＝いちばん低い、0＝いちばん高い
    const s0w = await p.evaluate(() => window.__st);
    const q = pt(106, t); await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.mouse.up();
    await p.waitForFunction(n => window.__st > n, s0w, { timeout: 8000 }).catch(() => { });
    const top = await whTop(), bot = await whBot(), s1w = await p.evaluate(() => window.__st);
    const c = { kind: 'tom', dia: 10, top, bot };
    say(inBand(c) && s1w - s0w === 1, `輪の外側を${t ? 'いちばん低い' : 'いちばん高い'}所まで回す：打面 ${top}（張れる帯 ${Math.round(band('tom', 10).t[0])}–${Math.round(band('tom', 10).t[1])}）、離すと ${s1w - s0w}打鳴る`);
  }
  for (const t of [0, 1]) {   // 中間の輪の両端（裏がいちばん高い／低い）
    const q = pt(79, t); await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(100);
    const c = { kind: 'tom', dia: 10, top: await whTop(), bot: await whBot() };
    say(inBand(c), `輪の中間を${t ? '裏がいちばん低い' : '裏がいちばん高い'}側まで回す：${c.top}/${c.bot} は張れる高さ`);
  }
  const nseg = await p.evaluate(() => document.querySelectorAll('#whSvg .seg').length);
  say(nseg < 15 + 11 + 11, `張れない目盛りは描かない：${nseg}/37 本`);
  await p.click('#whClose');

  // 8) Worker が使えない所でも鳴る（画面のスレッドで作る）
  {
    const o4 = await L.open({}); const p4 = o4.page;
    await p4.addInitScript(() => { window.Worker = undefined; });
    await p4.reload(); await L.start(p4); await preset(p4, 'heritage'); await key(p4, 6);
    const c = (await cards(p4))[2];
    const x = await p4.evaluate(a => window.__tautPM({ kind: a.kind, f: a.hz, dia: a.dia, dep: a.dep, iv: a.iv }), c);
    const sr = await p4.evaluate(() => new AudioContext().sampleRate);
    const f = await p4.evaluate(a => window.__tautRead(a.x, a.sr, a.hz), { x, sr, hz: c.hz }), ce = 1200 * Math.log2(f / c.hz);
    const wk = (await p4.evaluate(() => window.__tautPMstate())).worker;
    say(!wk && Math.abs(ce) <= 3 && o4.errs.length === 0, `Worker なし：画面のスレッドで作って ${f.toFixed(2)}Hz（${ce.toFixed(1)}¢）${o4.errs.join(' ')}`);
    await o4.browser.close();
  }
  say(o.errs.length === 0, 'エラーなし ' + o.errs.join(' | '));
  await o.browser.close();
  // 7) 鳴らした音を TAUT 自身の実音モードで読むと、レシピの実音と同じ高さになる
  for (const [drum, idx, tol] of [['テンタム', 3, 10], ['フロアタム', 6, 10], ['スネア', 2, 10], ['キック', 1, 15]]) {
    const o2 = await L.open({}); const p2 = o2.page; await L.start(p2);
    await preset(p2, 't13'); await key(p2, 6);
    const c = (await cards(p2))[idx - 1];
    const x = await p2.evaluate(a => window.__tautPM({ kind: a.kind, f: a.hz, dia: a.dia, dep: a.dep, iv: a.iv }), c);
    await o2.browser.close();
    const SR = await (async () => { const o5 = await L.open({}); const r = await o5.page.evaluate(() => new AudioContext().sampleRate); await o5.browser.close(); return r; })();
    const b = new Float32Array(SR * 16); L.noise(b, 0.0003);
    for (let t = 1; t < 15; t += 2.5) { const at = Math.floor(t * SR); for (let i = 0; i < x.length && at + i < b.length; i++) b[at + i] += 0.5 * x[i]; }
    L.wav(__dirname + '/wav/syn_' + idx + '.wav', b, SR);
    const o3 = await L.open({ wav: __dirname + '/wav/syn_' + idx + '.wav' }); const p3 = o3.page; await L.start(p3);
    await L.tab(p3, 'kit'); await p3.click('#presets [data-pre="t13"]'); await L.tab(p3, 'tune');
    await p3.click(`#drums button:text-is("${drum}")`); await p3.click('#heads [data-head="fund"]');
    await p3.waitForTimeout(15000);
    const hz = parseFloat(await p3.textContent('#roNote'));
    const ce = 1200 * Math.log2(hz / c.hz);
    say(Math.abs(ce) <= tol, `${drum}の試し打ちを実音モードで読む：${hz}Hz（レシピ ${c.hz}Hz、${ce >= 0 ? '+' : ''}${ce.toFixed(1)}¢）`);
    await o3.browser.close();
  }
  console.log(bad ? 'DRUMSND NG' : 'DRUMSND OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
