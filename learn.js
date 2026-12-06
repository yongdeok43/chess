// 배우기 모드 화면: 단계 목록, 판 그리기, 입력, 별점과 진행 기록
(() => {
  const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };
  const KO = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' };
  const HOW = {
    p: '폰은 앞으로 한 칸(처음에는 두 칸까지) 가고, 잡을 때만 대각선 앞으로 가요.',
    n: '나이트는 L자 모양(두 칸 가고 옆으로 한 칸)으로 뛰어요.',
    b: '비숍은 대각선으로만 가요.',
    r: '룩은 앞뒤, 옆으로 곧게만 가요.',
    q: '퀸은 곧게도, 대각선으로도 가요.',
    k: '킹은 어느 방향이든 한 칸만 가요.',
  };
  const GOAL = {
    stars: '⭐을 모두 모으세요!',
    capture: '상대 기물을 모두 잡으세요!',
    move: '알맞은 수를 찾아 두세요!',
    check: '흑 킹에게 체크를 거세요!',
    escape: '체크에서 벗어나세요!',
    mate: '한 수 만에 체크메이트!',
  };
  const PRAISE = ['참 잘했어요!', '멋져요!', '최고예요!', '대단해요!', '훌륭해요!'];
  const batchim = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 !== 0; };
  const eun = (w) => w + (batchim(w) ? '은' : '는');
  const eul = (w) => w + (batchim(w) ? '을' : '를');
  const ieyo = (w) => w + (batchim(w) ? '이에요' : '예요');
  const ro = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (batchim(w) && c % 28 !== 8 ? '으로' : '로'); };

  const $ = (id) => document.getElementById(id);
  const flat = [];
  LESSONS.forEach((ch, ci) => ch.stages.forEach((s, si) => flat.push({ ...s, ci, si, idx: flat.length })));

  // ---------- 기록 ----------
  let best = {};
  try { best = JSON.parse(localStorage.getItem('chess-learn') || '{}'); } catch (e) { best = {}; }
  const save = () => { try { localStorage.setItem('chess-learn', JSON.stringify(best)); } catch (e) { /* 무시 */ } };
  const unlocked = (i) => i === 0 || best[i - 1] > 0 || best[i] > 0;
  const starStr = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

  // ---------- 단계 목록 ----------
  function showMap() {
    $('lesson').classList.add('hidden');
    $('map').classList.remove('hidden');
    const total = Object.values(best).reduce((a, b) => a + b, 0);
    $('total').textContent = `⭐ ${total} / ${flat.length * 3}`;
    const nextIdx = flat.findIndex((s) => !best[s.idx]);
    const wrap = $('chapters');
    wrap.innerHTML = '';
    LESSONS.forEach((ch, ci) => {
      const stages = flat.filter((s) => s.ci === ci);
      const got = stages.reduce((a, s) => a + (best[s.idx] || 0), 0);
      const el = document.createElement('div');
      el.className = 'chapter' + (unlocked(stages[0].idx) ? '' : ' locked');
      el.innerHTML = `<h3><span class="ic">${ch.icon}</span>${ci + 1}장 · ${ch.title}<span class="got">★ ${got}/30</span></h3><div class="tiles"></div>`;
      const tiles = el.querySelector('.tiles');
      for (const s of stages) {
        const b = document.createElement('button');
        const open = unlocked(s.idx);
        b.className = 'tile' + (best[s.idx] ? ' done' : '') + (s.idx === nextIdx ? ' next' : '');
        b.disabled = !open;
        b.innerHTML = `${open ? s.si + 1 : '🔒'}<span class="s">${best[s.idx] ? '★'.repeat(best[s.idx]) : ''}</span>`;
        b.addEventListener('click', () => openStage(s.idx, true));
        tiles.appendChild(b);
      }
      wrap.appendChild(el);
    });
    const nextTile = wrap.querySelector('.tile.next');
    if (nextTile) nextTile.scrollIntoView({ block: 'center' });
  }

  // ---------- 단계 풀기 ----------
  let stage, pos, history, selected, targets, last, moves, mistakes, usedHint, hintMove, busy, par, danger;

  function openStage(i, withIntro) {
    stage = flat[i];
    $('map').classList.add('hidden');
    $('lesson').classList.remove('hidden');
    $('stage-no').textContent = `${stage.ci + 1}장 ${LESSONS[stage.ci].title} · ${stage.si + 1}단계`;
    $('goal').textContent = GOAL[stage.goal];
    $('tip').textContent = stage.tip || '';
    restart();
    const p = LearnCore.solve(stage, pos);
    par = LearnCore.solo(stage) && p ? p.length : null;
    counter();
    if (withIntro && stage.si === 0) showIntro();
  }

  function restart() {
    pos = LearnCore.start(stage);
    history = [];
    selected = null; targets = []; last = null; hintMove = null; danger = null; busy = false;
    moves = 0; mistakes = 0; usedHint = false;
    say('');
    counter();
    render();
  }

  function counter() {
    if (!stage) return;
    $('counter').textContent = LearnCore.solo(stage)
      ? `움직인 횟수: ${moves}` + (par ? ` · 최고 기록 도전: ${par}번` : '')
      : (mistakes ? `틀린 횟수: ${mistakes}` : '');
  }

  function say(text, kind = '') {
    const el = $('msg');
    el.textContent = text;
    el.className = 'msg ' + kind;
  }

  function showIntro() {
    const ch = LESSONS[stage.ci];
    $('intro-icon').textContent = ch.icon;
    $('intro-title').textContent = `${stage.ci + 1}장 · ${ch.title}`;
    $('intro-text').textContent = ch.intro;
    $('intro').classList.remove('hidden');
  }

  // ---------- 판 ----------
  const boardEl = $('board');
  const cells = [];
  for (let r = 0; r < 8; r++) {
    cells.push([]);
    for (let c = 0; c < 8; c++) {
      const d = document.createElement('div');
      d.addEventListener('click', () => onSquare(r, c));
      boardEl.appendChild(d);
      cells[r][c] = d;
    }
  }

  function render() {
    const s = pos.state;
    const blackCheck = !LearnCore.solo(stage) && s.board.some((row) => row.some((p) => p && p.type === 'k' && p.color === 'b')) &&
      inCheck({ ...s, turn: 'b' });
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const el = cells[r][c];
        const p = s.board[r][c];
        const cls = ['sq', (r + c) % 2 ? 'dark' : 'light'];
        if (last && ((last.fr === r && last.fc === c) || (last.tr === r && last.tc === c))) cls.push('last');
        if (selected && selected.r === r && selected.c === c) cls.push('sel');
        if (hintMove && ((hintMove.fr === r && hintMove.fc === c) || (hintMove.tr === r && hintMove.tc === c))) cls.push('hint');
        if (danger && danger.r === r && danger.c === c) cls.push('danger');
        if (blackCheck && p && p.type === 'k' && p.color === 'b') cls.push('check');
        const t = targets.find((m) => m.tr === r && m.tc === c);
        if (t) cls.push('target', ...(p || t.enPassant ? ['capture'] : []));
        el.className = cls.join(' ');
        let html = '';
        if (p) html = `<span class="piece ${p.color}">${GLYPH[p.type]}</span>`;
        else if (pos.stars.has(r * 8 + c)) html = '<span class="star">⭐</span>';
        if (c === 0) html += `<span class="coord rank">${8 - r}</span>`;
        if (r === 7) html += `<span class="coord file">${'abcdefgh'[c]}</span>`;
        el.innerHTML = html;
      }
  }

  // ---------- 입력 ----------
  function onSquare(r, c) {
    if (busy) return;
    const s = pos.state;
    const p = s.board[r][c];
    const options = targets.filter((m) => m.tr === r && m.tc === c);
    if (selected && options.length) {
      if (options[0].promotion) askPromotion(options);
      else doMove(options[0]);
      return;
    }
    if (p && p.color === 'w') {
      if (selected && selected.r === r && selected.c === c) { selected = null; targets = []; }
      else {
        selected = { r, c };
        targets = LearnCore.movesFrom(stage, s, r, c);
        if (targets.length) say('');
        else if (!LearnCore.solo(stage) && inCheck(s)) say(`이 기물로는 체크를 풀 수 없어요. 다른 기물을 움직여 보세요.`, 'bad');
        else say(`이 ${eun(KO[p.type])} 지금 갈 수 있는 칸이 없어요.`, 'bad');
      }
    } else if (selected) {
      const sp = s.board[selected.r][selected.c];
      if (!LearnCore.solo(stage)) {
        const txt = Tutor.illegal(s, selected.r, selected.c, r, c).replace(/<div class="t-head">.*?<\/div>/, '').replace(/<[^>]+>/g, '');
        say('🚫 ' + txt, 'bad');
      } else say(`🚫 ${eun(KO[sp.type])} 그 칸으로 갈 수 없어요. ${HOW[sp.type]}`, 'bad');
    } else if (p) {
      say(`상대 ${ieyo(KO[p.type])}. ${LearnCore.solo(stage) ? '이 기물은 움직이지 않아요.' : '흑 기물은 움직일 수 없어요.'}`);
    }
    render();
  }

  function askPromotion(options) {
    const box = $('promo-choices');
    box.innerHTML = '';
    for (const t of 'qrbn') {
      const b = document.createElement('button');
      b.innerHTML = `<span class="piece w">${GLYPH[t]}</span>${KO[t]}`;
      b.addEventListener('click', () => { $('promo').classList.add('hidden'); doMove(options.find((m) => m.promotion === t)); });
      box.appendChild(b);
    }
    $('promo').classList.remove('hidden');
  }

  function doMove(m) {
    const before = pos;
    const res = LearnCore.play(stage, pos, m);
    history.push(before);
    pos = res;
    last = m; selected = null; targets = []; hintMove = null;
    moves++;
    counter();
    if (res.status === 'win') {
      say('🎉 성공!', 'good');
      render();
      busy = true;
      setTimeout(win, 550);
    } else if (res.status === 'fail') {
      busy = true;
      if (LearnCore.solo(stage)) {
        // 위험한 칸: 처음부터 다시
        danger = res.danger;
        say('😵 ' + res.why + ' 처음부터 다시 해 봐요.', 'bad');
        render();
        setTimeout(() => { restart(); say('😵 ' + res.why + ' 다시 해 봐요!', 'bad'); }, 1500);
      } else {
        mistakes++;
        counter();
        say('🤔 ' + res.why + ' 다시 생각해 봐요.', 'bad');
        render();
        setTimeout(() => { pos = before; history.pop(); last = null; busy = false; render(); }, 1300);
      }
    } else {
      say(pos.stars.size ? `좋아요! 남은 ⭐ ${pos.stars.size}개` : '좋아요! 계속해요.', 'good');
      render();
    }
  }

  function score() {
    let n;
    if (LearnCore.solo(stage)) n = !par || moves <= par ? 3 : moves <= par + 2 ? 2 : 1;
    else n = mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1;
    return usedHint ? Math.min(n, 2) : n;
  }

  function win() {
    const n = score();
    const first = !best[stage.idx];
    if (n > (best[stage.idx] || 0)) { best[stage.idx] = n; save(); }
    $('win-stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < n ? '' : 'off'}">⭐</span>`).join('');
    const lastOfChapter = stage.si === LESSONS[stage.ci].stages.length - 1;
    const end = stage.idx === flat.length - 1;
    $('win-title').textContent = end ? '🏆 100단계를 모두 깼어요!' : lastOfChapter ? `🎉 ${LESSONS[stage.ci].title} 장 완료!` : PRAISE[Math.floor(Math.random() * PRAISE.length)];
    const notes = [];
    if (LearnCore.solo(stage) && par) notes.push(moves <= par ? `가장 짧은 ${par}번 만에 해냈어요!` : `${moves}번 움직였어요. ${par}번 만에 할 수도 있어요.`);
    if (!LearnCore.solo(stage) && mistakes) notes.push(`${mistakes}번 틀렸어요. 한 번에 맞히면 별 세 개!`);
    if (usedHint) notes.push('힌트를 쓰면 별은 두 개까지예요.');
    if (end) notes.push('이제 컴퓨터와 진짜 게임을 해 봐요!');
    else if (first && lastOfChapter) notes.push(`다음은 ${LESSONS[stage.ci + 1].icon} ${LESSONS[stage.ci + 1].title}!`);
    $('win-text').textContent = notes.join(' ');
    $('win-next').textContent = end ? '게임하러 가기 →' : '다음 단계 →';
    $('win').classList.remove('hidden');
  }

  // ---------- 버튼 ----------
  $('btn-retry').addEventListener('click', () => { if (!$('win').classList.contains('hidden')) return; restart(); });
  $('btn-hint').addEventListener('click', () => {
    if (busy) return;
    const path = LearnCore.solve(stage, pos);
    if (!path) { say('여기서는 끝낼 수 없어요. "다시 하기"를 눌러 보세요.', 'bad'); return; }
    hintMove = path[0];
    usedHint = true;
    selected = null; targets = [];
    const p = pos.state.board[hintMove.fr][hintMove.fc];
    say(`💡 파란 테두리를 보세요. ${LearnCore.sqName(hintMove.fr, hintMove.fc)}의 ${eul(KO[p.type])} ${LearnCore.sqName(hintMove.tr, hintMove.tc)} 칸으로 옮겨 보세요.` + (hintMove.promotion ? ` ${ro(KO[hintMove.promotion])} 승진해요.` : ''), 'good');
    render();
  });
  $('btn-intro').addEventListener('click', showIntro);
  $('intro-go').addEventListener('click', () => $('intro').classList.add('hidden'));
  $('to-map').addEventListener('click', showMap);
  $('win-retry').addEventListener('click', () => { $('win').classList.add('hidden'); restart(); });
  $('win-next').addEventListener('click', () => {
    $('win').classList.add('hidden');
    if (stage.idx === flat.length - 1) location.href = 'index.html';
    else openStage(stage.idx + 1, true);
  });
  $('reset-progress').addEventListener('click', () => {
    if (confirm('지금까지 모은 별과 기록을 모두 지울까요?')) { best = {}; save(); showMap(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { selected = null; targets = []; render(); } });

  showMap();
})();
