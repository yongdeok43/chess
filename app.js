// 화면 표시와 사용자 조작
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME = { w: '백', b: '흑' };

const boardEl = document.getElementById('board');
const statusEl = document.getElementById('status');
const movesEl = document.getElementById('moves');
const promoEl = document.getElementById('promo');
const promoChoicesEl = document.getElementById('promo-choices');
const autoFlipEl = document.getElementById('auto-flip');

let history;       // [{ state, san, move, captured, key }]
let selected;      // { r, c } | null
let targets;       // 선택한 기물의 합법 수 목록
let flipped;
let result;        // 게임 종료 시 결과 문자열, 진행 중이면 null
let squares = [];  // squares[r][c] = 칸 요소
let config = { mode: 'pvp', level: 2, human: 'w', tutor: true, hidden: false };
let badSq = null, flashTimer = 0;
let hintMove = null;
const tutorEl = document.getElementById('tutor'), tutorOnEl = document.getElementById('tutor-on'), hiddenOnEl = document.getElementById('hidden-on');
const showTutor = (html) => { if (config.tutor) tutorEl.innerHTML = html; };
let thinking = false;
const vsAI = () => config.mode === 'ai';
const label = (c) => (vsAI() ? (c === config.human ? '당신' : '컴퓨터') : NAME[c]);
const aiTurn = () => vsAI() && !result && cur().turn !== config.human;

const cur = () => history[history.length - 1].state;

function newGame(cfg) {
  if (cfg) config = cfg;
  AIClient.cancel();
  thinking = false;
  const s = initialState();
  history = [{ state: s, key: positionKey(s) }];
  selected = null;
  targets = [];
  flipped = vsAI() && config.human === 'b';
  result = null;
  hintMove = null;
  tutorOnEl.checked = config.tutor;
  hiddenOnEl.checked = config.hidden;
  tutorEl.classList.toggle('hidden', !config.tutor);
  showTutor(Tutor.intro(config.hidden));
  buildBoard();
  render();
  maybeAI();
}

function maybeAI() {
  if (!aiTurn() || thinking) return;
  thinking = true;
  render();
  const s = cur(), started = Date.now();
  AIClient.request(aiPayload(history, config.level)).then(({ id, move }) => {
    if (!AIClient.isCurrent(id)) return;
    setTimeout(() => {
      if (!AIClient.isCurrent(id) || cur() !== s || result) return;
      thinking = false;
      const m = matchMove(s, move);
      if (m) doMove(m); else render();
    }, Math.max(0, 500 - (Date.now() - started)));
  });
}

function buildBoard() {
  boardEl.innerHTML = '';
  squares = Array.from({ length: 8 }, () => Array(8));
  for (let i = 0; i < 64; i++) {
    const dr = Math.floor(i / 8), dc = i % 8;
    const r = flipped ? 7 - dr : dr, c = flipped ? 7 - dc : dc;
    const el = document.createElement('div');
    el.dataset.r = r;
    el.dataset.c = c;
    el.addEventListener('click', () => onSquareClick(r, c));
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drag-over'); tryMove(r, c); });
    squares[r][c] = el;
    boardEl.appendChild(el);
  }
}

function render() {
  const s = cur();
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const el = squares[r][c];
      el.innerHTML = '';
      const dr = flipped ? 7 - r : r, dc = flipped ? 7 - c : c;
      if (dc === 0) el.appendChild(coord('rank', 8 - r));
      if (dr === 7) el.appendChild(coord('file', 'abcdefgh'[c]));
      const p = s.board[r][c];
      if (p) {
        const span = document.createElement('span');
        span.className = 'piece ' + p.color;
        span.textContent = GLYPH[p.type];
        if (!result && !thinking && !aiTurn() && p.color === s.turn) {
          span.draggable = true;
          span.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/plain', '');
            e.dataTransfer.effectAllowed = 'move';
            select(r, c);
            renderHighlights();
          });
        }
        el.appendChild(span);
      }
    }
  renderHighlights();
  renderStatus();
  renderMoves();
  renderBars();
}

function coord(kind, text) {
  const s = document.createElement('span');
  s.className = 'coord ' + kind;
  s.textContent = text;
  return s;
}

function renderHighlights() {
  const s = cur();
  const last = history[history.length - 1].move;
  const king = !result || result.includes('체크메이트') ? checkedKing(s) : null;
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const cls = ['sq', (r + c) % 2 === 0 ? 'light' : 'dark'];
      if (last && ((last.fr === r && last.fc === c) || (last.tr === r && last.tc === c))) cls.push('last');
      if (selected && selected.r === r && selected.c === c) cls.push('selected');
      const t = !config.hidden && targets.find((m) => m.tr === r && m.tc === c);
      if (badSq && badSq.r === r && badSq.c === c) cls.push('bad');
      if (t) {
        cls.push('target');
        if (s.board[r][c] || t.enPassant) cls.push('capture');
      }
      if (king && king.r === r && king.c === c) cls.push('check');
      if (hintMove && ((hintMove.fr === r && hintMove.fc === c) || (hintMove.tr === r && hintMove.tc === c))) cls.push('hint');
      squares[r][c].className = cls.join(' ');
    }
}

function checkedKing(s) {
  if (!inCheck(s)) return null;
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const p = s.board[r][c];
      if (p && p.type === 'k' && p.color === s.turn) return { r, c };
    }
  return null;
}

function renderStatus() {
  const s = cur();
  statusEl.classList.toggle('over', !!result);
  const check = inCheck(s) ? ' · 체크!' : '';
  if (result) statusEl.textContent = result;
  else if (thinking) statusEl.textContent = '컴퓨터가 생각하는 중…' + check;
  else if (vsAI()) statusEl.textContent = (s.turn === config.human ? '당신 차례' : '컴퓨터 차례') + ` (${NAME[s.turn]})` + check;
  else statusEl.textContent = NAME[s.turn] + ' 차례' + check;
  document.getElementById('mode').textContent = vsAI()
    ? `컴퓨터 대전 · ${LEVEL_NAME[config.level]} · 당신은 ${NAME[config.human]}`
    : '친구와 2인 대전';
  if (config.hidden) document.getElementById('mode').textContent += ' · 룰 히든';
  document.getElementById('btn-undo').disabled = history.length < 2 || (vsAI() && history.length < 3 && config.human === 'b');
  document.getElementById('btn-draw').disabled = !!result || vsAI();
  document.getElementById('btn-resign').disabled = !!result;
  document.getElementById('auto-flip-label').classList.toggle('hidden', vsAI());
  document.getElementById('btn-hint').classList.toggle('hidden', !config.tutor);
  document.getElementById('btn-hint').disabled = !!result || thinking || aiTurn();
}

function renderMoves() {
  movesEl.innerHTML = '';
  const sans = history.slice(1).map((h) => h.san);
  for (let i = 0; i < sans.length; i += 2) {
    const li = document.createElement('li');
    for (let j = i; j < Math.min(i + 2, sans.length); j++) {
      const sp = document.createElement('span');
      sp.textContent = sans[j];
      if (j === sans.length - 1) sp.className = 'cur';
      li.appendChild(sp);
    }
    movesEl.appendChild(li);
  }
  movesEl.scrollTop = movesEl.scrollHeight;
}

function renderBars() {
  const caps = { w: [], b: [] }; // caps.w = 백이 잡은 기물
  for (const h of history.slice(1)) if (h.captured) caps[opp(h.captured.color)].push(h.captured.type);
  const score = (arr) => arr.reduce((a, t) => a + VALUE[t], 0);
  const diff = score(caps.w) - score(caps.b);
  const bar = (color) => {
    const order = 'qrbnp';
    const list = caps[color].slice().sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const adv = color === 'w' ? diff : -diff;
    return `<span class="name">${NAME[color]}</span>` +
      `<span class="caps">${list.map((t) => GLYPH[t]).join('')}</span>` +
      (adv > 0 ? `<span class="adv">+${adv}</span>` : '');
  };
  const top = flipped ? 'w' : 'b', bottom = flipped ? 'b' : 'w';
  const topEl = document.getElementById('bar-top'), botEl = document.getElementById('bar-bottom');
  topEl.innerHTML = bar(top);
  botEl.innerHTML = bar(bottom);
  topEl.classList.toggle('active', !result && cur().turn === top);
  botEl.classList.toggle('active', !result && cur().turn === bottom);
}

function select(r, c) {
  selected = { r, c };
  targets = legalMovesFrom(cur(), r, c);
}

function deselect() {
  selected = null;
  targets = [];
}

function onSquareClick(r, c) {
  if (result || thinking || aiTurn()) return;
  const p = cur().board[r][c];
  if (selected && targets.some((m) => m.tr === r && m.tc === c)) {
    tryMove(r, c);
    return;
  }
  const same = selected && selected.r === r && selected.c === c;
  if (p && p.color === cur().turn && !same) {
    select(r, c);
    if (config.tutor) showTutor(Tutor.piece(cur(), r, c, config.hidden));
  } else if ((config.tutor || config.hidden) && selected && !same) {
    if (config.hidden) flashBad(r, c);
    if (config.tutor) showTutor(Tutor.illegal(cur(), selected.r, selected.c, r, c));
  } else {
    if (config.tutor && p) showTutor(Tutor.piece(cur(), r, c, config.hidden));
    deselect();
  }
  renderHighlights();
}

function tryMove(r, c) {
  if (result || thinking || aiTurn() || !selected) return;
  const options = targets.filter((m) => m.tr === r && m.tc === c);
  if (!options.length) {
    if (!(selected.r === r && selected.c === c)) {
      if (config.hidden) flashBad(r, c);
      if (config.tutor) showTutor(Tutor.illegal(cur(), selected.r, selected.c, r, c));
      if (config.tutor || config.hidden) { renderHighlights(); return; }
    }
    deselect(); renderHighlights(); return;
  }
  if (options[0].promotion) askPromotion(options);
  else doMove(options[0]);
}

function askPromotion(options) {
  const color = cur().turn;
  promoChoicesEl.innerHTML = '';
  for (const t of 'qrbn') {
    const b = document.createElement('button');
    b.innerHTML = `<span class="piece ${color}">${GLYPH[t]}</span>`;
    b.addEventListener('click', () => {
      promoEl.classList.add('hidden');
      doMove(options.find((m) => m.promotion === t));
    });
    promoChoicesEl.appendChild(b);
  }
  promoEl.classList.remove('hidden');
}

promoEl.addEventListener('click', (e) => {
  if (e.target === promoEl) { promoEl.classList.add('hidden'); deselect(); renderHighlights(); }
});

function doMove(m) {
  const before = cur();
  const san = toSAN(before, m, allLegalMoves(before));
  const { state, captured } = applyMove(before, m);
  history.push({ state, san, move: m, captured, key: positionKey(state) });
  deselect();
  hintMove = null;
  result = evaluate();
  showTutor(Tutor.move(before, m, state, captured, label(before.turn),
    { result, warnHanging: !vsAI() || before.turn === config.human }));
  if (!vsAI() && autoFlipEl.checked && !result) setFlip(state.turn === 'b');
  else render();
  maybeAI();
}

function evaluate() {
  const s = cur();
  if (allLegalMoves(s).length === 0) {
    return inCheck(s) ? `체크메이트! ${label(opp(s.turn))} 승리` : '스테일메이트 · 무승부';
  }
  if (s.halfmove >= 100) return '50수 규칙 · 무승부';
  const key = history[history.length - 1].key;
  if (history.filter((h) => h.key === key).length >= 3) return '3회 동형 반복 · 무승부';
  if (insufficientMaterial(s.board)) return '기물 부족 · 무승부';
  return null;
}

function setFlip(v) {
  if (flipped !== v) { flipped = v; buildBoard(); }
  render();
}

const setup = createSetup((cfg) => newGame(cfg));
document.getElementById('btn-new').addEventListener('click', () => setup.open(true));
document.getElementById('btn-undo').addEventListener('click', () => {
  if (history.length < 2) return;
  AIClient.cancel();
  thinking = false;
  history.pop();
  if (vsAI() && cur().turn !== config.human && history.length > 1) history.pop();
  deselect();
  result = null;
  hintMove = null;
  showTutor(Tutor.intro(config.hidden));
  if (!vsAI() && autoFlipEl.checked) setFlip(cur().turn === 'b');
  else render();
  maybeAI();
});
document.getElementById('btn-flip').addEventListener('click', () => setFlip(!flipped));
document.getElementById('btn-draw').addEventListener('click', () => {
  if (confirm('두 사람 모두 무승부에 합의했나요?')) { result = '합의 · 무승부'; deselect(); render(); }
});
document.getElementById('btn-resign').addEventListener('click', () => {
  const t = vsAI() ? config.human : cur().turn;
  if (confirm(vsAI() ? '정말 기권할까요?' : `${NAME[t]}이 기권할까요?`)) {
    AIClient.cancel(); thinking = false;
    result = `${label(t)} 기권 · ${label(opp(t))} 승리`; deselect(); render();
  }
});
document.getElementById('btn-hint').addEventListener('click', () => {
  if (!config.tutor || result || thinking || aiTurn()) return;
  const s = cur();
  tutorEl.innerHTML = '<div class="t-head"><span class="t-icon">💡</span>힌트를 찾는 중…</div>';
  AIClient.request(aiPayload(history, HINT_LEVEL)).then(({ id, move }) => {
    if (!AIClient.isCurrent(id) || cur() !== s) return;
    hintMove = matchMove(s, move);
    showTutor(Tutor.hint(s, hintMove));
    renderHighlights();
  });
});
document.getElementById('btn-rules').addEventListener('click', () => Tutor.openRules());
tutorOnEl.addEventListener('change', () => {
  config.tutor = tutorOnEl.checked;
  setup.save('tutor', config.tutor);
  hintMove = null;
  tutorEl.classList.toggle('hidden', !config.tutor);
  showTutor(Tutor.intro(config.hidden));
  render();
});
hiddenOnEl.addEventListener('change', () => {
  config.hidden = hiddenOnEl.checked;
  setup.save('hidden', config.hidden);
  showTutor(selected ? Tutor.piece(cur(), selected.r, selected.c, config.hidden) : Tutor.intro(config.hidden));
  render();
});

function flashBad(r, c) {
  badSq = { r, c };
  clearTimeout(flashTimer);
  statusEl.textContent = '❌ 둘 수 없는 수예요. 다시 생각해 보세요.';
  statusEl.classList.remove('bad'); void statusEl.offsetWidth; statusEl.classList.add('bad');
  renderHighlights();
  flashTimer = setTimeout(() => { badSq = null; statusEl.classList.remove('bad'); renderStatus(); renderHighlights(); }, 1400);
}
autoFlipEl.addEventListener('change', () => { if (!vsAI()) setFlip(autoFlipEl.checked && cur().turn === 'b'); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { promoEl.classList.add('hidden'); deselect(); renderHighlights(); }
});

newGame();
setup.open(false);
