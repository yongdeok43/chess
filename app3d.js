// 3D 체스: Three.js로 판과 기물을 그리고, 규칙은 engine.js를 사용
const NAME = { w: '백', b: '흑' };
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟︎' };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const $ = (id) => document.getElementById(id);
const statusEl = $('status'), movesEl = $('moves'), capsEl = $('caps');
const promoEl = $('promo'), promoChoicesEl = $('promo-choices'), autoCamEl = $('auto-cam');

if (!window.THREE) {
  $('loading').textContent = '3D 라이브러리를 불러오지 못했습니다. 2D 보기를 이용하세요.';
  throw new Error('THREE not loaded');
}

// ---------- 기본 장면 ----------
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x16120f);
scene.fog = new THREE.Fog(0x16120f, 22, 45);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0.3);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 7;
controls.maxDistance = 22;
controls.minPolarAngle = 0.15;
controls.maxPolarAngle = 1.35;
let camRadius = 13.5;          // 화면 비율에 따라 fitView에서 다시 계산
const CAM_POLAR = 0.78;
setCameraAngle(0);

scene.add(new THREE.HemisphereLight(0xfff2e0, 0x2a1d12, 0.35));
const sun = new THREE.DirectionalLight(0xfff0dd, 1.6);
sun.position.set(6, 14, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
sun.shadow.bias = -0.0005;
sun.shadow.radius = 4;
scene.add(sun);
const fill = new THREE.PointLight(0xffc890, 0.5, 30);
fill.position.set(-7, 6, -6);
scene.add(fill);

// ---------- 나무 질감 ----------
function woodTexture(size, base, line, rings, seed = 1) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < rings; i++) {
    const y0 = rnd() * size, amp = 2 + rnd() * 6, freq = 0.004 + rnd() * 0.01, ph = rnd() * 6;
    g.strokeStyle = line;
    g.globalAlpha = 0.04 + rnd() * 0.12;
    g.lineWidth = 0.5 + rnd() * 2.5;
    g.beginPath();
    for (let x = 0; x <= size; x += 8) {
      const y = y0 + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1) * amp * 0.3;
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  return cv;
}

// ---------- 체스판 ----------
const BOARD_W = 9.6; // 8칸 + 테두리
function boardTopTexture() {
  const N = 2048, unit = N / BOARD_W, off = 0.8 * unit;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  g.drawImage(woodTexture(N, '#4a2a17', '#1e0f06', 260, 7), 0, 0);
  const light = woodTexture(512, '#e8cfa4', '#a07a4a', 90, 3);
  const dark = woodTexture(512, '#8a5532', '#3e200e', 90, 5);
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const src = (r + c) % 2 === 0 ? light : dark;
      const sx = ((r * 3 + c * 5) % 4) * 128;
      g.drawImage(src, sx, 0, 128, 512, off + c * unit, off + r * unit, unit, unit);
    }
  g.strokeStyle = '#c9a46a';
  g.lineWidth = 6;
  g.strokeRect(off - 6, off - 6, 8 * unit + 12, 8 * unit + 12);
  g.fillStyle = '#d9b77f';
  g.font = `600 ${unit * 0.32}px Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) {
    const f = 'abcdefgh'[i], rank = String(8 - i), m = off + (i + 0.5) * unit;
    g.fillText(f, m, N - off / 2);
    g.fillText(rank, off / 2, m);
    g.save(); g.translate(m, off / 2); g.rotate(Math.PI); g.fillText(f, 0, 0); g.restore();
    g.save(); g.translate(N - off / 2, m); g.rotate(Math.PI); g.fillText(rank, 0, 0); g.restore();
  }
  const t = new THREE.CanvasTexture(cv);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

const sideTex = new THREE.CanvasTexture(woodTexture(512, '#3d2213', '#170a03', 80, 11));
sideTex.encoding = THREE.sRGBEncoding;
const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.55, envMapIntensity: 0.25 });
const topMat = new THREE.MeshStandardMaterial({ map: boardTopTexture(), roughness: 0.5, metalness: 0.0, envMapIntensity: 0.2 });
const board = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W, 0.5, BOARD_W),
  [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
board.position.y = -0.25;
board.receiveShadow = true;
board.castShadow = true;
scene.add(board);

const tableTex = new THREE.CanvasTexture(woodTexture(1024, '#2b1a10', '#0d0603', 200, 21));
tableTex.encoding = THREE.sRGBEncoding;
tableTex.wrapS = tableTex.wrapT = THREE.RepeatWrapping;
tableTex.repeat.set(3, 3);
const table = new THREE.Mesh(new THREE.CircleGeometry(30, 64),
  new THREE.MeshStandardMaterial({ map: tableTex, roughness: 0.8, envMapIntensity: 0.15 }));
table.rotation.x = -Math.PI / 2;
table.position.y = -0.5;
table.receiveShadow = true;
scene.add(table);

// ---------- 칸 표시(선택, 이동 가능, 마지막 수, 체크) ----------
const sqX = (c) => c - 3.5, sqZ = (r) => r - 3.5;
const overlays = [], dots = [], rings = [];
const ovGeo = new THREE.PlaneGeometry(1, 1), dotGeo = new THREE.CircleGeometry(0.15, 32), ringGeo = new THREE.RingGeometry(0.4, 0.47, 48);
for (let r = 0; r < 8; r++) {
  overlays.push([]); dots.push([]); rings.push([]);
  for (let c = 0; c < 8; c++) {
    const mk = (geo, y) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(sqX(c), y, sqZ(r));
      m.visible = false;
      m.renderOrder = 1;
      scene.add(m);
      return m;
    };
    overlays[r][c] = mk(ovGeo, 0.004);
    dots[r][c] = mk(dotGeo, 0.006);
    rings[r][c] = mk(ringGeo, 0.006);
  }
}

// ---------- 기물 모델 ----------
const ivory = new THREE.MeshPhysicalMaterial({ color: 0xe8d6b0, roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.35 });
const ebony = new THREE.MeshPhysicalMaterial({ color: 0x120c09, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2, envMapIntensity: 0.45 });
const MAT = { w: ivory, b: ebony };

const base = (rad) => [[0, 0], [rad, 0], [rad, 0.05], [rad - 0.03, 0.08], [rad - 0.03, 0.11], [rad - 0.07, 0.14]];
const lathe = (pts) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 48);
const sphere = (r, y) => { const g = new THREE.SphereGeometry(r, 32, 16); g.translate(0, y, 0); return g; };
const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };

const SCALE = 1.15;
const GEOS = {
  p: [lathe([...base(0.32), [0.15, 0.22], [0.11, 0.38], [0.17, 0.42], [0.17, 0.45], [0.09, 0.48], [0, 0.48]]), sphere(0.14, 0.6)],
  r: (() => {
    const parts = [lathe([...base(0.36), [0.24, 0.2], [0.22, 0.55], [0.29, 0.6], [0.29, 0.72], [0, 0.72]])];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const g = new THREE.BoxGeometry(0.13, 0.13, 0.11);
      g.rotateY(-a);
      g.translate(Math.cos(a) * 0.23, 0.78, Math.sin(a) * 0.23);
      parts.push(g);
    }
    return parts;
  })(),
  b: [lathe([...base(0.34), [0.2, 0.2], [0.12, 0.5], [0.2, 0.56], [0.2, 0.59], [0.12, 0.62], [0.16, 0.7], [0.18, 0.8], [0.14, 0.92], [0.06, 0.98], [0, 1.0]]), sphere(0.055, 1.03)],
  q: (() => {
    const parts = [lathe([...base(0.38), [0.24, 0.2], [0.13, 0.62], [0.23, 0.68], [0.23, 0.71], [0.15, 0.74], [0.2, 0.94], [0.22, 0.98], [0.16, 0.99], [0.1, 1.02], [0, 1.04]]), sphere(0.07, 1.1)];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const g = new THREE.SphereGeometry(0.035, 12, 8);
      g.translate(Math.cos(a) * 0.21, 1.0, Math.sin(a) * 0.21);
      parts.push(g);
    }
    return parts;
  })(),
  k: [lathe([...base(0.38), [0.25, 0.2], [0.14, 0.68], [0.24, 0.74], [0.24, 0.77], [0.16, 0.8], [0.21, 1.0], [0.12, 1.06], [0, 1.08]]),
      box(0.07, 0.28, 0.07, 0, 1.2, 0), box(0.22, 0.07, 0.07, 0, 1.23, 0)],
  n: (() => {
    const s = new THREE.Shape();
    const P = [[-0.2, 0.28], [0.2, 0.28], [0.18, 0.42], [0.1, 0.5], [0.24, 0.6], [0.31, 0.68], [0.29, 0.75], [0.22, 0.78],
      [0.08, 0.8], [0.03, 0.93], [-0.03, 0.85], [-0.14, 0.79], [-0.22, 0.62], [-0.24, 0.42]];
    s.moveTo(...P[0]);
    P.slice(1).forEach((p) => s.lineTo(...p));
    s.closePath();
    const head = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 4 });
    head.translate(0, 0, -0.12);
    return [lathe([...base(0.34), [0.22, 0.2], [0.2, 0.3], [0, 0.3]]), head];
  })(),
};

function makePiece(p) {
  const g = new THREE.Group();
  for (const geo of GEOS[p.type]) {
    const m = new THREE.Mesh(geo, MAT[p.color]);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  g.scale.setScalar(SCALE);
  // 나이트는 옆모습이 보이도록 상대 쪽에서 비스듬히 돌려 둠
  if (p.type === 'n') g.rotation.y = p.color === 'w' ? Math.PI / 2 - 1.1 : -Math.PI / 2 - 1.1;
  g.userData = { piece: p, lift: 0 };
  scene.add(g);
  return g;
}

// ---------- 게임 상태 ----------
let history, selected, targets, result, meshAt, allMeshes = [], graveCount;
let busy = false;            // 애니메이션 중에는 입력을 막음
let config = { mode: 'pvp', level: 2, human: 'w', tutor: true, hidden: false };
let badSq = null, flashTimer = 0;  // 룰 히든: 틀린 칸 깜빡임
let hintMove = null;          // 힌트로 추천한 수
const tutorEl = $('tutor'), tutorOnEl = $('tutor-on'), hiddenOnEl = $('hidden-on');
const showTutor = (html) => { if (config.tutor) tutorEl.innerHTML = html; };
let thinking = false;        // 컴퓨터가 수를 계산하는 중
const vsAI = () => config.mode === 'ai';
const label = (c) => (vsAI() ? (c === config.human ? '당신' : '컴퓨터') : NAME[c]);
const aiTurn = () => vsAI() && !result && cur().turn !== config.human;
const tweens = [];
const cur = () => history[history.length - 1].state;

function graveyardPos(capturer) {
  const i = graveCount[capturer]++;
  const side = capturer === 'w' ? 1 : -1;
  const col = Math.floor(i / 8), row = i % 8;
  return new THREE.Vector3(side * (5.45 + col * 0.8), -0.5, side * (3.5 - row));
}

function rebuild() {
  allMeshes.forEach((m) => scene.remove(m));
  allMeshes = [];
  meshAt = Array.from({ length: 8 }, () => Array(8).fill(null));
  graveCount = { w: 0, b: 0 };
  const s = cur();
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const p = s.board[r][c];
      if (!p) continue;
      const m = makePiece(p);
      m.position.set(sqX(c), 0, sqZ(r));
      meshAt[r][c] = m;
      allMeshes.push(m);
    }
  for (const h of history.slice(1)) {
    if (!h.captured) continue;
    const m = makePiece(h.captured);
    m.position.copy(graveyardPos(opp(h.captured.color)));
    m.userData.dead = true;
    allMeshes.push(m);
  }
}

function newGame(cfg) {
  if (cfg) config = cfg;
  AIClient.cancel();
  thinking = false;
  tweens.length = 0;
  busy = false;
  const s = initialState();
  history = [{ state: s, key: positionKey(s) }];
  selected = null; targets = []; result = null; hintMove = null;
  tutorOnEl.checked = config.tutor;
  hiddenOnEl.checked = config.hidden;
  tutorEl.classList.toggle('hidden', !config.tutor);
  showTutor(Tutor.intro(config.hidden));
  rebuild();
  if (vsAI()) turnCamera(config.human);
  else if (autoCamEl.checked) turnCamera('w');
  refresh();
  maybeAI();
}

function maybeAI() {
  if (!aiTurn() || thinking || busy) return;
  thinking = true;
  refresh();
  const s = cur(), started = Date.now();
  AIClient.request(aiPayload(history, config.level)).then(({ id, move }) => {
    if (!AIClient.isCurrent(id)) return;
    setTimeout(() => {
      if (!AIClient.isCurrent(id) || cur() !== s || result) return;
      thinking = false;
      const m = matchMove(s, move);
      if (m) doMove(m); else refresh();
    }, Math.max(0, 600 - (Date.now() - started)));
  });
}

// ---------- 화면 갱신 ----------
function refresh() {
  renderMarks();
  const s = cur();
  statusEl.classList.toggle('over', !!result);
  const check = inCheck(s) ? ' · 체크!' : '';
  if (result) statusEl.textContent = result;
  else if (thinking) statusEl.textContent = '컴퓨터가 생각하는 중…' + check;
  else if (vsAI()) statusEl.textContent = (s.turn === config.human ? '당신 차례' : '컴퓨터 차례') + ` (${NAME[s.turn]})` + check;
  else statusEl.textContent = NAME[s.turn] + ' 차례' + check;
  $('mode').textContent = vsAI()
    ? `컴퓨터 대전 · ${LEVEL_NAME[config.level]} · 당신은 ${NAME[config.human]}`
    : '친구와 2인 대전';
  if (config.hidden) $('mode').textContent += ' · 룰 히든';
  $('btn-undo').disabled = history.length < 2 || (vsAI() && history.length < 3 && config.human === 'b');
  $('btn-resign').disabled = !!result;
  $('btn-draw').disabled = !!result || vsAI();
  $('auto-cam-label').classList.toggle('hidden', vsAI());
  $('btn-hint').classList.toggle('hidden', !config.tutor);
  $('btn-hint').disabled = !!result || thinking || busy || aiTurn();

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

  const caps = { w: [], b: [] };
  for (const h of history.slice(1)) if (h.captured) caps[opp(h.captured.color)].push(h.captured.type);
  const score = (a) => a.reduce((x, t) => x + VALUE[t], 0);
  const diff = score(caps.w) - score(caps.b);
  const line = (c) => {
    const order = 'qrbnp';
    const list = caps[c].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((t) => GLYPH[t]).join('');
    const adv = c === 'w' ? diff : -diff;
    return `<div><b>${NAME[c]}</b><span class="glyph">${list || '–'}</span>${adv > 0 ? ' +' + adv : ''}</div>`;
  };
  capsEl.innerHTML = line('w') + line('b');
}

function setMark(mesh, color, opacity) {
  mesh.visible = opacity > 0;
  mesh.material.color.set(color);
  mesh.material.opacity = opacity;
}

function renderMarks() {
  const s = cur();
  const last = history[history.length - 1].move;
  let king = null;
  if (inCheck(s)) {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = s.board[r][c];
      if (p && p.type === 'k' && p.color === s.turn) king = { r, c };
    }
  }
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      let col = 0, op = 0;
      if (last && ((last.fr === r && last.fc === c) || (last.tr === r && last.tc === c))) { col = 0xf5e663; op = 0.35; }
      if (hintMove && ((hintMove.fr === r && hintMove.fc === c) || (hintMove.tr === r && hintMove.tc === c))) { col = 0x3ddc84; op = 0.55; }
      if (selected && selected.r === r && selected.c === c) { col = 0x7fd3ff; op = 0.5; }
      if (king && king.r === r && king.c === c) { col = 0xff2d2d; op = 0.6; }
      if (badSq && badSq.r === r && badSq.c === c) { col = 0xff3b2b; op = 0.6; }
      setMark(overlays[r][c], col, op);
      const t = !config.hidden && targets.find((m) => m.tr === r && m.tc === c);
      const isCap = t && (s.board[r][c] || t.enPassant);
      setMark(dots[r][c], 0x1a6b2a, t && !isCap ? 0.75 : 0);
      setMark(rings[r][c], 0xd23b2a, isCap ? 0.85 : 0);
    }
  for (const m of allMeshes) m.userData.lift = 0;
  if (selected && meshAt[selected.r][selected.c]) meshAt[selected.r][selected.c].userData.lift = 0.22;
}

// ---------- 조작 ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = null;

function pickSquare(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const live = allMeshes.filter((m) => !m.userData.dead);
  const hits = raycaster.intersectObjects([...live, board], true);
  for (const h of hits) {
    if (h.object === board) {
      const c = Math.floor(h.point.x + 4), r = Math.floor(h.point.z + 4);
      return r >= 0 && r < 8 && c >= 0 && c < 8 ? { r, c } : null;
    }
    let o = h.object;
    while (o && !o.userData.piece) o = o.parent;
    if (o) {
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (meshAt[r][c] === o) return { r, c };
    }
  }
  return null;
}

renderer.domElement.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  downAt = null;
  if (moved > 6 || busy || result || thinking || aiTurn()) return;
  const sq = pickSquare(e);
  if (!sq) { selected = null; targets = []; renderMarks(); return; }
  onSquare(sq.r, sq.c);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.buttons || busy || result || thinking || aiTurn()) { renderer.domElement.style.cursor = ''; return; }
  const sq = pickSquare(e);
  const p = sq && cur().board[sq.r][sq.c];
  const ok = sq && ((p && p.color === cur().turn) || (config.hidden ? !!selected : targets.some((m) => m.tr === sq.r && m.tc === sq.c)));
  renderer.domElement.style.cursor = ok ? 'pointer' : '';
});

function onSquare(r, c) {
  const s = cur();
  const options = targets.filter((m) => m.tr === r && m.tc === c);
  if (selected && options.length) {
    if (options[0].promotion) askPromotion(options);
    else doMove(options[0]);
    return;
  }
  const p = s.board[r][c];
  const same = selected && selected.r === r && selected.c === c;
  if (p && p.color === s.turn && !same) {
    selected = { r, c };
    targets = legalMovesFrom(s, r, c);
    if (config.tutor) showTutor(Tutor.piece(s, r, c, config.hidden));
  } else if ((config.tutor || config.hidden) && selected && !same) {
    // 도우미나 룰 히든 모드: 선택은 유지하고 틀린 수임을 알려 줌
    if (config.hidden) flashBad(r, c);
    if (config.tutor) showTutor(Tutor.illegal(s, selected.r, selected.c, r, c));
  } else {
    if (config.tutor && p) showTutor(Tutor.piece(s, r, c, config.hidden));
    selected = null; targets = [];
  }
  renderMarks();
}

function askPromotion(options) {
  const color = cur().turn;
  promoChoicesEl.innerHTML = '';
  for (const t of 'qrbn') {
    const b = document.createElement('button');
    b.className = color;
    b.textContent = GLYPH[t];
    b.addEventListener('click', () => { promoEl.classList.add('hidden'); doMove(options.find((m) => m.promotion === t)); });
    promoChoicesEl.appendChild(b);
  }
  promoEl.classList.remove('hidden');
}
promoEl.addEventListener('click', (e) => {
  if (e.target === promoEl) { promoEl.classList.add('hidden'); selected = null; targets = []; renderMarks(); }
});

// ---------- 이동과 애니메이션 ----------
function tween(obj, to, { dur = 0.4, delay = 0, hop = 0.12, done } = {}) {
  obj.userData.tweening = true;
  tweens.push({ obj, from: obj.position.clone(), to, dur, t: -delay, hop, done });
}

function doMove(m) {
  const before = cur();
  const san = toSAN(before, m, allLegalMoves(before));
  const { state, captured } = applyMove(before, m);
  history.push({ state, san, move: m, captured, key: positionKey(state) });
  selected = null; targets = []; hintMove = null;
  busy = true;

  const mover = meshAt[m.fr][m.fc];
  const capR = m.fr, capC = m.enPassant ? m.tc : m.tc;
  const capMesh = m.enPassant ? meshAt[m.fr][m.tc] : meshAt[m.tr][m.tc];
  meshAt[m.fr][m.fc] = null;
  if (m.enPassant) meshAt[capR][capC] = null;
  meshAt[m.tr][m.tc] = mover;

  let pending = 1;
  const finish = () => {
    if (--pending > 0) return;
    if (m.promotion) {
      scene.remove(mover);
      allMeshes = allMeshes.filter((x) => x !== mover);
      const nm = makePiece({ type: m.promotion, color: before.turn });
      nm.position.set(sqX(m.tc), 0, sqZ(m.tr));
      meshAt[m.tr][m.tc] = nm;
      allMeshes.push(nm);
    }
    busy = false;
    result = evaluate();
    showTutor(Tutor.move(before, m, state, captured, label(before.turn),
      { result, warnHanging: !vsAI() || before.turn === config.human }));
    if (!vsAI() && autoCamEl.checked && !result) turnCamera(state.turn);
    refresh();
    maybeAI();
  };

  const hop = before.board[m.fr][m.fc].type === 'n' ? 0.9 : 0.15;
  tween(mover, new THREE.Vector3(sqX(m.tc), 0, sqZ(m.tr)), { dur: 0.45, hop, done: finish });
  if (capMesh) {
    pending++;
    capMesh.userData.dead = true;
    tween(capMesh, graveyardPos(before.turn), { dur: 0.6, delay: 0.3, hop: 1.4, done: finish });
  }
  if (m.castle) {
    pending++;
    const fromC = m.castle === 'K' ? 7 : 0, toC = m.castle === 'K' ? 5 : 3;
    const rook = meshAt[m.fr][fromC];
    meshAt[m.fr][fromC] = null;
    meshAt[m.fr][toC] = rook;
    tween(rook, new THREE.Vector3(sqX(toC), 0, sqZ(m.fr)), { dur: 0.45, delay: 0.2, hop: 0.6, done: finish });
  }
  refresh();
}

function evaluate() {
  const s = cur();
  if (allLegalMoves(s).length === 0) return inCheck(s) ? `체크메이트! ${label(opp(s.turn))} 승리` : '스테일메이트 · 무승부';
  if (s.halfmove >= 100) return '50수 규칙 · 무승부';
  const key = history[history.length - 1].key;
  if (history.filter((h) => h.key === key).length >= 3) return '3회 동형 반복 · 무승부';
  if (insufficientMaterial(s.board)) return '기물 부족 · 무승부';
  return null;
}

// ---------- 카메라 ----------
let camAnim = null;
function azimuthNow() {
  const v = camera.position.clone().sub(controls.target);
  return Math.atan2(v.x, v.z);
}
function setCameraAngle(az, polar = CAM_POLAR, radius = camRadius) {
  const t = controls.target;
  camera.position.set(
    t.x + radius * Math.sin(polar) * Math.sin(az),
    t.y + radius * Math.cos(polar),
    t.z + radius * Math.sin(polar) * Math.cos(az));
  camera.lookAt(t);
}
function turnCamera(color) {
  const v = camera.position.clone().sub(controls.target);
  const radius = v.length(), polar = Math.acos(v.y / radius);
  const from = azimuthNow();
  let to = color === 'w' ? 0 : Math.PI;
  let d = ((to - from + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  if (Math.abs(d) < 0.001) return;
  camAnim = { from, d, t: 0, dur: 1.1, polar0: polar, radius0: radius };
}

// ---------- 루프 ----------
const clock = new THREE.Clock();
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    if (tw.t < 0) continue;
    const k = Math.min(tw.t / tw.dur, 1), e = ease(k);
    tw.obj.position.lerpVectors(tw.from, tw.to, e);
    tw.obj.position.y += Math.sin(Math.PI * k) * tw.hop;
    if (k >= 1) {
      tw.obj.position.copy(tw.to);
      tw.obj.userData.tweening = false;
      tweens.splice(i, 1);
      tw.done && tw.done();
    }
  }
  for (const m of allMeshes) {
    if (m.userData.tweening || m.userData.dead) continue;
    m.position.y += (m.userData.lift - m.position.y) * Math.min(1, dt * 14);
  }
  if (camAnim) {
    camAnim.t += dt;
    const k = Math.min(camAnim.t / camAnim.dur, 1), e = ease(k);
    const polar = camAnim.polar0 + (CAM_POLAR - camAnim.polar0) * e;
    const radius = camAnim.radius0 + (camRadius - camAnim.radius0) * e;
    setCameraAngle(camAnim.from + camAnim.d * e, polar, radius);
    if (k >= 1) camAnim = null;
  } else {
    controls.update();
  }
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

// ---------- 버튼 ----------
const setup = createSetup((cfg) => newGame(cfg));
$('btn-new').addEventListener('click', () => { if (!busy) setup.open(true); });
$('btn-undo').addEventListener('click', () => {
  if (busy || history.length < 2) return;
  AIClient.cancel();
  thinking = false;
  history.pop();
  // 컴퓨터 대전에서는 내 차례가 될 때까지 되돌림
  if (vsAI() && cur().turn !== config.human && history.length > 1) history.pop();
  selected = null; targets = []; result = null; hintMove = null;
  showTutor(Tutor.intro(config.hidden));
  rebuild();
  if (!vsAI() && autoCamEl.checked) turnCamera(cur().turn);
  refresh();
  maybeAI();
});
$('btn-view').addEventListener('click', () => turnCamera(Math.abs(azimuthNow()) < Math.PI / 2 ? 'b' : 'w'));
$('btn-draw').addEventListener('click', () => {
  if (!busy && confirm('두 사람 모두 무승부에 합의했나요?')) { result = '합의 · 무승부'; selected = null; targets = []; refresh(); }
});
$('btn-resign').addEventListener('click', () => {
  const t = vsAI() ? config.human : cur().turn;
  const who = vsAI() ? '정말 기권할까요?' : `${NAME[t]}이 기권할까요?`;
  if (!busy && confirm(who)) {
    AIClient.cancel(); thinking = false;
    result = `${label(t)} 기권 · ${label(opp(t))} 승리`; selected = null; targets = []; refresh();
  }
});
$('btn-hint').addEventListener('click', () => {
  if (!config.tutor || result || thinking || busy || aiTurn()) return;
  const s = cur();
  tutorEl.innerHTML = '<div class="t-head"><span class="t-icon">💡</span>힌트를 찾는 중…</div>';
  AIClient.request(aiPayload(history, HINT_LEVEL)).then(({ id, move }) => {
    if (!AIClient.isCurrent(id) || cur() !== s) return;
    hintMove = matchMove(s, move);
    showTutor(Tutor.hint(s, hintMove));
    renderMarks();
  });
});
$('btn-rules').addEventListener('click', () => Tutor.openRules());
tutorOnEl.addEventListener('change', () => {
  config.tutor = tutorOnEl.checked;
  setup.save('tutor', config.tutor);
  hintMove = null;
  tutorEl.classList.toggle('hidden', !config.tutor);
  showTutor(Tutor.intro(config.hidden));
  refresh();
});
hiddenOnEl.addEventListener('change', () => {
  config.hidden = hiddenOnEl.checked;
  setup.save('hidden', config.hidden);
  showTutor(selected ? Tutor.piece(cur(), selected.r, selected.c, config.hidden) : Tutor.intro(config.hidden));
  refresh();
});

function flashBad(r, c) {
  badSq = { r, c };
  clearTimeout(flashTimer);
  statusEl.textContent = '❌ 둘 수 없는 수예요. 다시 생각해 보세요.';
  statusEl.classList.remove('bad'); void statusEl.offsetWidth; statusEl.classList.add('bad');
  flashTimer = setTimeout(() => { badSq = null; statusEl.classList.remove('bad'); refresh(); }, 1400);
}
autoCamEl.addEventListener('change', () => { if (autoCamEl.checked && !vsAI()) turnCamera(cur().turn); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { promoEl.classList.add('hidden'); selected = null; targets = []; renderMarks(); }
});
function fitView() {
  const w = window.innerWidth, h = window.innerHeight;
  const portrait = w <= 760 || h > w;
  camera.aspect = w / h;
  // 패널에 가리지 않도록 화면 중심을 옮김 (가로: 패널이 오른쪽, 세로: 패널이 아래)
  if (portrait) camera.setViewOffset(w, h, 0, h * 0.2, w, h);
  else camera.setViewOffset(w, h, 150, 0, w, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  // 판 전체 폭이 남는 화면 폭 안에 들어오도록 카메라 거리를 정함
  const usable = (portrait ? w : w - 300) / h;
  const halfH = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * usable);
  camRadius = Math.max(13.5, 5.6 / Math.tan(halfH) + 2.5);
  controls.maxDistance = Math.max(22, camRadius + 8);
  if (!camAnim) {
    const v = camera.position.clone().sub(controls.target);
    setCameraAngle(Math.atan2(v.x, v.z), Math.acos(v.y / v.length()), camRadius);
  }
}
window.addEventListener('resize', fitView);
fitView();

newGame();
$('loading').remove();
loop();
setup.open(false);
