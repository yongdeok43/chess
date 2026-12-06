// 배우기 모드 규칙: 단계 시작 국면, 둘 수 있는 수, 성공·실패 판정, 최단 풀이 탐색
const LearnCore = (() => {
  const E = typeof module !== 'undefined' && typeof fromFEN === 'undefined' ? require('./engine.js') : null;
  const F = E || { fromFEN, legalMovesFrom, pseudoMoves, applyMove, isAttacked, inCheck, allLegalMoves };

  const sqIdx = (s) => ({ r: 8 - +s[1], c: 'abcdefgh'.indexOf(s[0]) });
  const sqName = (r, c) => 'abcdefgh'[c] + (8 - r);
  const uci = (m) => sqName(m.fr, m.fc) + sqName(m.tr, m.tc) + (m.promotion || '');
  // 별 모으기·잡기 단계는 백만 두는 "혼자 연습" 국면
  const solo = (stage) => stage.goal === 'stars' || stage.goal === 'capture';

  function start(stage) {
    const fen = stage.fen.includes(' ') ? stage.fen : stage.fen + ' w - - 0 1';
    const state = F.fromFEN(fen);
    const stars = new Set((stage.stars || []).map((s) => { const q = sqIdx(s); return q.r * 8 + q.c; }));
    return { state, stars };
  }

  function movesFrom(stage, state, r, c) {
    const p = state.board[r][c];
    if (!p || p.color !== 'w') return [];
    if (solo(stage)) return F.pseudoMoves(state, r, c).filter((m) => !m.castle);
    return F.legalMovesFrom(state, r, c);
  }

  function allMoves(stage, state) {
    const out = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) out.push(...movesFrom(stage, state, r, c));
    return out;
  }

  const blackLeft = (board) => board.some((row) => row.some((p) => p && p.color === 'b'));

  // 수를 둔 결과: { state, stars, status: 'go' | 'win' | 'fail', why }
  function play(stage, pos, m) {
    const { state: ns } = F.applyMove(pos.state, m);
    if (solo(stage)) {
      ns.turn = 'w';
      ns.ep = null;
      const stars = new Set(pos.stars);
      stars.delete(m.tr * 8 + m.tc);
      if (stage.safe && F.isAttacked(ns.board, m.tr, m.tc, 'b')) {
        return { state: ns, stars, status: 'fail', why: '앗! 그 칸은 상대 기물이 노리고 있어서 잡히고 말아요.', danger: { r: m.tr, c: m.tc } };
      }
      const done = stage.goal === 'stars' ? stars.size === 0 : !blackLeft(ns.board);
      return { state: ns, stars, status: done ? 'win' : 'go' };
    }
    const res = (status, why) => ({ state: ns, stars: pos.stars, status, why });
    const check = F.inCheck(ns);
    const mated = check && F.allLegalMoves(ns).length === 0;
    switch (stage.goal) {
      case 'move':
        return stage.sol.includes(uci(m)) ? res('win') : res('fail', '그 수도 둘 수는 있지만, 이번 문제의 정답은 아니에요.');
      case 'check':
        return check ? res('win') : res('fail', '흑 킹이 공격받지 않아요. 체크가 아니에요.');
      case 'escape':
        return res('win');
      case 'mate':
        if (mated) return res('win');
        if (check) return res('fail', '체크는 맞지만 흑 킹이 피하거나 막을 방법이 있어요.');
        if (!F.allLegalMoves(ns).length) return res('fail', '스테일메이트! 흑이 둘 수가 없지만 체크가 아니라 무승부가 돼요.');
        return res('fail', '체크메이트가 아니에요. 흑 킹을 공격해야 해요.');
    }
    return res('fail', '');
  }

  // 혼자 연습 단계의 최단 풀이(수 목록). 못 찾으면 null
  function solve(stage, pos, limit = 300000) {
    if (!solo(stage)) {
      const ms = allMoves(stage, pos.state);
      const win = ms.find((m) => play(stage, pos, m).status === 'win');
      return win ? [win] : null;
    }
    const key = (p) => p.state.board.map((row) => row.map((x) => (x ? (x.color === 'w' ? x.type.toUpperCase() : x.type) : '.')).join('')).join('') + [...p.stars].sort().join(',');
    const seen = new Set([key(pos)]);
    let frontier = [{ pos, path: [] }];
    while (frontier.length && seen.size < limit) {
      const next = [];
      for (const { pos: p, path } of frontier) {
        for (const m of allMoves(stage, p.state)) {
          const r = play(stage, p, m);
          if (r.status === 'fail') continue;
          if (r.status === 'win') return [...path, m];
          const k = key(r);
          if (seen.has(k)) continue;
          seen.add(k);
          next.push({ pos: r, path: [...path, m] });
        }
      }
      frontier = next;
    }
    return null;
  }

  return { start, movesFrom, allMoves, play, solve, solo, uci, sqName };
})();

if (typeof module !== 'undefined') module.exports = LearnCore;
