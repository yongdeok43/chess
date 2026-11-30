// 규칙 도우미: 기물 움직임, 둘 수 없는 이유, 방금 둔 수를 쉬운 말로 설명한다.
const Tutor = (() => {
  const KO = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' };
  const ICON = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };
  const POINT = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const COLOR = { w: '백', b: '흑' };
  const HOW = {
    p: '앞으로 한 칸 전진합니다. 처음 자리에서는 두 칸도 갈 수 있습니다. 상대 기물은 대각선 앞 한 칸에 있을 때만 잡을 수 있고, 뒤로는 못 갑니다.',
    n: 'L자 모양으로 움직입니다. 한 방향으로 두 칸, 옆으로 한 칸입니다. 다른 기물을 뛰어넘을 수 있는 유일한 기물입니다.',
    b: '대각선으로 원하는 만큼 갑니다. 다른 기물을 뛰어넘지 못하고, 처음 놓인 색의 칸에만 머뭅니다.',
    r: '가로나 세로로 원하는 만큼 갑니다. 다른 기물을 뛰어넘지 못합니다. 킹과 함께 캐슬링을 할 수 있습니다.',
    q: '가로, 세로, 대각선 어느 방향으로든 원하는 만큼 갑니다. 가장 강한 기물입니다.',
    k: '어느 방향으로든 한 칸씩 갑니다. 상대가 공격하는 칸으로는 갈 수 없습니다. 킹이 피할 수 없이 공격받으면(체크메이트) 집니다.',
  };

  const sq = (r, c) => 'abcdefgh'[c] + (8 - r);
  // 마지막 글자의 받침: 0 없음, 8 ㄹ, 그 밖은 받침 있음. 숫자는 읽는 소리(영, 일, 이, 삼...) 기준
  const DIGIT_JONG = [21, 8, 0, 16, 0, 0, 1, 8, 8, 0];
  const jong = (w) => {
    const ch = w[w.length - 1];
    if (/[0-9]/.test(ch)) return DIGIT_JONG[+ch];
    const code = ch.charCodeAt(0) - 0xac00;
    return code >= 0 && code < 11172 ? code % 28 : 0;
  };
  const hasBatchim = (w) => jong(w) !== 0;
  const eun = (w) => w + (hasBatchim(w) ? '은' : '는');
  const eul = (w) => w + (hasBatchim(w) ? '을' : '를');
  const ro = (w) => w + (hasBatchim(w) && jong(w) !== 8 ? '으로' : '로');
  const esc = (s) => String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

  function card(icon, title, lines) {
    return `<div class="t-head"><span class="t-icon">${icon}</span>${esc(title)}</div>` +
      lines.map(([kind, text]) => `<div class="t-line ${kind}">${esc(text)}</div>`).join('');
  }

  const kingPos = (board, color) => {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) return { r, c };
    }
    return null;
  };

  // 캐슬링을 지금 못 하는 이유 (권리가 남아 있을 때만)
  function castleBlockers(state, color) {
    const out = [];
    const r = color === 'w' ? 7 : 0, them = color === 'w' ? 'b' : 'w', b = state.board;
    const sides = [['K', '킹 쪽', [5, 6], [5, 6]], ['Q', '퀸 쪽', [1, 2, 3], [3, 2]]];
    for (const [key, name, empty, pass] of sides) {
      if (!state.castling[color + key]) continue;
      if (empty.some((c) => b[r][c])) out.push(`${name} 캐슬링: 킹과 룩 사이에 기물이 있어 아직 못 합니다.`);
      else if (isAttacked(b, r, 4, them)) out.push(`${name} 캐슬링: 체크 상태에서는 캐슬링할 수 없습니다.`);
      else if (pass.some((c) => isAttacked(b, r, c, them))) out.push(`${name} 캐슬링: 킹이 지나가거나 도착할 칸을 상대가 공격하고 있어 못 합니다.`);
    }
    return out;
  }

  function intro(hidden) {
    const lines = [
      ['info', '기물을 누르면 움직이는 방법을 알려 드립니다.'],
      ['info', '갈 수 없는 칸을 누르면 왜 안 되는지 설명합니다.'],
      ['info', '막히면 "힌트" 버튼을 눌러 보세요.'],
    ];
    if (hidden) lines.unshift(['warn', '룰 히든 모드: 갈 수 있는 칸이 표시되지 않습니다. 규칙을 떠올리며 직접 찾아 두세요.']);
    return card('💡', '규칙 도우미', lines);
  }

  function piece(state, r, c, hidden) {
    const p = state.board[r][c];
    if (!p) return '';
    const name = KO[p.type];
    const lines = [['info', HOW[p.type]]];
    if (p.type !== 'k') lines.push(['info', `가치: 약 ${POINT[p.type]}점`]);
    if (p.color !== state.turn) {
      lines.push(['info', `상대(${COLOR[p.color]})의 기물입니다.`]);
      return card(ICON[p.type], `${COLOR[p.color]} ${name} (${sq(r, c)})`, lines);
    }
    const legal = legalMovesFrom(state, r, c);
    const pseudo = pseudoMoves(state, r, c);
    const check = inCheck(state);
    if (check) lines.push(['warn', '지금 체크입니다! 킹을 피하거나, 공격을 막거나, 공격하는 기물을 잡아야 합니다.']);
    if (!legal.length) {
      if (!pseudo.length) lines.push(['warn', '길이 막혀 있어 지금은 갈 수 있는 칸이 없습니다.']);
      else if (check) lines.push(['warn', `이 ${name}${p.type === 'n' ? '로' : '으로'}는 체크를 풀 수 없습니다. 다른 기물을 움직이세요.`]);
      else lines.push(['warn', `이 ${name}${hasBatchim(name) ? '이' : '가'} 움직이면 뒤에 있는 킹이 공격받게 됩니다(핀). 그래서 움직일 수 없습니다.`]);
    } else {
      const caps = legal.filter((m) => state.board[m.tr][m.tc] || m.enPassant).length;
      if (hidden) lines.push(['good', '이 기물은 지금 움직일 수 있습니다. 갈 수 있는 칸은 직접 찾아보세요.']);
      else lines.push(['good', `갈 수 있는 칸 ${new Set(legal.map((m) => m.tr * 8 + m.tc)).size}곳` + (caps ? `, 그중 ${caps}곳은 상대 기물을 잡는 칸입니다.` : '')]);
      if (!check && pseudo.length > legal.length && p.type !== 'k') lines.push(['warn', '일부 칸은 킹을 위험하게 만들어서 갈 수 없습니다(핀).']);
      if (check) lines.push(['info', hidden ? '체크를 풀 수 있는 수만 둘 수 있습니다.' : '체크를 풀 수 있는 칸만 표시됩니다.']);
    }
    if (p.type === 'p') {
      if (legal.some((m) => m.double)) lines.push(['good', '처음 자리라서 두 칸 전진할 수 있습니다.']);
      if (legal.some((m) => m.enPassant)) lines.push(['good', '앙파상 가능! 방금 두 칸 전진한 상대 폰을 대각선으로 지나가며 잡을 수 있습니다.']);
      if (legal.some((m) => m.promotion)) lines.push(['good', '끝 줄에 도착하면 퀸, 룩, 비숍, 나이트 중 하나로 승진합니다.']);
    }
    if (p.type === 'k') {
      if (legal.some((m) => m.castle)) lines.push(['good', '캐슬링 가능! 킹을 룩 쪽으로 두 칸 옮기면 룩이 킹 반대편으로 넘어옵니다.']);
      castleBlockers(state, p.color).forEach((t) => lines.push(['info', t]));
      if (pseudo.length > legal.length) lines.push(['info', '상대가 공격하는 칸으로는 갈 수 없습니다.']);
    }
    return card(ICON[p.type], `${name} (${sq(r, c)})`, lines);
  }

  function illegal(state, fr, fc, tr, tc) {
    const p = state.board[fr][fc];
    const name = KO[p.type];
    const title = `${sq(fr, fc)} → ${sq(tr, tc)}: 둘 수 없는 수`;
    const say = (t) => card('🚫', title, [['warn', t]]);
    const target = state.board[tr][tc];
    if (target && target.color === p.color) return say('자기 기물이 있는 칸으로는 갈 수 없습니다.');
    if (pseudoMoves(state, fr, fc).some((m) => m.tr === tr && m.tc === tc)) {
      if (p.type === 'k') return say('킹은 상대가 공격하고 있는 칸으로 갈 수 없습니다.');
      if (inCheck(state)) return say('이 수로는 체크가 풀리지 않습니다. 킹이 계속 공격받게 됩니다.');
      return say(`이 ${name}${hasBatchim(name) ? '이' : '가'} 움직이면 킹이 공격받게 됩니다(핀). 자기 킹을 위험하게 만드는 수는 둘 수 없습니다.`);
    }
    const dr = tr - fr, dc = tc - fc, adr = Math.abs(dr), adc = Math.abs(dc);
    const fwd = p.color === 'w' ? -1 : 1;
    if (p.type === 'p') {
      if (dr * fwd <= 0) return say('폰은 뒤나 옆으로 갈 수 없고, 앞으로만 갑니다.');
      if (dc === 0) {
        if (adr === 1 && target) return say('폰은 바로 앞에 기물이 있으면 전진할 수 없습니다. 폰은 앞으로는 잡지 못하고 대각선으로만 잡습니다.');
        if (adr === 2) {
          const start = p.color === 'w' ? 6 : 1;
          if (fr !== start) return say('두 칸 전진은 폰이 처음 자리에 있을 때만 할 수 있습니다.');
          return say('가는 길이나 도착할 칸에 기물이 있어서 두 칸 전진할 수 없습니다.');
        }
      }
      if (adc === 1 && adr === 1 && !target) return say('폰은 잡을 상대 기물이 있을 때만 대각선으로 갈 수 있습니다.');
      return say('폰은 앞으로 한 칸(처음엔 두 칸)만 가고, 잡을 때만 대각선 앞으로 갑니다.');
    }
    if (p.type === 'k' && dr === 0 && adc === 2) {
      const reasons = castleBlockers(state, p.color);
      const side = dc > 0 ? 'K' : 'Q';
      if (!state.castling[p.color + side]) return say('그쪽 킹이나 룩이 이미 한 번 움직여서 캐슬링할 수 없습니다.');
      return say(reasons.find((t) => t.startsWith(side === 'K' ? '킹 쪽' : '퀸 쪽')) || '지금은 캐슬링할 수 없습니다.');
    }
    const line = dr === 0 || dc === 0, diag = adr === adc;
    const shapeOk = { n: (adr === 1 && adc === 2) || (adr === 2 && adc === 1), b: diag, r: line, q: line || diag, k: adr <= 1 && adc <= 1 }[p.type];
    if (shapeOk) return say('가는 길에 다른 기물이 있어 지나갈 수 없습니다. 기물을 뛰어넘을 수 있는 건 나이트뿐입니다.');
    return say(`${eun(name)} 그렇게 움직일 수 없습니다. ${HOW[p.type]}`);
  }

  function move(before, m, after, captured, who, opts = {}) {
    const p = before.board[m.fr][m.fc];
    const name = KO[p.type];
    const lines = [];
    if (m.castle) lines.push(['good', `캐슬링! 킹이 ${m.castle === 'K' ? '오른쪽(킹 쪽)' : '왼쪽(퀸 쪽)'}으로 두 칸 가고 룩이 킹 옆으로 넘어왔습니다. 킹을 안전한 곳에 두고 룩을 싸움에 내보내는 수입니다.`]);
    if (m.enPassant) lines.push(['good', '앙파상! 두 칸 전진해 옆에 선 상대 폰을, 한 칸만 전진한 것처럼 보고 대각선으로 잡았습니다.']);
    if (captured && !m.enPassant) lines.push(['good', `상대 ${eul(KO[captured.type])} 잡았습니다 (${POINT[captured.type]}점).`]);
    if (m.promotion) lines.push(['good', `폰이 끝 줄에 도착해 ${ro(KO[m.promotion])} 승진했습니다.`]);
    const mate = opts.result && opts.result.includes('체크메이트');
    if (mate) lines.push(['warn', '체크메이트! 킹이 공격받는데 피하거나 막을 방법이 없어 게임이 끝났습니다.']);
    else if (opts.result && opts.result.includes('스테일메이트')) lines.push(['warn', '스테일메이트: 체크는 아니지만 둘 수 있는 수가 하나도 없어서 무승부입니다.']);
    else if (opts.result) lines.push(['info', opts.result]);
    else if (inCheck(after)) lines.push(['warn', `체크! ${COLOR[after.turn]} 킹이 공격받고 있습니다. 다음 수에 반드시 체크를 풀어야 합니다.`]);
    if (opts.warnHanging && !opts.result && !m.castle) {
      const moved = after.board[m.tr][m.tc];
      if (moved.type !== 'k' && isAttacked(after.board, m.tr, m.tc, after.turn) && !isAttacked(after.board, m.tr, m.tc, moved.color))
        lines.push(['warn', `주의: ${sq(m.tr, m.tc)}의 ${eun(KO[moved.type])} 상대에게 공격받는데 지켜 주는 기물이 없습니다.`]);
    }
    if (!lines.length) lines.push(['info', HOW[p.type]]);
    return card(ICON[p.type], `${who}: ${name} ${sq(m.fr, m.fc)} → ${sq(m.tr, m.tc)}`, lines);
  }

  function hint(state, m) {
    if (!m) return card('💡', '힌트', [['info', '추천할 수를 찾지 못했습니다.']]);
    const p = state.board[m.fr][m.fc];
    const lines = [['good', `${sq(m.fr, m.fc)}의 ${eul(KO[p.type])} ${ro(sq(m.tr, m.tc))} 옮겨 보세요.`]];
    const t = state.board[m.tr][m.tc];
    if (t) lines.push(['info', `상대 ${eul(KO[t.type])} 잡을 수 있습니다.`]);
    const after = applyMove(state, m).state;
    if (inCheck(after)) lines.push(['info', '상대 킹에게 체크를 거는 수입니다.']);
    lines.push(['info', '판에 초록색으로 표시했습니다.']);
    return card('💡', '힌트', lines);
  }

  const RULES = [
    ['목표', '상대 킹을 피할 곳 없이 공격하면(체크메이트) 이깁니다. 백이 먼저 두고, 한 번에 한 수씩 번갈아 둡니다.'],
    [ICON.p + ' 폰', HOW.p + ' 끝 줄에 도착하면 퀸, 룩, 비숍, 나이트 중 하나로 승진합니다.'],
    [ICON.n + ' 나이트', HOW.n],
    [ICON.b + ' 비숍', HOW.b],
    [ICON.r + ' 룩', HOW.r],
    [ICON.q + ' 퀸', HOW.q],
    [ICON.k + ' 킹', HOW.k],
    ['잡기', '상대 기물이 있는 칸으로 옮기면 그 기물을 잡습니다. 자기 기물은 잡을 수 없습니다.'],
    ['체크', '킹이 공격받는 상태입니다. 킹을 옮기거나, 사이를 막거나, 공격하는 기물을 잡아서 반드시 바로 풀어야 합니다. 자기 킹을 공격받게 만드는 수는 둘 수 없습니다.'],
    ['캐슬링', '킹과 룩이 한 번도 움직이지 않았고 둘 사이가 비어 있을 때, 킹을 룩 쪽으로 두 칸 옮기고 룩을 킹 반대편으로 넘깁니다. 체크 중이거나 킹이 지나가는 칸이 공격받으면 할 수 없습니다.'],
    ['앙파상', '상대 폰이 두 칸 전진해 내 폰 바로 옆에 섰다면, 바로 다음 수에 한해 그 폰이 한 칸만 왔다고 보고 대각선으로 잡을 수 있습니다.'],
    ['무승부', '둘 수 있는 수가 없지만 체크가 아닐 때(스테일메이트), 같은 국면이 세 번 나올 때, 50수 동안 폰 이동과 잡기가 없을 때, 체크메이트할 기물이 부족할 때 무승부입니다.'],
    ['기물 가치', '폰 1점, 나이트 3점, 비숍 3점, 룩 5점, 퀸 9점. 킹은 값을 매길 수 없습니다. 기물을 바꿀 때 참고하세요.'],
  ];

  function openRules() {
    let el = document.getElementById('rules');
    if (!el) {
      el = document.createElement('div');
      el.className = 'modal hidden';
      el.id = 'rules';
      el.innerHTML = `<div class="modal-box rules-box"><h2>체스 규칙</h2><div class="rules-list">${
        RULES.map(([h, t]) => `<div class="rule"><b>${h}</b><p>${esc(t)}</p></div>`).join('')
      }</div><div class="setup-actions"><button class="primary" id="rules-close">닫기</button></div></div>`;
      document.body.appendChild(el);
      el.addEventListener('click', (e) => { if (e.target === el) el.classList.add('hidden'); });
      el.querySelector('#rules-close').addEventListener('click', () => el.classList.add('hidden'));
    }
    el.classList.remove('hidden');
  }

  return { intro, piece, illegal, move, hint, openRules };
})();

if (typeof module !== 'undefined') module.exports = Tutor;
