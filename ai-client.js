// AI를 Web Worker에서 돌려 화면이 멈추지 않게 한다. Worker를 못 쓰면 메인 스레드에서 계산한다.
const AIClient = (() => {
  let worker = null, local = null, seq = 0;
  const waiting = new Map();
  const runLocal = (p) => { local = local || chessAI(null); return local.choose(p.state, p.past, p.uci, p.level); };
  try {
    const src = '(' + chessAI.toString() + ')(self);';
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      if (w) { waiting.delete(e.data.id); w.resolve(e.data.move); }
    };
    worker.onerror = () => {
      worker = null;
      waiting.forEach((w) => setTimeout(() => w.resolve(runLocal(w.payload)), 20));
      waiting.clear();
    };
  } catch (err) {
    worker = null;
  }
  function request(payload) {
    const id = ++seq;
    return new Promise((resolve) => {
      if (worker) { waiting.set(id, { resolve, payload }); worker.postMessage({ id, ...payload }); }
      else setTimeout(() => resolve(runLocal(payload)), 30);
    }).then((move) => ({ id, move }));
  }
  return {
    request,
    cancel() { seq++; waiting.clear(); },
    isCurrent: (id) => id === seq,
  };
})();

const LEVEL_NAME = { 1: '입문', 2: '초급', 3: '초중급', 4: '중급', 5: '중상급', 6: '고급', 7: '전문가', 8: '마스터' };
const HINT_LEVEL = 6;
const uciOf = (m) => 'abcdefgh'[m.fc] + (8 - m.fr) + 'abcdefgh'[m.tc] + (8 - m.tr) + (m.promotion || '');

// 컴퓨터가 고른 수를 engine.js의 합법 수로 바꾼다
function matchMove(state, mv) {
  if (!mv) return null;
  return legalMovesFrom(state, mv.fr, mv.fc).find((x) => x.tr === mv.tr && x.tc === mv.tc &&
    (x.promotion || '') === (mv.promotion || '')) || null;
}

// AI에게 넘길 정보: 현재 국면, 반복 판정용 이전 국면, 오프닝 북용 기보
function aiPayload(history, level) {
  const s = history[history.length - 1].state;
  return {
    state: s,
    past: history.slice(Math.max(0, history.length - 1 - s.halfmove), -1).map((h) => h.state),
    uci: history.slice(1).map((h) => uciOf(h.move)),
    level,
  };
}
