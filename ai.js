// 컴퓨터 상대 엔진. 0x88 보드, 알파베타 탐색, 치환표, 정지 탐색을 사용한다.
// 함수 전체를 문자열로 만들어 Web Worker 안에서 실행하므로 바깥 변수에 의존하지 않는다.
function chessAI(workerSelf) {
  'use strict';
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const TYPE_IDX = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
  const TYPE_CHAR = ' pnbrqk';
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const N_D = [-33, -31, -18, -14, 14, 18, 31, 33];
  const B_D = [-17, -15, 15, 17];
  const R_D = [-16, -1, 1, 16];
  const K_D = [-17, -16, -15, -1, 1, 15, 16, 17];
  const CAP = 1, EP = 2, CASTLE = 4, DOUBLE = 8;
  const MATE = 30000, INF = 32000, MAXPLY = 64;

  const board = new Int8Array(128);
  let side = 0, castle = 0, ep = -1, half = 0;
  const kingSq = [0, 0];
  let hashLo = 0, hashHi = 0;

  // ----- 조브리스트 해시 -----
  let seed = 0x2545f491;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
  const zPL = new Int32Array(16 * 128), zPH = new Int32Array(16 * 128);
  const zCL = new Int32Array(16), zCH = new Int32Array(16);
  const zEL = new Int32Array(128), zEH = new Int32Array(128);
  for (let i = 0; i < 16 * 128; i++) { zPL[i] = rnd(); zPH[i] = rnd(); }
  for (let i = 0; i < 16; i++) { zCL[i] = rnd(); zCH[i] = rnd(); }
  for (let i = 0; i < 128; i++) { zEL[i] = rnd(); zEH[i] = rnd(); }
  const zSL = rnd(), zSH = rnd();
  const xorPiece = (p, sq) => { hashLo ^= zPL[p * 128 + sq]; hashHi ^= zPH[p * 128 + sq]; };

  const CR = new Int8Array(128).fill(15);
  CR[116] = 12; CR[119] = 14; CR[112] = 13; CR[4] = 3; CR[7] = 11; CR[0] = 7;

  function setup(st) {
    board.fill(0);
    hashLo = 0; hashHi = 0;
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const p = st.board[r][c];
        if (!p) continue;
        const code = TYPE_IDX[p.type] | (p.color === 'b' ? 8 : 0);
        const sq = r * 16 + c;
        board[sq] = code;
        xorPiece(code, sq);
        if (p.type === 'k') kingSq[p.color === 'b' ? 1 : 0] = sq;
      }
    side = st.turn === 'b' ? 1 : 0;
    if (side) { hashLo ^= zSL; hashHi ^= zSH; }
    castle = (st.castling.wK ? 1 : 0) | (st.castling.wQ ? 2 : 0) | (st.castling.bK ? 4 : 0) | (st.castling.bQ ? 8 : 0);
    hashLo ^= zCL[castle]; hashHi ^= zCH[castle];
    ep = st.ep ? st.ep.r * 16 + st.ep.c : -1;
    if (ep !== -1) { hashLo ^= zEL[ep]; hashHi ^= zEH[ep]; }
    half = st.halfmove || 0;
  }

  function attacked(sq, by) {
    let s;
    if (by === 0) {
      s = sq + 15; if (!(s & 0x88) && board[s] === P) return true;
      s = sq + 17; if (!(s & 0x88) && board[s] === P) return true;
    } else {
      s = sq - 15; if (!(s & 0x88) && board[s] === (P | 8)) return true;
      s = sq - 17; if (!(s & 0x88) && board[s] === (P | 8)) return true;
    }
    const kn = N | by, kg = K | by, bi = B | by, ro = R | by, qu = Q | by;
    for (let i = 0; i < 8; i++) { s = sq + N_D[i]; if (!(s & 0x88) && board[s] === kn) return true; }
    for (let i = 0; i < 8; i++) { s = sq + K_D[i]; if (!(s & 0x88) && board[s] === kg) return true; }
    for (let i = 0; i < 4; i++) {
      const d = B_D[i]; s = sq + d;
      while (!(s & 0x88)) { const p = board[s]; if (p) { if (p === bi || p === qu) return true; break; } s += d; }
    }
    for (let i = 0; i < 4; i++) {
      const d = R_D[i]; s = sq + d;
      while (!(s & 0x88)) { const p = board[s]; if (p) { if (p === ro || p === qu) return true; break; } s += d; }
    }
    return false;
  }

  const enc = (from, to, promo, flag) => from | (to << 7) | (promo << 14) | (flag << 17);

  function gen(list, capsOnly) {
    let n = 0;
    const us = side * 8, them = us ^ 8;
    for (let from = 0; from < 128; from++) {
      if (from & 0x88) { from += 7; continue; }
      const p = board[from];
      if (!p || (p & 8) !== us) continue;
      const t = p & 7;
      if (t === P) {
        const dir = us ? 16 : -16, startRow = us ? 1 : 6, promoRow = us ? 7 : 0;
        const to = from + dir;
        if (!(to & 0x88) && !board[to]) {
          if ((to >> 4) === promoRow) { list[n++] = enc(from, to, Q, 0); list[n++] = enc(from, to, R, 0); list[n++] = enc(from, to, B, 0); list[n++] = enc(from, to, N, 0); }
          else if (!capsOnly) {
            list[n++] = enc(from, to, 0, 0);
            if ((from >> 4) === startRow && !board[to + dir]) list[n++] = enc(from, to + dir, 0, DOUBLE);
          }
        }
        for (let k = -1; k <= 1; k += 2) {
          const to2 = from + dir + k;
          if (to2 & 0x88) continue;
          const q = board[to2];
          if (q && (q & 8) === them) {
            if ((to2 >> 4) === promoRow) { list[n++] = enc(from, to2, Q, CAP); list[n++] = enc(from, to2, R, CAP); list[n++] = enc(from, to2, B, CAP); list[n++] = enc(from, to2, N, CAP); }
            else list[n++] = enc(from, to2, 0, CAP);
          } else if (to2 === ep) list[n++] = enc(from, to2, 0, CAP | EP);
        }
      } else if (t === N || t === K) {
        const D = t === N ? N_D : K_D;
        for (let i = 0; i < 8; i++) {
          const to = from + D[i];
          if (to & 0x88) continue;
          const q = board[to];
          if (!q) { if (!capsOnly) list[n++] = enc(from, to, 0, 0); }
          else if ((q & 8) === them) list[n++] = enc(from, to, 0, CAP);
        }
        if (t === K && !capsOnly) {
          if (us === 0 && from === 116) {
            if ((castle & 1) && !board[117] && !board[118] && board[119] === R && !attacked(116, 8) && !attacked(117, 8) && !attacked(118, 8)) list[n++] = enc(116, 118, 0, CASTLE);
            if ((castle & 2) && !board[115] && !board[114] && !board[113] && board[112] === R && !attacked(116, 8) && !attacked(115, 8) && !attacked(114, 8)) list[n++] = enc(116, 114, 0, CASTLE);
          } else if (us === 8 && from === 4) {
            if ((castle & 4) && !board[5] && !board[6] && board[7] === (R | 8) && !attacked(4, 0) && !attacked(5, 0) && !attacked(6, 0)) list[n++] = enc(4, 6, 0, CASTLE);
            if ((castle & 8) && !board[3] && !board[2] && !board[1] && board[0] === (R | 8) && !attacked(4, 0) && !attacked(3, 0) && !attacked(2, 0)) list[n++] = enc(4, 2, 0, CASTLE);
          }
        }
      } else {
        const D = t === B ? B_D : t === R ? R_D : K_D;
        for (let i = 0; i < D.length; i++) {
          const d = D[i];
          let to = from + d;
          while (!(to & 0x88)) {
            const q = board[to];
            if (!q) { if (!capsOnly) list[n++] = enc(from, to, 0, 0); }
            else { if ((q & 8) === them) list[n++] = enc(from, to, 0, CAP); break; }
            to += d;
          }
        }
      }
    }
    return n;
  }

  // ----- 수 두기 / 되돌리기 -----
  const STACK = 1024;
  const uCap = new Int8Array(STACK), uCastle = new Int8Array(STACK), uEp = new Int16Array(STACK), uHalf = new Int16Array(STACK);
  const uLo = new Int32Array(STACK), uHi = new Int32Array(STACK);
  let gply = 0;

  function make(m) {
    const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = m >> 17;
    const p = board[from], us = side * 8;
    let cap = board[to];
    uCap[gply] = cap; uCastle[gply] = castle; uEp[gply] = ep; uHalf[gply] = half; uLo[gply] = hashLo; uHi[gply] = hashHi;
    gply++;
    xorPiece(p, from); board[from] = 0;
    if (cap) xorPiece(cap, to);
    if (flag & EP) {
      const cs = to + (us ? -16 : 16);
      cap = board[cs]; xorPiece(cap, cs); board[cs] = 0;
    }
    const np = promo ? (promo | us) : p;
    board[to] = np; xorPiece(np, to);
    if (flag & CASTLE) {
      let rf, rt;
      if (to === 118) { rf = 119; rt = 117; } else if (to === 114) { rf = 112; rt = 115; }
      else if (to === 6) { rf = 7; rt = 5; } else { rf = 0; rt = 3; }
      const rook = board[rf];
      xorPiece(rook, rf); board[rf] = 0; board[rt] = rook; xorPiece(rook, rt);
    }
    if ((p & 7) === K) kingSq[side] = to;
    hashLo ^= zCL[castle]; hashHi ^= zCH[castle];
    castle &= CR[from] & CR[to];
    hashLo ^= zCL[castle]; hashHi ^= zCH[castle];
    if (ep !== -1) { hashLo ^= zEL[ep]; hashHi ^= zEH[ep]; }
    ep = -1;
    if (flag & DOUBLE) { ep = (from + to) >> 1; hashLo ^= zEL[ep]; hashHi ^= zEH[ep]; }
    half = (p & 7) === P || cap ? 0 : half + 1;
    side ^= 1; hashLo ^= zSL; hashHi ^= zSH;
  }

  function unmake(m) {
    gply--;
    side ^= 1;
    const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = m >> 17;
    const us = side * 8;
    const p = board[to];
    board[from] = promo ? (P | us) : p;
    board[to] = uCap[gply];
    if (flag & EP) board[to + (us ? -16 : 16)] = P | (us ^ 8);
    if (flag & CASTLE) {
      let rf, rt;
      if (to === 118) { rf = 119; rt = 117; } else if (to === 114) { rf = 112; rt = 115; }
      else if (to === 6) { rf = 7; rt = 5; } else { rf = 0; rt = 3; }
      board[rf] = board[rt]; board[rt] = 0;
    }
    if ((p & 7) === K) kingSq[side] = from;
    castle = uCastle[gply]; ep = uEp[gply]; half = uHalf[gply]; hashLo = uLo[gply]; hashHi = uHi[gply];
  }

  function makeNull() {
    uEp[gply] = ep; uLo[gply] = hashLo; uHi[gply] = hashHi; uHalf[gply] = half; gply++;
    if (ep !== -1) { hashLo ^= zEL[ep]; hashHi ^= zEH[ep]; }
    ep = -1; side ^= 1; hashLo ^= zSL; hashHi ^= zSH;
  }
  function unmakeNull() {
    gply--; side ^= 1; ep = uEp[gply]; hashLo = uLo[gply]; hashHi = uHi[gply]; half = uHalf[gply];
  }

  const inCheck = () => attacked(kingSq[side], (side ^ 1) * 8);
  const leftInCheck = () => attacked(kingSq[side ^ 1], side * 8); // make 직후, 방금 둔 쪽의 킹이 공격받는지

  // ----- 평가 -----
  const PST = {
    1: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    4: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  };
  const KMID = [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20];
  const KEND = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];
  const PASSED = [0, 120, 80, 50, 30, 15, 10, 0];
  const PHASE = [0, 0, 1, 1, 2, 4, 0];
  const wPf = new Int8Array(8), bPf = new Int8Array(8), wMax = new Int8Array(8), bMin = new Int8Array(8);

  function evaluate() {
    wPf.fill(0); bPf.fill(0); wMax.fill(-1); bMin.fill(8);
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const p = board[r * 16 + c];
        if (p === P) { wPf[c]++; if (r > wMax[c]) wMax[c] = r; }
        else if (p === (P | 8)) { bPf[c]++; if (r < bMin[c]) bMin[c] = r; }
      }
    let mg = 0, phase = 0, wb = 0, bb = 0, wk = 0, bk = 0;
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const p = board[r * 16 + c];
        if (!p) continue;
        const t = p & 7, black = p & 8;
        const i = black ? (7 - r) * 8 + c : r * 8 + c;
        phase += PHASE[t];
        if (t === K) { if (black) bk = i; else wk = i; continue; }
        let s = VAL[t] + PST[t][i];
        if (t === P) {
          const own = black ? bPf : wPf;
          const l = c > 0 ? own[c - 1] : 0, rr = c < 7 ? own[c + 1] : 0;
          if (!l && !rr) s -= 12;
          if (black) {
            let passed = true;
            for (let f = Math.max(0, c - 1); f <= Math.min(7, c + 1); f++) if (wMax[f] > r) { passed = false; break; }
            if (passed) s += PASSED[7 - r];
          } else {
            let passed = true;
            for (let f = Math.max(0, c - 1); f <= Math.min(7, c + 1); f++) if (bMin[f] < r) { passed = false; break; }
            if (passed) s += PASSED[r];
          }
        } else if (t === R) {
          if (!wPf[c] && !bPf[c]) s += 20;
          else if (!(black ? bPf : wPf)[c]) s += 10;
        } else if (t === B) { if (black) bb++; else wb++; }
        mg += black ? -s : s;
      }
    for (let c = 0; c < 8; c++) {
      if (wPf[c] > 1) mg -= 15 * (wPf[c] - 1);
      if (bPf[c] > 1) mg += 15 * (bPf[c] - 1);
    }
    if (wb >= 2) mg += 30;
    if (bb >= 2) mg -= 30;
    if (phase > 24) phase = 24;
    mg += ((KMID[wk] - KMID[bk]) * phase + (KEND[wk] - KEND[bk]) * (24 - phase)) / 24 | 0;
    return side ? -mg : mg;
  }

  function hasPieces() {
    const us = side * 8;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = board[sq];
      if (p && (p & 8) === us && (p & 7) !== P && (p & 7) !== K) return true;
    }
    return false;
  }

  // ----- 탐색 -----
  const TTBITS = 20, TTSIZE = 1 << TTBITS, TTMASK = TTSIZE - 1;
  const ttLo = new Int32Array(TTSIZE), ttHi = new Int32Array(TTSIZE), ttMove = new Int32Array(TTSIZE);
  const ttScore = new Int16Array(TTSIZE), ttDepth = new Int8Array(TTSIZE), ttFlag = new Int8Array(TTSIZE);
  const EXACT = 1, LOWER = 2, UPPER = 3;
  const moveBuf = [], scoreBuf = [];
  for (let i = 0; i < MAXPLY + 1; i++) { moveBuf.push(new Int32Array(256)); scoreBuf.push(new Int32Array(256)); }
  const killers = new Int32Array(MAXPLY * 2);
  const historyT = new Int32Array(16 * 128);
  const repLo = new Int32Array(STACK), repHi = new Int32Array(STACK);
  let repTop = 0;
  let nodes = 0, deadline = 0, stop = false, rootBest = 0;

  function isRepetition() {
    for (let i = repTop - 3; i >= 0 && i >= repTop - 1 - half; i -= 2)
      if (repLo[i] === hashLo && repHi[i] === hashHi) return true;
    return false;
  }

  function scoreMoves(list, scores, n, ttm, ply) {
    for (let i = 0; i < n; i++) {
      const m = list[i];
      if (m === ttm) { scores[i] = 2000000; continue; }
      const flag = m >> 17, promo = (m >> 14) & 7, to = (m >> 7) & 127, from = m & 127;
      if (flag & CAP) {
        const victim = flag & EP ? P : board[to] & 7;
        scores[i] = 1000000 + VAL[victim] * 16 - (board[from] & 7) + (promo === Q ? 800 : 0);
      } else if (promo) scores[i] = promo === Q ? 900000 : 0;
      else if (m === killers[ply * 2]) scores[i] = 800000;
      else if (m === killers[ply * 2 + 1]) scores[i] = 790000;
      else scores[i] = historyT[board[from] * 128 + to];
    }
  }

  function pick(list, scores, i, n) {
    let bi = i;
    for (let j = i + 1; j < n; j++) if (scores[j] > scores[bi]) bi = j;
    if (bi !== i) {
      const tm = list[i]; list[i] = list[bi]; list[bi] = tm;
      const ts = scores[i]; scores[i] = scores[bi]; scores[bi] = ts;
    }
    return list[i];
  }

  function timeUp() {
    if ((++nodes & 2047) === 0 && Date.now() > deadline) stop = true;
    return stop;
  }

  function qs(alpha, beta, ply) {
    if (timeUp()) return 0;
    const stand = evaluate();
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (ply >= MAXPLY) return stand;
    const list = moveBuf[ply], scores = scoreBuf[ply];
    const n = gen(list, true);
    scoreMoves(list, scores, n, 0, ply);
    for (let i = 0; i < n; i++) {
      const m = pick(list, scores, i, n);
      make(m);
      if (leftInCheck()) { unmake(m); continue; }
      const s = -qs(-beta, -alpha, ply + 1);
      unmake(m);
      if (stop) return 0;
      if (s >= beta) return s;
      if (s > alpha) alpha = s;
    }
    return alpha;
  }

  function search(depth, alpha, beta, ply, canNull) {
    if (timeUp()) return 0;
    if (ply > 0 && (half >= 100 || isRepetition())) return 0;
    const check = inCheck();
    if (check) depth++;
    if (depth <= 0) return qs(alpha, beta, ply);
    if (ply >= MAXPLY) return evaluate();

    const idx = hashLo & TTMASK;
    let ttm = 0;
    if (ttLo[idx] === hashLo && ttHi[idx] === hashHi) {
      ttm = ttMove[idx];
      if (ply > 0 && ttDepth[idx] >= depth) {
        let s = ttScore[idx];
        if (s > MATE - 200) s -= ply; else if (s < -MATE + 200) s += ply;
        const f = ttFlag[idx];
        if (f === EXACT || (f === LOWER && s >= beta) || (f === UPPER && s <= alpha)) return s;
      }
    }

    if (canNull && !check && depth >= 3 && ply > 0 && beta < MATE - 200 && hasPieces()) {
      makeNull();
      repLo[repTop] = hashLo; repHi[repTop] = hashHi; repTop++;
      const s = -search(depth - 3, -beta, -beta + 1, ply + 1, false);
      repTop--;
      unmakeNull();
      if (stop) return 0;
      if (s >= beta) return beta;
    }

    const list = moveBuf[ply], scores = scoreBuf[ply];
    const n = gen(list, false);
    scoreMoves(list, scores, n, ttm, ply);
    let best = -INF, bestMove = 0, legal = 0;
    const alpha0 = alpha;
    for (let i = 0; i < n; i++) {
      const m = pick(list, scores, i, n);
      make(m);
      if (leftInCheck()) { unmake(m); continue; }
      legal++;
      repLo[repTop] = hashLo; repHi[repTop] = hashHi; repTop++;
      const quiet = !((m >> 17) & CAP) && !((m >> 14) & 7);
      let s;
      if (legal === 1) s = -search(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        const red = depth >= 3 && legal > 4 && quiet && !check && !inCheck() ? 1 : 0;
        s = -search(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
        if (!stop && s > alpha && (red || s < beta)) s = -search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      repTop--;
      unmake(m);
      if (stop) return 0;
      if (s > best) {
        best = s; bestMove = m;
        if (ply === 0) rootBest = m;
      }
      if (s > alpha) {
        alpha = s;
        if (s >= beta) {
          if (quiet) {
            if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; }
            historyT[board[m & 127] * 128 + ((m >> 7) & 127)] += depth * depth;
          }
          break;
        }
      }
    }
    if (!legal) return check ? -MATE + ply : 0;

    let store = best;
    if (store > MATE - 200) store += ply; else if (store < -MATE + 200) store -= ply;
    ttLo[idx] = hashLo; ttHi[idx] = hashHi; ttMove[idx] = bestMove;
    ttScore[idx] = store; ttDepth[idx] = depth;
    ttFlag[idx] = best <= alpha0 ? UPPER : best >= beta ? LOWER : EXACT;
    return best;
  }

  function legalRootMoves() {
    const list = new Int32Array(256);
    const n = gen(list, false);
    const out = [];
    for (let i = 0; i < n; i++) {
      make(list[i]);
      if (!leftInCheck()) out.push(list[i]);
      unmake(list[i]);
    }
    return out;
  }

  function think(timeMs, maxDepth) {
    const start = Date.now();
    deadline = start + timeMs; stop = false; nodes = 0;
    killers.fill(0);
    for (let i = 0; i < historyT.length; i++) historyT[i] >>= 2;
    let best = 0;
    for (let d = 1; d <= maxDepth; d++) {
      rootBest = 0;
      const s = search(d, -INF, INF, 0, false);
      if (stop) { if (rootBest) best = rootBest; break; }
      best = rootBest;
      if (Math.abs(s) > MATE - 200) break;
      if (Date.now() - start > timeMs * 0.5) break;
    }
    return best;
  }

  // 낮은 급수용: 루트의 모든 수를 각각 평가하고 무작위 오차를 더해 고른다
  function noisyChoice(moves, depth, useQs, noise) {
    deadline = Date.now() + 5000; stop = false;
    let best = moves[0], bestScore = -Infinity;
    for (const m of moves) {
      make(m);
      repLo[repTop] = hashLo; repHi[repTop] = hashHi; repTop++;
      let s;
      if (depth <= 1) s = useQs ? -qs(-INF, INF, 1) : -evaluate();
      else s = -search(depth - 1, -INF, INF, 1, true);
      repTop--;
      unmake(m);
      s += (Math.random() * 2 - 1) * noise;
      if (s > bestScore) { bestScore = s; best = m; }
    }
    return best;
  }

  const BOOK = {
    '': ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
    'e2e4': ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
    'e2e4 e7e5': ['g1f3'],
    'e2e4 e7e5 g1f3': ['b8c6'],
    'e2e4 e7e5 g1f3 b8c6': ['f1b5', 'f1c4', 'd2d4'],
    'e2e4 e7e5 g1f3 b8c6 f1b5': ['a7a6', 'g8f6'],
    'e2e4 e7e5 g1f3 b8c6 f1c4': ['f8c5', 'g8f6'],
    'e2e4 e7e5 g1f3 b8c6 d2d4': ['e5d4'],
    'e2e4 c7c5': ['g1f3', 'b1c3'],
    'e2e4 c7c5 g1f3': ['d7d6', 'b8c6', 'e7e6'],
    'e2e4 e7e6': ['d2d4'],
    'e2e4 e7e6 d2d4': ['d7d5'],
    'e2e4 c7c6': ['d2d4'],
    'e2e4 c7c6 d2d4': ['d7d5'],
    'd2d4': ['g8f6', 'd7d5'],
    'd2d4 d7d5': ['c2c4', 'g1f3'],
    'd2d4 d7d5 c2c4': ['e7e6', 'c7c6'],
    'd2d4 d7d5 g1f3': ['g8f6'],
    'd2d4 g8f6': ['c2c4', 'g1f3'],
    'd2d4 g8f6 c2c4': ['e7e6', 'g7g6'],
    'c2c4': ['e7e5', 'g8f6', 'c7c5'],
    'g1f3': ['d7d5', 'g8f6'],
  };

  const FILES = 'abcdefgh';
  const toUci = (m) => {
    const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7;
    return FILES[from & 7] + (8 - (from >> 4)) + FILES[to & 7] + (8 - (to >> 4)) + (promo ? TYPE_CHAR[promo] : '');
  };
  const toObj = (m) => {
    const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7;
    return { fr: from >> 4, fc: from & 7, tr: to >> 4, tc: to & 7, promotion: promo ? TYPE_CHAR[promo] : undefined };
  };

  // 1 입문 ~ 8 마스터. 낮은 단계는 얕게 읽고 무작위 오차와 실수를 섞는다.
  const LEVELS = {
    1: { depth: 1, qs: false, noise: 300, blunder: 0.4 },
    2: { depth: 1, qs: false, noise: 150, blunder: 0.2 },
    3: { depth: 1, qs: true, noise: 80, blunder: 0.1 },
    4: { depth: 2, qs: true, noise: 50, blunder: 0.05 },
    5: { depth: 3, qs: true, noise: 20, blunder: 0.02 },
    6: { time: 700, depth: 4, book: true },
    7: { time: 1500, depth: 6, book: true },
    8: { time: 3000, depth: 64, book: true },
  };

  // state: engine.js 상태, past: 이전 국면 상태 배열, uci: 지금까지 둔 수 목록
  function choose(state, past, uci, level) {
    const cfg = LEVELS[level] || LEVELS[4];
    repTop = 0;
    for (const st of past) { setup(st); repLo[repTop] = hashLo; repHi[repTop] = hashHi; repTop++; }
    setup(state);
    repLo[repTop] = hashLo; repHi[repTop] = hashHi; repTop++;
    gply = 0;
    const moves = legalRootMoves();
    if (!moves.length) return null;
    if (moves.length === 1) return toObj(moves[0]);

    if (cfg.book) {
      const cands = BOOK[uci.join(' ')];
      if (cands) {
        const ok = moves.filter((m) => cands.includes(toUci(m)));
        if (ok.length) return toObj(ok[Math.floor(Math.random() * ok.length)]);
      }
    }
    let m;
    if (cfg.time) m = think(cfg.time, cfg.depth);
    else if (Math.random() < cfg.blunder) m = moves[Math.floor(Math.random() * moves.length)];
    else m = noisyChoice(moves, cfg.depth, cfg.qs, cfg.noise);
    if (!m) m = moves[0];
    return toObj(m);
  }

  function perft(state, depth) {
    setup(state); gply = 0;
    const run = (d, ply) => {
      if (d === 0) return 1;
      const list = moveBuf[ply];
      const n = gen(list, false);
      let total = 0;
      for (let i = 0; i < n; i++) {
        const m = list[i];
        make(m);
        if (!leftInCheck()) total += run(d - 1, ply + 1);
        unmake(m);
      }
      return total;
    };
    return run(depth, 0);
  }

  if (workerSelf) {
    workerSelf.onmessage = (e) => {
      const { id, state, past, uci, level } = e.data;
      workerSelf.postMessage({ id, move: choose(state, past, uci, level) });
    };
  }
  return { choose, perft, getNodes: () => nodes };
}

if (typeof module !== 'undefined') module.exports = chessAI;
