// 새 게임 설정 창
const LEVEL_DESC = {
  1: '체스를 처음 배우는 분용이에요. 절반 가까이는 아무 데나 둡니다.',
  2: '한 수 앞만 보고 실수가 잦습니다.',
  3: '눈앞의 기물은 잘 잡지만 함정은 잘 못 봅니다.',
  4: '두세 수 앞을 보며 가끔 실수합니다.',
  5: '세 수 앞까지 계산하고 실수가 드뭅니다.',
  6: '오프닝을 알고 여러 수 앞을 계산합니다.',
  7: '한 수에 1~2초씩 깊이 계산합니다.',
  8: '한 수에 몇 초씩 최대한 깊이 계산합니다. 이 게임에서 가장 강합니다.',
};

function createSetup(onStart) {
  const el = document.getElementById('setup');
  let cfg = { mode: 'ai', level: 4, color: 'w', tutor: 'on', hidden: 'off', lv2: 1 };
  try {
    const saved = JSON.parse(localStorage.getItem('chess-setup') || '{}');
    // 예전 4단계(1~4)를 새 8단계로 옮김
    if (saved.level && !saved.lv2) saved.level = { 1: 2, 2: 4, 3: 6, 4: 8 }[saved.level] || 4;
    Object.assign(cfg, saved, { lv2: 1 });
  } catch (e) { /* 저장소 사용 불가 */ }

  const sync = () => {
    el.querySelectorAll('.seg').forEach((seg) => {
      seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', String(cfg[seg.dataset.name]) === b.dataset.v));
    });
    el.querySelectorAll('.ai-only').forEach((f) => f.classList.toggle('hidden', cfg.mode !== 'ai'));
    el.querySelector('.level-desc').textContent = cfg.mode === 'ai' ? LEVEL_DESC[cfg.level] : '한 화면에서 두 사람이 번갈아 둡니다.';
  };
  el.querySelectorAll('.seg').forEach((seg) => {
    seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      cfg[seg.dataset.name] = seg.dataset.name === 'level' ? +b.dataset.v : b.dataset.v;
      sync();
    }));
  });
  el.querySelector('#setup-start').addEventListener('click', () => {
    el.classList.add('hidden');
    try { localStorage.setItem('chess-setup', JSON.stringify(cfg)); } catch (e) { /* 무시 */ }
    const human = cfg.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : cfg.color;
    onStart({ mode: cfg.mode, level: cfg.level, human, tutor: cfg.tutor === 'on', hidden: cfg.hidden === 'on' });
  });
  el.querySelector('#setup-cancel').addEventListener('click', () => el.classList.add('hidden'));
  sync();
  return {
    save(key, on) {
      cfg[key] = on ? 'on' : 'off';
      try { localStorage.setItem('chess-setup', JSON.stringify(cfg)); } catch (e) { /* 무시 */ }
    },
    open(canCancel) {
      el.querySelector('#setup-cancel').classList.toggle('hidden', !canCancel);
      sync();
      el.classList.remove('hidden');
    },
  };
}
