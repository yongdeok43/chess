// 새 게임 설정 창
const LEVEL_DESC = {
  1: '체스를 막 배우는 단계예요. 한 수 앞만 보고 실수도 자주 합니다.',
  2: '기본 전술을 압니다. 두세 수 앞을 보지만 가끔 실수합니다.',
  3: '여러 수 앞을 계산하고 실수가 거의 없습니다.',
  4: '한 수에 몇 초씩 최대한 깊게 계산합니다. 오프닝도 압니다.',
};

function createSetup(onStart) {
  const el = document.getElementById('setup');
  let cfg = { mode: 'ai', level: 2, color: 'w', tutor: 'on', hidden: 'off' };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem('chess-setup') || '{}')); } catch (e) { /* 저장소 사용 불가 */ }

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
