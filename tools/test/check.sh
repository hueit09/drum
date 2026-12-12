#!/bin/bash
# 公開前の全検証。1つでも落ちたら公開しない
cd "$(dirname "$0")"
curl -s -o /dev/null http://127.0.0.1:8765/index.html || { (cd /home/claude/drum && nohup python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 &); sleep 1; }
[ -f wav/tom220.wav ] || node mkwav.js >/dev/null
[ -f ev/kick_nohit.wav ] || node mkev.js >/dev/null
fail=0
run(){ local name="$1"; shift; out=$("$@" 2>&1); rc=$?; ng=$(echo "$out" | grep -c '^NG'); ok=$(echo "$out" | grep -c '^ok'); 
  if [ $rc -ne 0 ]; then fail=1; echo "✗ $name  (ok $ok / NG $ng)"; echo "$out" | grep -v '^ok' | head -20; else echo "✓ $name  ($(echo "$out" | tail -1)${ok:+, $ok項目})"; fi; }
run "構文・マークアップ" ./syntax.sh
run "レシピ再現"        node recipe.js
run "画面の崩れ"        node layout.js
run "通し操作"          node flow.js
run "マイクで読む"      node mic.js
# 曲の断片は他人の録音なのでリポジトリに無い。無いときは飛ばす（README のとおり）
if [ -f fix/truth.json ]; then run "曲から"            node song.js; else echo "– 曲から  (音源 fix/ が無いので省略)"; fi
run "試し打ち・張れない高さ" node drumsnd.js
run "メトロノーム"      node met.js
run "音価の長さ（録音）" env CASES='[[120,1],[90,3],[60,1,8,"dq",0],[80,1,4,"q",-5]]' node metlen.js
[ -d ../sep/hyd/data/drumkits/GMRockKit ] && run "本物の太鼓の録音"  node realdrum.js
[ $fail = 0 ] && echo "ALL OK" || echo "FAILED"
exit $fail
