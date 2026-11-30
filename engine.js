// 체스 규칙 엔진: 이동 생성, 체크 판정, 특수 규칙, 기보 표기
const FILES = 'abcdefgh';
const KNIGHT = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const KING = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const ROOK_DIRS = [[-1,0],[1,0],[0,-1],[0,1]];
const BISHOP_DIRS = [[-1,-1],[-1,1],[1,-1],[1,1]];

const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const opp = (c) => (c === 'w' ? 'b' : 'w');
const sqName = (r, c) => FILES[c] + (8 - r);

function initialState() {
  return fromFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
}

function fromFEN(fen) {
  const [placement, turn, cast, ep, half, full] = fen.split(' ');
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  placement.split('/').forEach((row, r) => {
    let c = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) c += +ch;
      else {
        board[r][c++] = { type: ch.toLowerCase(), color: ch === ch.toUpperCase() ? 'w' : 'b' };
      }
    }
  });
  return {
    board,
    turn,
    castling: { wK: cast.includes('K'), wQ: cast.includes('Q'), bK: cast.includes('k'), bQ: cast.includes('q') },
    ep: ep === '-' ? null : { r: 8 - +ep[1], c: FILES.indexOf(ep[0]) },
    halfmove: +(half || 0),
    fullmove: +(full || 1),
  };
}

function isAttacked(board, r, c, by) {
  const pr = by === 'w' ? r + 1 : r - 1;
  for (const dc of [-1, 1]) {
    const cc = c + dc;
    if (inB(pr, cc)) {
      const p = board[pr][cc];
      if (p && p.color === by && p.type === 'p') return true;
    }
  }
  for (const [dr, dc] of KNIGHT) {
    const rr = r + dr, cc = c + dc;
    if (inB(rr, cc)) {
      const p = board[rr][cc];
      if (p && p.color === by && p.type === 'n') return true;
    }
  }
  for (const [dr, dc] of KING) {
    const rr = r + dr, cc = c + dc;
    if (inB(rr, cc)) {
      const p = board[rr][cc];
      if (p && p.color === by && p.type === 'k') return true;
    }
  }
  const slide = (dirs, types) => {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (inB(rr, cc)) {
        const p = board[rr][cc];
        if (p) {
          if (p.color === by && types.includes(p.type)) return true;
          break;
        }
        rr += dr; cc += dc;
      }
    }
    return false;
  };
  return slide(ROOK_DIRS, 'rq') || slide(BISHOP_DIRS, 'bq');
}

function findKing(board, color) {
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) return { r, c };
    }
  return null;
}

function pseudoMoves(state, r, c) {
  const { board } = state;
  const p = board[r][c];
  if (!p) return [];
  const me = p.color;
  const moves = [];
  const add = (tr, tc, extra = {}) => moves.push({ fr: r, fc: c, tr, tc, ...extra });

  if (p.type === 'p') {
    const dir = me === 'w' ? -1 : 1;
    const start = me === 'w' ? 6 : 1;
    const last = me === 'w' ? 0 : 7;
    const pushPawn = (tr, tc, extra = {}) => {
      if (tr === last) for (const pr of 'qrbn') add(tr, tc, { ...extra, promotion: pr });
      else add(tr, tc, extra);
    };
    const one = r + dir;
    if (inB(one, c) && !board[one][c]) {
      pushPawn(one, c);
      if (r === start && !board[r + 2 * dir][c]) add(r + 2 * dir, c, { double: true });
    }
    for (const dc of [-1, 1]) {
      const cc = c + dc;
      if (!inB(one, cc)) continue;
      const t = board[one][cc];
      if (t && t.color !== me) pushPawn(one, cc);
      else if (!t && state.ep && state.ep.r === one && state.ep.c === cc) add(one, cc, { enPassant: true });
    }
    return moves;
  }

  const step = (dirs) => {
    for (const [dr, dc] of dirs) {
      const rr = r + dr, cc = c + dc;
      if (!inB(rr, cc)) continue;
      const t = board[rr][cc];
      if (!t || t.color !== me) add(rr, cc);
    }
  };
  const slide = (dirs) => {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (inB(rr, cc)) {
        const t = board[rr][cc];
        if (!t) add(rr, cc);
        else {
          if (t.color !== me) add(rr, cc);
          break;
        }
        rr += dr; cc += dc;
      }
    }
  };

  switch (p.type) {
    case 'n': step(KNIGHT); break;
    case 'b': slide(BISHOP_DIRS); break;
    case 'r': slide(ROOK_DIRS); break;
    case 'q': slide(ROOK_DIRS); slide(BISHOP_DIRS); break;
    case 'k': {
      step(KING);
      const home = me === 'w' ? 7 : 0;
      const them = opp(me);
      if (r === home && c === 4 && !isAttacked(board, r, 4, them)) {
        const rook = (cc) => board[r][cc] && board[r][cc].type === 'r' && board[r][cc].color === me;
        if (state.castling[me + 'K'] && rook(7) && !board[r][5] && !board[r][6] &&
            !isAttacked(board, r, 5, them) && !isAttacked(board, r, 6, them)) {
          add(r, 6, { castle: 'K' });
        }
        if (state.castling[me + 'Q'] && rook(0) && !board[r][1] && !board[r][2] && !board[r][3] &&
            !isAttacked(board, r, 3, them) && !isAttacked(board, r, 2, them)) {
          add(r, 2, { castle: 'Q' });
        }
      }
      break;
    }
  }
  return moves;
}

function applyMove(state, m) {
  const board = state.board.map((row) => row.slice());
  const piece = board[m.fr][m.fc];
  const me = piece.color;
  let captured = board[m.tr][m.tc];
  if (m.enPassant) {
    captured = board[m.fr][m.tc];
    board[m.fr][m.tc] = null;
  }
  board[m.tr][m.tc] = m.promotion ? { type: m.promotion, color: me } : piece;
  board[m.fr][m.fc] = null;
  if (m.castle === 'K') { board[m.fr][5] = board[m.fr][7]; board[m.fr][7] = null; }
  if (m.castle === 'Q') { board[m.fr][3] = board[m.fr][0]; board[m.fr][0] = null; }

  const castling = { ...state.castling };
  if (piece.type === 'k') { castling[me + 'K'] = false; castling[me + 'Q'] = false; }
  const corners = { '7,0': 'wQ', '7,7': 'wK', '0,0': 'bQ', '0,7': 'bK' };
  for (const key of [m.fr + ',' + m.fc, m.tr + ',' + m.tc]) if (corners[key]) castling[corners[key]] = false;

  return {
    state: {
      board,
      turn: opp(me),
      castling,
      ep: m.double ? { r: (m.fr + m.tr) / 2, c: m.fc } : null,
      halfmove: piece.type === 'p' || captured ? 0 : state.halfmove + 1,
      fullmove: me === 'b' ? state.fullmove + 1 : state.fullmove,
    },
    captured,
  };
}

function legalMovesFrom(state, r, c) {
  const p = state.board[r][c];
  if (!p || p.color !== state.turn) return [];
  return pseudoMoves(state, r, c).filter((m) => {
    const { state: ns } = applyMove(state, m);
    const k = findKing(ns.board, p.color);
    return !isAttacked(ns.board, k.r, k.c, opp(p.color));
  });
}

function allLegalMoves(state) {
  const out = [];
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) out.push(...legalMovesFrom(state, r, c));
  return out;
}

function inCheck(state) {
  const k = findKing(state.board, state.turn);
  return isAttacked(state.board, k.r, k.c, opp(state.turn));
}

function toSAN(state, m, legal) {
  const piece = state.board[m.fr][m.fc];
  let san;
  if (m.castle) san = m.castle === 'K' ? 'O-O' : 'O-O-O';
  else {
    const capture = !!state.board[m.tr][m.tc] || m.enPassant;
    const dest = sqName(m.tr, m.tc);
    if (piece.type === 'p') {
      san = (capture ? FILES[m.fc] + 'x' : '') + dest + (m.promotion ? '=' + m.promotion.toUpperCase() : '');
    } else {
      const rivals = legal.filter((o) => o.tr === m.tr && o.tc === m.tc &&
        (o.fr !== m.fr || o.fc !== m.fc) && state.board[o.fr][o.fc].type === piece.type);
      let dis = '';
      if (rivals.length) {
        if (!rivals.some((o) => o.fc === m.fc)) dis = FILES[m.fc];
        else if (!rivals.some((o) => o.fr === m.fr)) dis = String(8 - m.fr);
        else dis = sqName(m.fr, m.fc);
      }
      san = piece.type.toUpperCase() + dis + (capture ? 'x' : '') + dest;
    }
  }
  const { state: ns } = applyMove(state, m);
  if (inCheck(ns)) san += allLegalMoves(ns).length ? '+' : '#';
  return san;
}

function positionKey(state) {
  let s = '';
  for (const row of state.board)
    for (const p of row) s += p ? (p.color === 'w' ? p.type.toUpperCase() : p.type) : '.';
  const cs = ['wK', 'wQ', 'bK', 'bQ'].filter((k) => state.castling[k]).join('');
  const epUsable = state.ep && allLegalMoves(state).some((m) => m.enPassant);
  return s + ' ' + state.turn + ' ' + cs + ' ' + (epUsable ? sqName(state.ep.r, state.ep.c) : '-');
}

function insufficientMaterial(board) {
  const others = [];
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type !== 'k') others.push({ ...p, sq: (r + c) % 2 });
    }
  if (others.length === 0) return true;
  if (others.length === 1 && 'bn'.includes(others[0].type)) return true;
  if (others.every((p) => p.type === 'b') && others.every((p) => p.sq === others[0].sq)) return true;
  return false;
}

if (typeof module !== 'undefined') {
  module.exports = { initialState, fromFEN, allLegalMoves, legalMovesFrom, pseudoMoves, isAttacked, applyMove, inCheck, toSAN, positionKey, insufficientMaterial };
}
