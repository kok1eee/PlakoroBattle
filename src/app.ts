// @ts-nocheck  ponytail: UI 層は元の JS を移設しただけ。型付けは段階的に（ルール層は型付け済み）
import { load, rawData } from "./data";
import { computeDisplayDamage as computeDamage, resolveDamage } from "./rules/damage";
import { charaDiceOrientationAllowed, isCharaColorConditionMet } from "./rules/dice";
import { pushDiceModBadge, runEffectQueue as runQueue, type EffectHost } from "./rules/effects";
import { applyEvolution, evolutionStatDiff, evolutionTarget } from "./rules/evolution";
import { clearOpponentReservations, consumeOwnEffectsForTurn, nextTurn } from "./rules/turn";
import { FEMALE_TYPES, MALE_TYPES, FULL_CUSTOM, TYPE_KANJI, dieForDeck, faceCount, successProbability, validateDie, type EnergyDie } from "./rules/energy";
import { runMatches } from "./rules/battle";
import { mulberry32, seedFromQuery } from "./rules/rng";
import { charaRollCount, countEnergy, describeRoll, energyRollCount, extraEneType, judgeTurn, mostCommonEnergy, REPEAT_CAP, rerollCharaDice, rollEnergyFace, rollOrientation, rollRepeat, rollTurn } from "./rules/roll";

function computeDisplayDamage(mv, _mover, target) {
  return computeDamage(mv, target, MOVES);
}

const effectHost: EffectHost = {
  diceNumber: (max, mult, _c, cb) => showDicePrompt(max, mult, cb),
  charaDiceCount: (n, v, ctx, cb) => showCharaDiceCountPrompt(n, v, ctx, cb),
  charaDiceRepeat: (v, ctx, cb) => showCharaDiceRepeatPrompt(v, ctx, cb),
  bindWaza: (key, count, _c, cb) => showBindWazaPrompt(key, count, cb),
  eneCount: (v, ctx, cb) => showEneCountPrompt(v, ctx, cb),
  charaDiceEnemyManual: (o, v, ctx, cb) => showCharaDiceEnemyManualPrompt(o, v, ctx, cb),
  charaDiceComboEnemy: (n, o, v, ctx, cb) => showCharaDiceComboEnemyPrompt(n, o, v, ctx, cb),
  charaDiceSelect: (o, v, ctx, who, cb) => showCharaDiceSelectPrompt(o, v, ctx, who, cb),
  eneTypeCount: (t, v, ctx, cb) => showEneCountPrompt(v, ctx, cb),
};
function runEffectQueue(queue, idx, ctx, done) {
  runQueue(state.mode === "auto" ? autoEffectHost : effectHost, queue, idx, ctx, done);
}

// バトルモード: リアルモードで人に聞いていた数を、振った出目から答える
const autoEffectHost: EffectHost = {
  // 相手がエネコロを N 個振り、一番多いタイプの数を返す
  diceNumber: (max, mult, ctx, cb) => {
    const n = max / 2;
    const energy = Array.from({ length: n }, () => rollEnergyFace(ctx.opp.energyDie, state.rng));
    const top = mostCommonEnergy(energy);
    showAutoRollPrompt({
      title: "相手がエネコロを " + n + " 個振った",
      energy,
      summary: top.count ? "一番多いのは " + top.type + " " + top.count + " 個 → " + (top.count * mult) + " ダメージ追加" : "エネルギーが出なかった",
    }, () => cb(top.count));
  },
  // 「キャラコロを合計 N 回振る」: 最初に N 個振ってあるので、合った数をそのまま返す
  charaDiceCount: (_n, _v, _ctx, cb) => cb(state.resolvedRoll.judge.charaHits),
  // 「失敗するまで繰り返せる」: 1 回目は成功済み。続きを振る
  charaDiceRepeat: (v, ctx, cb) => {
    const ce = ctx.mv.chara.find(c => c.type === "DAMAGE_EXTRA_CHARADICE_REPEAT");
    const r0 = state.resolvedRoll.roll;
    const r = rollRepeat(ce ? ce.orientations : [], r0.charaFixed ? r0.chara[0] : null, state.resolvedRoll.failFaces, state.rng, REPEAT_CAP - 1, state.resolvedRoll.nullFaces);
    const total = 1 + r.successes;
    // 続きの向きもダメージ無効の対象（振った向き全部で見る）
    if (r.nullified) ctx.noDamage = true;
    showAutoRollPrompt({
      title: "キャラコロをくり返し振った",
      faces: r.faces,
      summary: r.nullified
        ? "合計 " + total + " 回成功。相手の効果の向きが出た → ダメージ無効"
        : r.stoppedByFail
        ? "相手の効果で " + r.faces[r.faces.length - 1] + " → そこで終了。合計 " + total + " 回成功 → " + (total * v) + " ダメージ追加"
        : "合計 " + total + " 回成功 → " + (total * v) + " ダメージ追加",
    }, () => cb(total));
  },
  // 相手のワザを封じる: 人が選ぶ（リアルモードと同じ画面）
  bindWaza: (key, count, _c, cb) => showBindWazaPrompt(key, count, cb),
  eneCount: (_v, ctx, cb) => cb(countEnergy(state.resolvedRoll.roll.energy, extraEneType(ctx.mv))),
  eneTypeCount: (t, _v, _ctx, cb) => cb(countEnergy(state.resolvedRoll.roll.energy, t)),
  // 相手のキャラコロを 1 回振る（「次の相手の番」の向き固定はここには効かせない）
  charaDiceEnemyManual: (orientations, v, _ctx, cb) => {
    const face = rollOrientation(state.rng);
    const ok = orientations.includes(face);
    showAutoRollPrompt({
      title: "相手のキャラコロを振った",
      faces: [face],
      summary: ok ? face + " が出た → " + v + " ダメージ追加" : face + " が出た → 追加なし",
    }, () => cb(ok));
  },
  charaDiceComboEnemy: (n, orientations, v, _ctx, cb) => {
    const faces = Array.from({ length: n }, () => rollOrientation(state.rng));
    const hits = faces.filter(x => orientations.includes(x)).length;
    showAutoRollPrompt({
      title: "相手のキャラコロを " + n + " 回振った",
      faces,
      summary: hits + " 回当たり → " + (hits * v) + " ダメージ追加",
    }, () => cb(hits));
  },
  // 「このワザで出たキャラコロの向き」
  charaDiceSelect: (_o, _v, _ctx, _who, cb) => cb(state.resolvedRoll.roll.chara[0]),
};



// タイプアイコン。画像が無いタイプ（ドラゴン）は漢字で代替する
const MISSING_TYPE_ICONS = new Set([]);
// 一覧・対戦のキャラ画像は同梱サムネを使う（無ければ公式ずかんへフォールバック）
function charImgAttr(c) {
  const local = `image/CHARA/${c.name}.webp`;
  return c.imageUrl
    ? `src="${local}" onerror="this.onerror=null;this.src='${c.imageUrl}'"`
    : `src="${local}"`;
}

// charImgAttr の要素版。文字列に埋めないので、名前や URL がそのまま属性値になる
function charImgEl(c) {
  const img = document.createElement("img");
  if (c.imageUrl) img.onerror = () => {
    img.onerror = null;
    img.src = c.imageUrl;
  };
  img.src = `image/CHARA/${c.name}.webp`;
  return img;
}

function typeIcon(t, cls = "img-icon") {
  return MISSING_TYPE_ICONS.has(t)
    ? `<span class="${cls} type-icon-text" aria-label="${t}">${TYPE_KANJI[t] ?? t}</span>`
    : `<img src="image/ICON/${t}.webp" class="${cls}" alt="${t}">`;
}

const backUrl = (type) => (type === "ドラゴン" ? "" : `url('image/BACK/back_${type}.webp')`);

function backImage(type) {
  // 公式の背景が無いタイプは色だけにする（404 を出さない）
  return type === "ドラゴン" ? "" : `background-image:url('image/BACK/back_${type}.webp');`;
}

function typeVar(t) {
  return `var(--t-${t})`;
}

const TYPE_BG_COLORS = {
  "無色": "#E4DFD2",
  "ちょう": "#DCC4EC",
  "かくとう": "#FFC79A",
  "ほのお": "#FFACAC",
  "みず": "#A8D4EA",
  "くさ": "#B8E6C0",
  "はがね": "#D3D6DA",
  "あく": "#A3D9CE",
  "ひこう": "#C6E6FA",
  "かみなり": "#FFE58A",
  "ドラゴン": "#B7A6E8"
};

const TYPE_BG_FALLBACK = "#ECEAE3";

const CARD_BOTTOM_DARK = "#262420";

function typeBgColor(t) {
  return TYPE_BG_COLORS[t] || TYPE_BG_FALLBACK;
}

const PRELOAD_IMAGE_PATHS = [ "image/ICON/キャラコロ.webp", "image/ICON/進化サイコロ.webp", "image/ICON/エネコロ1.webp", "image/ICON/エネコロ2.webp", "image/ICON/エネコロ3.webp", "image/ICON/エネコロ4.webp", "image/ICON/エネコロ5.webp", "image/ICON/エネコロ6.webp", ...Object.keys(TYPE_BG_COLORS).filter(t => t !== "ドラゴン").map(t => `image/BACK/back_${t}.webp`) ];

let preloadedImages = [];

const IMAGE_LOAD_CACHE_KEY = "plakoro_image_load_cache_v1";

function readImageLoadCache() {
  try {
    const raw = localStorage.getItem(IMAGE_LOAD_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    return {};
  }
}

function markImageLoaded(src) {
  try {
    const cache = readImageLoadCache();
    if (!cache[src]) {
      cache[src] = Date.now();
      localStorage.setItem(IMAGE_LOAD_CACHE_KEY, JSON.stringify(cache));
    }
  } catch (e) {}
}

function loadImageWithTimeout(src, timeoutMs) {
  return new Promise(resolve => {
    let settled = false;
    const img = new Image;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(img);
    };
    img.onload = () => {
      markImageLoaded(src);
      finish();
    };
    img.onerror = finish;
    setTimeout(finish, timeoutMs);
    img.src = src;
  });
}

function preloadEssentialImages() {
  const cache = readImageLoadCache();
  preloadedImages = PRELOAD_IMAGE_PATHS.map(src => {
    const timeoutMs = cache[src] ? 1500 : 4e3;
    return loadImageWithTimeout(src, timeoutMs);
  });
  return Promise.all(preloadedImages);
}

// 先読みは裏で進める。終わるのを待つと、回線が遅いときにタイトルが出るまで数秒かかる
preloadEssentialImages();

let CHARACTERS = [];

let MOVES = {};

let isLoading = true;

let loadError = null;

async function loadData() {
  isLoading = true;
  loadError = null;
  render();
  // マスターデータは data/plakoro-data.json に同梱（外部DBに依存しない）
  const charaData = rawData.chara;
  const wazaData = rawData.waza;
  if (!charaData || charaData.length === 0 || !wazaData || wazaData.length === 0) {
    console.error("キャラ/ワザデータが0件でした。", charaData, wazaData);
    isLoading = false;
    loadError = "データ（data/plakoro-data.json）が読み込めませんでした。ファイルの配置をご確認ください。";
    render();
    return;
  }
  ({ MOVES, CHARACTERS } = load(rawData));
  isLoading = false;
  render();
}

function newPlayer(name) {
  return {
    name: name,
    character: null,
    moveIds: [],
    locked: false,
    hp: 0,
    maxHp: 0,
    lastMoveId: null,
    incomingDamageMod: 0,
    incomingDamageNullify: null,
    diceMod: 0,
    diceModBadges: [],
    bannedMoveIds: [],
    bannedMoveSourceName: "",
    committedBannedMoveIds: [],
    committedBannedMoveSourceName: "",
    charaDiceBlocked: false,
    fixCharaDice: null,
    charaDiceBlockedDisplay: undefined,
    fixCharaDiceDisplay: undefined,
    lastMoveFailed: false,
    committedLastMoveId: null,
    committedLastMoveFailed: false,
    energyDice: 3,
    energyDie: loadEnergyDie(name),
    dieCustomized: false,
    nextMoveFailFaces: [],
    incomingDamageNullifyMax: null,
    nextDamageNullifyFaces: [],
    rerollChara: 0,
    tookDamageLastOpponentTurn: false
  };
}

// 起動時と「もう一度遊ぶ」で同じ初期状態を使う
function initialState() {
  return {
    phase: "select",
    players: {
      A: newPlayer("トレーナーA"),
      B: newPlayer("トレーナーB")
    },
    firstPlayer: null,
    turnPlayer: null,
    turnCount: 0,
    modal: null,
    editingPlayerKey: null,
    selectedMove: null,
    winner: null,
    revealed: false,
    effectPrompt: null,
    repeatUsesLeft: null,
    repeatActive: false,
    evoResume: null,
    mode: null,
    simStats: null,
    seed: null,
    rng: null,
    roll: null,
    resolvedRoll: null
  };
}

let state = initialState();

function opponentKey(k) {
  return k === "A" ? "B" : "A";
}

const app = document.getElementById("app");

let lastModalSheetSignature = null;

function getModalSheetSignature() {
  const m = state.modal;
  if (!m) return null;
  return m.type + ":" + (m.playerKey || "") + ":" + (m.tempChar ? m.tempChar.id : "");
}

function renderBoard() {
  const board = document.createElement("div");
  board.className = "board";
  const row = document.createElement("div");
  row.className = "player-row";
  row.appendChild(renderPlayerCard("A"));
  row.appendChild(renderPlayerCard("B"));
  board.appendChild(row);
  return board;
}

function renderTurnBoard() {
  const board = document.createElement("div");
  board.className = "board turn-board";
  const row = document.createElement("div");
  row.className = "player-row turn-row";
  [ "A", "B" ].forEach(key => {
    const card = renderPlayerCard(key);
    card.classList.add(key === state.turnPlayer ? "turn-active" : "turn-inactive");
    row.appendChild(card);
  });
  board.appendChild(row);
  return board;
}

function render() {
  const prevSheet = app.querySelector(".modal-sheet");
  const prevScrollTop = prevSheet ? prevSheet.scrollTop : 0;
  app.innerHTML = "";
  if (isLoading) {
    app.innerHTML = `<div style="display:flex; height:100%; align-items:center; justify-content:center; font-weight:800; font-size:16px; color:var(--sub);">NOW LOADING...</div>`;
    return;
  }
  if (loadError) {
    const errWrap = document.createElement("div");
    errWrap.style.cssText = "display:flex; flex-direction:column; align-items:center; justify-content:center; height:100%; gap:14px; padding:24px; text-align:center;";
    const msg = document.createElement("div");
    msg.style.cssText = "font-weight:800; font-size:14px; color:var(--ink); line-height:1.6;";
    msg.textContent = "LOADINGに失敗しました";
    const sub = document.createElement("div");
    sub.style.cssText = "font-size:12px; color:var(--sub); max-width:320px; line-height:1.6;";
    sub.textContent = loadError;
    const btn = document.createElement("button");
    btn.className = "btn";
    btn.textContent = "もう一度読み込む";
    btn.onclick = () => loadData();
    errWrap.appendChild(msg);
    errWrap.appendChild(sub);
    errWrap.appendChild(btn);
    app.appendChild(errWrap);
    return;
  }
  if (!state.mode) {
    app.appendChild(renderTitle());
    return;
  }
  if (state.mode === "sim") {
    app.appendChild(renderSimulation());
    return;
  }
  const inBattleBoard = state.phase === "moveSelect" || state.phase === "diceRoll" || state.phase === "resolve" || state.phase === "effectPrompt";
  app.appendChild(inBattleBoard ? renderTurnBoard() : state.phase === "select" ? renderSelectBoard() : renderBoard());
  if (state.phase === "select" && !bothLocked()) {
    const hint = document.createElement("div");
    hint.className = "center-hint";
    hint.textContent = "";
    app.appendChild(hint);
  }
  if (state.phase === "moveSelect") app.appendChild(renderMoveSelectPanel());
  if (state.phase === "diceRoll") app.appendChild(state.mode === "auto" ? renderAutoRollOverlay() : renderDiceOverlay());
  if (state.phase === "resolve" || state.phase === "effectPrompt") app.appendChild(renderResolveMovesPanel());
  if (state.phase === "effectPrompt") app.appendChild(renderEffectPromptOverlay());
  if (state.phase === "win") app.appendChild(renderWinOverlay());
  if (state.modal) app.appendChild(renderModal());
  const newSheet = app.querySelector(".modal-sheet");
  const newSheetSignature = getModalSheetSignature();
  if (newSheet && newSheetSignature !== null && newSheetSignature === lastModalSheetSignature) {
    newSheet.scrollTop = prevScrollTop;
  }
  lastModalSheetSignature = newSheetSignature;
}

function renderTitle() {
  const wrap = document.createElement("div");
  wrap.style.cssText = "display:flex; flex-direction:column; align-items:center; justify-content:center; height:100%; gap:18px; padding:24px;";
  const title = document.createElement("div");
  title.style.cssText = "font-size:34px; font-weight:900; letter-spacing:2px;";
  title.textContent = "プラコロバトル";
  const sub = document.createElement("div");
  sub.style.cssText = "font-size:12px; color:var(--sub-strong); margin-bottom:6px;";
  sub.textContent = "あそびかたを選んでください";
  const mk = (label, desc, onClick, primary) => {
    const b = document.createElement("button");
    b.className = "btn wide";
    b.style.cssText = `width:min(420px,86%); padding:16px; text-align:left; ${primary ? "background:#AEFF3E; color:#2A2A2A;" : "background:#fff; color:var(--ink); border:2px solid var(--line); box-shadow:none;"}`;
    b.innerHTML = `<div style="font-size:16px; font-weight:800;">${label}</div><div style="font-size:11px; opacity:.75; margin-top:2px;">${desc}</div>`;
    b.onclick = onClick;
    return b;
  };
  wrap.appendChild(title);
  wrap.appendChild(sub);
  wrap.appendChild(mk("リアルモード", "実物のコロを振って、出た結果を入力する", () => { state.mode = "real"; state.phase = "select"; render(); }, true));
  wrap.appendChild(mk("バトルモード", "アプリがコロを振って、成功・失敗まで自動で判定する", () => { state.mode = "auto"; state.phase = "select"; render(); }, false));
  // シミュレーションモードは準備中のため非表示（renderSimulation は残している）
  return wrap;
}

function renderSimulation() {
  const wrap = document.createElement("div");
  wrap.style.cssText = "display:flex; flex-direction:column; gap:10px; height:100%; padding:16px; overflow:auto;";
  const head = document.createElement("div");
  head.style.cssText = "display:flex; align-items:center; gap:10px;";
  const back = document.createElement("button");
  back.className = "btn";
  back.style.cssText = "font-size:12px; padding:6px 12px;";
  back.textContent = "← もどる";
  back.onclick = () => { state.mode = null; state.simStats = null; render(); };
  const t = document.createElement("div");
  t.style.cssText = "font-size:18px; font-weight:900;";
  t.textContent = "シミュレーション";
  head.appendChild(back); head.appendChild(t);
  wrap.appendChild(head);

  const note = document.createElement("div");
  note.style.cssText = "font-size:11px; color:var(--sub); line-height:1.6;";
  note.textContent = "たねポケモンの総当たりを自動で対戦させます。プロンプトが必要な効果は単純な答えで進めるため、結果は参考値です。";
  wrap.appendChild(note);

  const dieBtn = document.createElement("button");
  dieBtn.className = "btn wide";
  dieBtn.style.cssText = "padding:10px; background:#fff; color:var(--ink); border:2px solid var(--line); box-shadow:none;";
  dieBtn.textContent = `エネコロ設定（参考）: ${dieSummary(state.players.A.energyDie)}`;
  dieBtn.onclick = () => {
    const p = state.players.A;
    state.modal = { type: "die", playerKey: "A", draft: { ...p.energyDie, round: [...p.energyDie.round], square: [...p.energyDie.square] } };
    render();
  };
  wrap.appendChild(dieBtn);

  const run = document.createElement("button");
  run.className = "btn wide";
  run.style.cssText = "padding:12px; background:#AEFF3E; color:#2A2A2A;";
  run.textContent = "総当たりを実行（各ペア 3 戦）";
  run.onclick = () => {
    run.disabled = true;
    run.textContent = "計算中...";
    setTimeout(() => {
      state.simStats = runMatches(CHARACTERS.filter(c => (c.stage ?? 1) === 1), MOVES, 3, Math.random);
      render();
    }, 50);
  };
  wrap.appendChild(run);

  const stats = state.simStats;
  if (stats) {
    const meta = document.createElement("div");
    meta.style.cssText = "font-size:11px; color:var(--sub);";
    meta.textContent = `平均 ${stats.averageTurns.toFixed(1)} ターン / ${stats.byCharacter[0]?.games ?? 0} 戦ずつ`;
    wrap.appendChild(meta);

    const table = document.createElement("div");
    table.style.cssText = "display:grid; grid-template-columns:1fr auto; gap:2px 10px; font-size:12px;";
    stats.byCharacter.slice(0, 12).forEach((s, i) => {
      const name = document.createElement("div");
      name.textContent = `${i + 1}. ${s.chara}`;
      const pct = document.createElement("div");
      pct.style.cssText = "text-align:right; font-weight:800;";
      pct.textContent = `${Math.round((s.wins / s.games) * 100)}%`;
      table.appendChild(name); table.appendChild(pct);
    });
    wrap.appendChild(table);
  }
  return wrap;
}

function bothLocked() {
  return state.players.A.locked && state.players.B.locked;
}

// バトルモード: 対戦開始時にシードとエネコロの面を決める（対戦中は変えない）
function startAutoBattle() {
  const fromUrl = seedFromQuery(location.search);
  state.seed = fromUrl !== null ? fromUrl : (Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0;
  state.rng = mulberry32(state.seed);
  console.info("[plakoro] seed=" + state.seed);
  ["A", "B"].forEach(k => {
    state.players[k].energyDie = autoDieFor(state.players[k]);
  });
}

// 選んだワザ 4 枚＋進化先で選んだワザのコストから、エネコロの面を 1 つ組む（3 個とも同じ構成）
function autoDieFor(p) {
  const ids = [...p.moveIds];
  const hist = loadMoveHistory();
  evolutionChain(p.character).forEach(c => {
    const h = hist[c.id];
    const valid = Array.isArray(h) && h.length === 4 && h.every(mid => c.moves.includes(mid));
    ids.push(...(valid ? h : c.moves.slice(0, 4)));
  });
  return dieForDeck(ids.map(id => MOVES[id].cost));
}

function hpBarClass(p) {
  if (p.maxHp <= 0) return "";
  const ratio = p.hp / p.maxHp;
  if (ratio <= .2) return "crit";
  if (ratio <= .5) return "low";
  return "";
}

function renderPlayerCard(key) {
  const p = state.players[key];
  const inBattlePhase = state.phase === "moveSelect" || state.phase === "diceRoll" || state.phase === "resolve";
  const isActiveTurn = state.turnPlayer === key && inBattlePhase;
  const card = document.createElement("div");
  card.className = "player-card" + (isActiveTurn ? " active-turn" : "");
  card.id = "card-" + key;
  const showAsSelected = p.locked && state.revealed;
  const row1 = document.createElement("div");
  row1.className = "pc-row1";
  row1.style.background = showAsSelected ? inBattlePhase ? isActiveTurn ? typeBgColor(p.character.type) : "#FFFFFF" : typeBgColor(p.character.type) : "var(--card)";
  const iconCol = document.createElement("div");
  iconCol.className = "pc-icon-col";
  const slot = document.createElement("div");
  if (!showAsSelected) {
    slot.className = "mon-slot null-slot";
    slot.textContent = "未選択";
  } else {
    slot.className = "mon-slot";
    const picSrc = `image/CHARA/${p.character.name}.webp`;
    slot.innerHTML = `<img src="${picSrc}" class="img-icon" alt="${p.character.name}">`;
  }
  slot.onclick = () => onCardTap(key);
  iconCol.appendChild(slot);
  row1.appendChild(iconCol);
  const infoCol = document.createElement("div");
  infoCol.className = "pc-info-col";
  const status = document.createElement("div");
  status.className = "pc-status";
  if (showAsSelected) {
    status.textContent = p.incomingDamageMod ? `効果: 次に受けるダメージ${p.incomingDamageMod > 0 ? "+" : ""}${p.incomingDamageMod}` : "";
  }
  infoCol.appendChild(status);
  const nameHp = document.createElement("div");
  nameHp.className = "pc-name-hp";
  const nameWrap = document.createElement("div");
  nameWrap.className = "pc-name-wrap";
  if (showAsSelected) {
    const typeIconEl = document.createElement("div");
    typeIconEl.className = "pc-type-icon";
    typeIconEl.innerHTML = `${typeIcon(p.character.type)}`;
    nameWrap.appendChild(typeIconEl);
  }
  const nm = document.createElement("div");
  nm.className = "pc-name";
  nm.textContent = showAsSelected ? p.character.name : p.name;
  nameWrap.appendChild(nm);
  if (showAsSelected) {
    const wkInline = document.createElement("div");
    wkInline.className = "wk-inline";
    wkInline.innerHTML = `<span>弱点:</span><div class="tw-icon">${typeIcon(p.character.weakness)}</div>`;
    nameWrap.appendChild(wkInline);
  }
  const hpNum = document.createElement("div");
  hpNum.className = "pc-hp-num" + (showAsSelected ? " " + hpBarClass(p) : "");
  hpNum.id = "hpnum-" + key;
  hpNum.textContent = showAsSelected ? `${Math.max(0, p.hp)}` : "";
  nameHp.appendChild(nameWrap);
  nameHp.appendChild(hpNum);
  infoCol.appendChild(nameHp);
  const weakHp = document.createElement("div");
  weakHp.className = "pc-weak-hpbar";
  const weak = document.createElement("div");
  weak.className = "pc-weak";
  weak.textContent = showAsSelected ? "HP" : p.locked ? "選択済み" : "";
  const barWrap = document.createElement("div");
  barWrap.className = "pc-hpbar-wrap";
  const bg = document.createElement("div");
  bg.className = "hp-bar-bg";
  const fill = document.createElement("div");
  fill.className = "hp-bar-fill " + (showAsSelected ? hpBarClass(p) : "");
  fill.style.width = showAsSelected ? Math.max(0, p.hp / p.maxHp * 100) + "%" : "0%";
  fill.id = "hpfill-" + key;
  bg.appendChild(fill);
  barWrap.appendChild(bg);
  weakHp.appendChild(weak);
  weakHp.appendChild(barWrap);
  infoCol.appendChild(weakHp);
  row1.appendChild(infoCol);
  card.appendChild(row1);
  const row2 = document.createElement("div");
  row2.className = "pc-row2" + (showAsSelected ? " revealed" : "");
  row2.style.background = showAsSelected ? CARD_BOTTOM_DARK : "var(--card)";
  const mm = document.createElement("div");
  mm.className = "moves-mini";
  if (showAsSelected) {
    p.moveIds.forEach(mid => {
      const mv = MOVES[mid];
      const d = document.createElement("div");
      d.className = "move-mini" + (p.lastMoveId === mid ? " used-last" : "");
      d.textContent = mv.name;
      mm.appendChild(d);
    });
  } else {
    for (let i = 0; i < 4; i++) {
      const d = document.createElement("div");
      d.className = "move-mini";
      d.textContent = "?";
      mm.appendChild(d);
    }
  }
  row2.appendChild(mm);
  card.appendChild(row2);
  return card;
}

const MOVE_HISTORY_STORAGE_KEY = "baycal_move_select_history_v1";

const ENERGY_DIE_KEY = "plakoro_energy_die_v1";

function dieSummary(die) {
  const types = [...new Set([die.male, die.female, ...die.round, ...die.square])];
  return types.map(t => `${t}${faceCount(die, t)}面`).join(" / ");
}

function loadEnergyDie(playerName) {
  try {
    const raw = localStorage.getItem(ENERGY_DIE_KEY + ":" + playerName);
    if (!raw) return FULL_CUSTOM("くさ");
    const d = JSON.parse(raw);
    return validateDie(d).length === 0 ? d : FULL_CUSTOM("くさ");
  } catch (e) {
    return FULL_CUSTOM("くさ");
  }
}

function saveEnergyDie(playerName, die) {
  try {
    localStorage.setItem(ENERGY_DIE_KEY + ":" + playerName, JSON.stringify(die));
  } catch (e) {}
}

function loadMoveHistory() {
  try {
    const raw = localStorage.getItem(MOVE_HISTORY_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveMoveHistoryForChar(charId, moveIds) {
  try {
    const hist = loadMoveHistory();
    hist[charId] = moveIds;
    localStorage.setItem(MOVE_HISTORY_STORAGE_KEY, JSON.stringify(hist));
  } catch (e) {}
}

function onCardTap(key) {
  const p = state.players[key];
  if (state.phase !== "select") return;
  if (!p.locked) {
    openCharSelect(key);
  } else {
    openMoveSelect(key, p.character);
    state.modal.tempMoves = [ ...p.moveIds ];
  }
}

function openCharSelect(key) {
  state.modal = {
    type: "char",
    playerKey: key,
    tempChar: null
  };
  render();
}

function openMoveSelect(key, char) {
  const hist = loadMoveHistory();
  const saved = hist[char.id];
  const validSaved = Array.isArray(saved) && saved.length === 4 && saved.every(mid => char.moves.includes(mid));
  state.modal = {
    type: "move",
    playerKey: key,
    tempChar: char,
    tempMoves: validSaved ? [ ...saved ] : []
  };
  render();
}

function renderModal() {
  const wrap = document.createElement("div");
  wrap.className = "modal-overlay";
  wrap.onclick = e => {
    if (e.target === wrap) {
      state.modal = null;
      render();
    }
  };
  const sheet = document.createElement("div");
  sheet.className = "modal-sheet";
  wrap.appendChild(sheet);
  const m = state.modal;
  if (m.type === "char") buildCharModal(sheet, m);
  if (m.type === "move") buildMoveModal(sheet, m);
  if (m.type === "die") buildDieModal(sheet, m);
  return wrap;
}


// エネコロの構築。実物どおり「オス1・メス1・○2・□2」を選ぶ。
function buildDieModal(sheet, m) {
  const title = document.createElement("div");
  title.className = "modal-title";
  title.textContent = "エネコロを組む";
  sheet.appendChild(title);

  const hint = document.createElement("div");
  hint.style.cssText = "font-size:11px; color:var(--sub); line-height:1.5; margin-bottom:8px;";
  hint.textContent = "オス側は 草・炎・水・雷・鋼、メス側は 超・闘・悪・空・無色。○は1エネ、□は2エネ。1タイプは最大5面まで。";
  sheet.appendChild(hint);

  const makeSelect = (label, value, options, onChange) => {
    const row = document.createElement("div");
    row.style.cssText = "display:flex; align-items:center; gap:8px; margin-bottom:8px;";
    const l = document.createElement("div");
    l.style.cssText = "width:76px; font-size:12px; font-weight:700;";
    l.textContent = label;
    const sel = document.createElement("select");
    sel.style.cssText = "flex:1; padding:8px; font-size:13px; border-radius:10px; border:2px solid var(--line); background:#fff;";
    options.forEach(t => {
      const o = document.createElement("option");
      o.value = t; o.textContent = t; if (t === value) o.selected = true;
      sel.appendChild(o);
    });
    sel.onchange = () => { onChange(sel.value); render(); };
    row.appendChild(l); row.appendChild(sel);
    return row;
  };

  const d = m.draft;
  const all = [...MALE_TYPES, ...FEMALE_TYPES];
  sheet.appendChild(makeSelect("オス(凸)", d.male, [...MALE_TYPES], v => { d.male = v; }));
  sheet.appendChild(makeSelect("メス(凹)", d.female, [...FEMALE_TYPES], v => { d.female = v; }));
  sheet.appendChild(makeSelect("○1", d.round[0], all, v => { d.round[0] = v; }));
  sheet.appendChild(makeSelect("○2", d.round[1], all, v => { d.round[1] = v; }));
  sheet.appendChild(makeSelect("□1", d.square[0], all, v => { d.square[0] = v; }));
  sheet.appendChild(makeSelect("□2", d.square[1], all, v => { d.square[1] = v; }));

  const p = state.players[m.playerKey];
  const summary = document.createElement("div");
  summary.style.cssText = "font-size:12px; color:var(--ink); background:var(--bg); border-radius:10px; padding:8px; margin:6px 0;";
  summary.textContent = `いまの構成: ${dieSummary(d)}`;
  sheet.appendChild(summary);

  const errs = validateDie(d);
  if (errs.length) {
    const e = document.createElement("div");
    e.style.cssText = "font-size:12px; color:#B03A3A; margin-bottom:8px;";
    e.textContent = errs.map(x => x.message).join(" / ");
    sheet.appendChild(e);
  }

  const recBtn = document.createElement("button");
  recBtn.className = "btn wide";
  recBtn.style.cssText = "margin:6px 0; font-size:13px; padding:10px; background:#fff; color:var(--ink); border:2px solid var(--line); box-shadow:none;";
  recBtn.textContent = p.moveIds.length ? "選んだワザ 4 枚に合わせて組む" : "このポケモンのタイプに合わせて組む";
  recBtn.onclick = () => {
    const costs = p.moveIds.length ? p.moveIds.map(id => MOVES[id].cost) : [[p.character.type]];
    const rec = dieForDeck(costs);
    if (validateDie(rec).length) return;
    m.draft.male = rec.male;
    m.draft.female = rec.female;
    m.draft.round = [...rec.round];
    m.draft.square = [...rec.square];
    render();
  };
  sheet.appendChild(recBtn);

  const btn = document.createElement("button");
  btn.className = "btn wide";
  btn.textContent = "この構成にする";
  btn.style.background = "#AEFF3E";
  btn.disabled = errs.length > 0;
  btn.style.opacity = errs.length ? .4 : 1;
  btn.onclick = () => {
    if (errs.length) return;
    p.energyDie = m.draft;
    p.dieCustomized = true;
    saveEnergyDie(p.name, m.draft);
    state.modal = null;
    render();
  };
  sheet.appendChild(btn);
}

function buildCharModal(sheet, m) {
  const title = document.createElement("div");
  title.className = "modal-title";
  title.textContent = "ポケモンを選択";
  sheet.appendChild(title);
  // 進化後のポケモンは最初から選べない（たねだけ）
  const selectable = CHARACTERS.filter(c => (c.stage ?? 1) === 1);
  if (selectable.length === 0) {
    const empty = document.createElement("div");
    empty.style.cssText = "text-align:center; color:var(--sub); font-size:12px; padding:16px 10px; line-height:1.6;";
    empty.textContent = "選択できるポケモンがありません。データベースにキャラクターが登録されているかご確認ください。";
    sheet.appendChild(empty);
    return;
  }
  // パック単位で絞る（画像を一度に取りに行かせない）
  const PACK_ORDER = ["スタートセット", "進化セット", "たんけんボックス01", "たんけんボックス02", "プロモ", "その他"];
  const packs = [...new Set(selectable.map(c => c.pack || "その他"))]
    .sort((a, b) => PACK_ORDER.indexOf(a) - PACK_ORDER.indexOf(b));
  const current = m.pack && packs.includes(m.pack) ? m.pack : packs[0];
  m.pack = current;
  const tabs = document.createElement("div");
  tabs.style.cssText = "display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px;";
  packs.forEach(pk => {
    const b = document.createElement("button");
    const on = pk === current;
    b.className = "btn";
    b.style.cssText = `font-size:12px; padding:6px 12px; ${on ? "background:#AEFF3E; color:#2A2A2A;" : "background:#fff; color:var(--sub); border:2px solid var(--line); box-shadow:none;"}`;
    b.textContent = `${pk}（${selectable.filter(c => (c.pack || "その他") === pk).length}）`;
    b.onclick = () => { m.pack = pk; render(); };
    tabs.appendChild(b);
  });
  sheet.appendChild(tabs);

  const grid = document.createElement("div");
  grid.className = "grid-2";
  selectable.filter(c => (c.pack || "その他") === current).forEach(c => {
    const card = document.createElement("div");
    card.className = "pick-card";
    card.innerHTML = `\n      <div class="pick-top" style="background:${typeBgColor(c.type)}">\n        <div class="pick-type-icon">${typeIcon(c.type)}</div>\n        <div class="ic"><img ${charImgAttr(c)} class="img-icon" alt="${c.name}" loading="lazy" decoding="async"></div>
        ${c.evolvesTo ? `<div class="evo-badge">進化セット</div>` : ""}\n      </div>\n      <div class="pick-bottom">\n        <div class="nm-row">\n          <span class="nm">${c.name}</span>\n          <span class="nm-wk">(弱点:${typeIcon(c.weakness, "img-icon nm-wk-icon")})</span>\n        </div>\n      </div>`;
    card.onclick = () => openMoveSelect(m.playerKey, c);
    grid.appendChild(card);
  });
  sheet.appendChild(grid);
}

function buildMoveModal(sheet, m) {
  const title = document.createElement("div");
  title.className = "modal-title";
  title.textContent = `${m.tempChar.name} のワザを4つ選択`;
  sheet.appendChild(title);
  const list = document.createElement("div");
  list.className = "move-pick-list";
  const hist = loadMoveHistory();
  const savedForThisChar = hist[m.tempChar.id];
  const historySet = Array.isArray(savedForThisChar) && savedForThisChar.length === 4 && savedForThisChar.every(mid => m.tempChar.moves.includes(mid)) ? new Set(savedForThisChar) : null;
  const orderedMoveIds = historySet ? [ ...savedForThisChar, ...m.tempChar.moves.filter(mid => !historySet.has(mid)) ] : m.tempChar.moves;
  orderedMoveIds.forEach(mid => {
    const mv = MOVES[mid];
    const el = document.createElement("div");
    const selectOrder = m.tempMoves.indexOf(mid);
    const selected = selectOrder !== -1;
    const maxedOut = !selected && m.tempMoves.length >= 4;
    el.className = "move-card" + (selected ? " selected" : "") + (maxedOut ? " disabled" : "");
    if (selected) el.dataset.selectOrder = String(selectOrder + 1);
    el.innerHTML = `\n      <div class="mc-top" style="background-color:${typeBgColor(mv.type)}; ${backImage(mv.type)} background-size:cover; background-position:center;">\n        <div class="mc-top-row">\n          <div class="mc-typename">\n            <div class="mc-type-icon">${typeIcon(mv.type)}</div>\n            <div class="mc-name-big">${mv.name}</div>\n          </div>\n          <div class="mc-right-stack">\n            <div class="mc-cost">${mv.cost.map(t => `<div class="cost-dot">${typeIcon(t)}</div>`).join("")}</div>\n            <div class="mc-dmg">${mv.baseDamage}</div>\n          </div>\n        </div>\n        ${mv.effect ? `<div class="mc-effect">${mv.effect}</div>` : ""}\n      </div>\n      <div class="mc-bottom">\n        ${mv.chara.map(ce => `\n          <div class="mc-chara-row">\n            <div style="display:flex; gap:2px; flex-shrink:0;">\n              ${ce.orientations.map(ori => `<div class="oi"><img src="image/ICON/${ori}.webp" class="img-icon" alt="${ori}"></div>`).join("")}\n            </div>\n            <div class="txt">${ce.text}</div>\n          </div>`).join("")}\n      </div>\n    `;
    el.onclick = () => {
      if (selected) {
        m.tempMoves = m.tempMoves.filter(x => x !== mid);
        render();
      } else if (m.tempMoves.length < 4) {
        m.tempMoves.push(mid);
        render();
        if (m.tempMoves.length === 4) {
          requestAnimationFrame(() => {
            const sheet = document.querySelector(".modal-sheet");
            if (sheet) sheet.scrollTo({
              top: sheet.scrollHeight,
              behavior: "smooth"
            });
          });
        }
      }
    };
    list.appendChild(el);
  });
  sheet.appendChild(list);
  const btn = document.createElement("button");
  btn.className = "btn wide";
  btn.textContent = "選択したワザで確定";
  btn.disabled = m.tempMoves.length !== 4;
  btn.style.opacity = m.tempMoves.length !== 4 ? .4 : 1;
  btn.style.background = "#AEFF3E";
  btn.style.color = "#2A2A2A";
  btn.style.boxShadow = "0 3px 10px rgba(174,255,62,.4)";
  btn.style.padding = "24px 20px";
  btn.style.marginTop = "10px";
  btn.style.fontSize = "18px";
  btn.style.fontFamily = "'CorporateLogoBold','Hiragino Sans','Noto Sans JP',sans-serif";
  btn.onclick = () => {
    if (m.tempMoves.length !== 4) return;
    const p = state.players[m.playerKey];
    if (m.setup) {
      // 準備時の進化先: 記録して次の段階へ
      saveMoveHistoryForChar(m.tempChar.id, m.tempMoves);
      openNextEvoSetup(m.playerKey);
      return;
    }
    if (m.evolve) {
      // 進化直後はキャラと HP を変えない（進化の適用で更新済み）。ワザ 4 枚だけ決める
      p.moveIds = m.tempMoves;
      saveMoveHistoryForChar(m.tempChar.id, m.tempMoves);
      state.modal = null;
      const resume = state.evoResume;
      state.evoResume = null;
      render();
      if (resume) resume();
      return;
    }
    p.character = m.tempChar;
    p.energyDice = m.tempChar.energyDice ?? 3;
    p.moveIds = m.tempMoves;
    if (!p.dieCustomized) p.energyDie = dieForDeck(m.tempMoves.map(id => MOVES[id].cost));
    p.locked = true;
    p.hp = m.tempChar.hp;
    p.maxHp = m.tempChar.hp;
    saveMoveHistoryForChar(m.tempChar.id, m.tempMoves);
    state.modal = null;
    // 進化するなら、進化先のワザ 4 枚も準備時に決めておく（対戦中の迷いをなくす）
    const chain = evolutionChain(m.tempChar);
    if (chain.length) {
      state.evoSetupQueue = chain;
      openNextEvoSetup(m.playerKey);
      return;
    }
    render();
  };
  sheet.appendChild(btn);
}

function evolutionChain(chara) {
  const byId = charaById();
  const out = [];
  let cur = chara;
  while (cur && cur.evolvesTo && out.length < 3) {
    const next = byId.get(cur.evolvesTo);
    if (!next) break;
    out.push(next);
    cur = next;
  }
  return out;
}

function openNextEvoSetup(playerKey) {
  const queue = state.evoSetupQueue || [];
  const next = queue.shift();
  if (!next) {
    state.evoSetupQueue = [];
    state.modal = null;
    render();
    return;
  }
  const hist = loadMoveHistory()[next.id];
  const valid = Array.isArray(hist) && hist.length === 4 && hist.every(mid => next.moves.includes(mid));
  state.modal = {
    type: "move",
    playerKey,
    tempChar: next,
    tempMoves: valid ? [...hist] : next.moves.slice(0, 4),
    setup: true,
  };
  render();
}

function renderSelectBoard() {
  const board = document.createElement("div");
  board.className = "board select-board";
  const row = document.createElement("div");
  row.className = "player-row select-row";
  row.appendChild(renderSelectCard("A"));
  row.appendChild(renderSelectCard("B"));
  board.appendChild(row);
  const credit = document.createElement("div");
  credit.className = "select-credit";
  credit.innerHTML = "画像出典：公式サイト「ポケモンずかん」(<a href=\"https://zukan.pokemon.co.jp\" target=\"_blank\" rel=\"noopener noreferrer\">https://zukan.pokemon.co.jp</a>)";
  board.appendChild(credit);
  return board;
}

function renderSelectCard(key) {
  const p = state.players[key];
  const isA = key === "A";
  const card = document.createElement("div");
  card.className = "select-card";
  const title = document.createElement("div");
  title.className = "select-card-title";
  title.textContent = p.name;
  card.appendChild(title);
  const box = document.createElement("div");
  box.className = "select-box";
  if (!p.locked) {
    box.classList.add("pick-btn");
    box.innerHTML = `\n      <div class="null-ball-wrap">\n        <img src="image/ICON/モンスターボールNull.webp" class="ball-icon null-ball" alt="">\n        <div class="null-ball-label">ポケモンを<br>選ぶ</div>\n      </div>`;
    box.onclick = () => openCharSelect(key);
  } else {
    box.classList.add("ball-wrap");
    box.innerHTML = `\n      <div class="null-ball-wrap">\n        <img src="image/ICON/モンスターボール${key}.webp" class="ball-icon wiggle wiggle-${key}" alt="モンスターボール">\n        <div class="null-ball-label">選択済み</div>\n      </div>`;
    box.onclick = () => {
      openMoveSelect(key, p.character);
      state.modal.tempMoves = [ ...p.moveIds ];
    };
  }
  card.appendChild(box);
  if (p.locked) {
    const resetBtn = document.createElement("button");
    resetBtn.className = "btn wide";
    resetBtn.style.cssText = "margin-top:6px; font-size:12px; padding:6px 10px; background:#fff; color:var(--sub); box-shadow:none; border:2px dashed var(--line);";
    resetBtn.textContent = "選び直す（解除）";
    resetBtn.onclick = () => {
      p.character = null;
      p.moveIds = [];
      p.locked = false;
      p.hp = 0;
      p.maxHp = 0;
      render();
    };
    card.appendChild(resetBtn);
  }
  if (bothLocked()) {
    const btn = document.createElement("button");
    btn.className = "btn wide start-first-btn";
    btn.style.background = isA ? "var(--trainerA-btn)" : "var(--trainerB-btn)";
    btn.textContent = "先攻で開始";
    btn.onclick = () => {
      if (state.mode === "auto") startAutoBattle();
      state.firstPlayer = key;
      state.turnPlayer = key;
      state.turnCount = 0;
      state.revealed = true;
      state.phase = "moveSelect";
      render();
      showTurnCutIn(key);
    };
    card.appendChild(btn);
  }
  return card;
}




function buildMoveCardInnerHTML(mv, dmgInfo, owner, opponent) {
  const dmgClass = dmgInfo.mode === "weak" ? "weak" : dmgInfo.mode === "up" ? "up" : dmgInfo.mode === "down" ? "down" : "";
  const dmgDiff = dmgInfo.display - dmgInfo.orig;
  const dmgDiffSign = dmgDiff >= 0 ? "+" : "-";
  const dmgDiffLabel = `${dmgInfo.orig}${dmgDiffSign}${Math.abs(dmgDiff)}`;
  return `\n    <div class="mc-top" style="background-color:${typeBgColor(mv.type)}; ${backImage(mv.type)} background-size:cover; background-position:center;">\n      <div class="mc-top-row">\n        <div class="mc-typename">\n          <div class="mc-type-icon">${typeIcon(mv.type)}</div>\n          <div class="mc-name-big">${mv.name}</div>\n        </div>\n        <div class="mc-right-stack">\n          <div class="mc-cost">${mv.cost.map(t => `<div class="cost-dot">${typeIcon(t)}</div>`).join("")}</div>\n          <div class="mc-dmg ${dmgClass}">${dmgInfo.display}${dmgInfo.mode !== "normal" ? `<span class="orig">(${dmgDiffLabel})</span>` : ""}</div>\n        </div>\n      </div>\n      ${mv.effect ? `<div class="mc-effect">${mv.effect}</div>` : ""}\n    </div>\n    <div class="mc-bottom">\n      ${mv.chara.map(ce => {
    const blockedFlag = owner ? (owner.charaDiceBlockedDisplay !== undefined ? owner.charaDiceBlockedDisplay : owner.charaDiceBlocked) : false;
    const fixDice = owner ? (owner.fixCharaDiceDisplay !== undefined ? owner.fixCharaDiceDisplay : owner.fixCharaDice) : null;
    const blocked = !!blockedFlag || !!(fixDice && !charaDiceOrientationAllowed(ce.orientations, fixDice));
    const highlight = !blocked && isCharaColorConditionMet(ce.type, owner, opponent);
    const txtStyle = blocked ? ' style="color:rgba(255,255,255,.35);"' : highlight ? ' style="color:#F5F842;"' : '';
    return `\n        <div class="mc-chara-row">\n          <div style="display:flex; gap:2px; flex-shrink:0;">\n            ${ce.orientations.map(ori => `<div class="oi"><img src="image/ICON/${ori}.webp" class="img-icon" alt="${ori}"></div>`).join("")}\n          </div>\n          <div class="txt"${txtStyle}>${ce.text}</div>\n        </div>`;
  }).join("")}\n    </div>\n  `;
}

function buildMovesGrid(p, opp, interactive) {
  const grid = document.createElement("div");
  grid.className = "ms-grid";
  p.moveIds.forEach(mid => {
    const mv = MOVES[mid];
    // 同じ「ワザ名」は連続で使えない（進化すると別カードでも同名になるため名前で見る）
    const lastMv = p.committedLastMoveId ? MOVES[p.committedLastMoveId] : null;
    const isLastUsed = mid === p.committedLastMoveId || (!!lastMv && mv.name === lastMv.name);
    const isBanned = !!(p.committedBannedMoveIds && p.committedBannedMoveIds.includes(mid));
    const disabled = isLastUsed || isBanned;
    const dmgInfo = computeDisplayDamage(mv, p, opp);
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:relative; display:flex; min-height:0; min-width:0;";
    const card = document.createElement("div");
    card.className = "move-card" + (disabled ? " disabled" : "");
    card.style.cssText = "flex:1 1 auto; min-height:0; width:100%;";
    card.innerHTML = buildMoveCardInnerHTML(mv, dmgInfo, p, opp);
    if (interactive && !disabled) {
      card.onclick = () => {
        state.selectedMove = mid;
        state.phase = "diceRoll";
        render();
      };
    }
    wrap.appendChild(card);
    if (disabled) {
      const badge = document.createElement("div");
      if (isBanned) {
        badge.className = "move-disable-badge bind";
        badge.textContent = p.committedBannedMoveSourceName || "使用不可";
      } else {
        badge.className = "move-disable-badge lastused";
        badge.textContent = "前ターン使用";
      }
      wrap.appendChild(badge);
    }
    grid.appendChild(wrap);
  });
  return grid;
}

function moveTurnPanelBase() {
  const panel = document.createElement("div");
  const p = state.players[state.turnPlayer];
  panel.style.background = typeBgColor(p.character.type);
  panel.style.boxShadow = "none";
  panel.style.height = "80%";
  panel.style.borderRadius = state.turnPlayer === "A" ? "0 18px 0 0" : "18px 0 0 0";
  return panel;
}

function renderMoveSelectPanel() {
  const panel = moveTurnPanelBase();
  panel.className = "move-select-panel";
  const p = state.players[state.turnPlayer];
  const opp = state.players[opponentKey(state.turnPlayer)];
  panel.appendChild(buildMovesGrid(p, opp, true));
  return panel;
}

function renderResolveMovesPanel() {
  const panel = moveTurnPanelBase();
  panel.className = "move-select-panel resolve-panel";
  const p = state.players[state.turnPlayer];
  const opp = state.players[opponentKey(state.turnPlayer)];
  panel.appendChild(buildMovesGrid(p, opp, false));
  return panel;
}

// コロ画面の左上に出すワザカード（コストとワザ名）。リアルモードとバトルモードで共通
function drMoveCard(mv) {
  const moveCard = document.createElement("div");
  moveCard.className = "dr-move-card";
  moveCard.style.backgroundColor = typeBgColor(mv.type);
  moveCard.style.backgroundImage = backUrl(mv.type);
  const costRow = document.createElement("div");
  costRow.className = "dr-cost-row";
  mv.cost.forEach(t => {
    const dot = document.createElement("div");
    dot.className = "cost-dot";
    dot.innerHTML = typeIcon(t);
    costRow.appendChild(dot);
  });
  moveCard.appendChild(costRow);
  const nameEl = document.createElement("div");
  nameEl.className = "dr-move-name mc-name-big";
  nameEl.textContent = mv.name;
  moveCard.appendChild(nameEl);
  return moveCard;
}

function renderDiceOverlay() {
  const ov = document.createElement("div");
  ov.className = "dice-overlay";
  const mv = MOVES[state.selectedMove];
  const p = state.players[state.turnPlayer];
  const opp = state.players[opponentKey(state.turnPlayer)];
  const dmgInfo = computeDisplayDamage(mv, p, opp);
  const isFirstTurn = state.turnCount === 0;
  const isEvolution = mv.effectType === "SPECIAL_EVOLUTION";
  const energyCount = energyRollCount(mv, p, isFirstTurn);
  const hasChara = mv.chara && mv.chara.length > 0 && !p.charaDiceBlocked;
  const topRow = document.createElement("div");
  topRow.className = "dr-top-row";
  topRow.appendChild(drMoveCard(mv));
  const rollLine = document.createElement("div");
  rollLine.className = "dr-roll-line";
  let rollHtml = "";
  const diceModBadges = [];
  if (isFirstTurn) diceModBadges.push({
    label: "先攻初回",
    firstTurn: true
  });
  (p.diceModBadges || []).forEach(b => {
    diceModBadges.push({
      label: b.name,
      color: typeBgColor(b.type)
    });
  });
  if (diceModBadges.length > 0) {
    rollHtml += `<div class="dice-mod-badges">${diceModBadges.map(b => `<div class="dice-mod-badge${b.firstTurn ? " first-turn" : ""}"${b.firstTurn ? "" : ` style="background:${b.color};"`}>${b.label}</div>`).join("")}</div>`;
  }
  if (isEvolution) {
    // 進化チャンス！はエネコロではなく進化サイコロを振る
    rollHtml += `<div class="dr-inline-icon big"><img src="image/ICON/キャラコロ.webp" class="img-icon" alt="キャラコロ"></div>`;
    rollHtml += `<span class="dr-flow-word">と</span><div class="dr-inline-icon big"><img src="image/ICON/進化サイコロ.webp" class="img-icon" alt="進化サイコロ"></div>`;
  } else if (hasChara) {
    rollHtml += `<div class="dr-inline-icon big"><img src="image/ICON/キャラコロ.webp" class="img-icon" alt="キャラコロ"></div>`;
    if (energyCount > 0) rollHtml += `<span class="dr-flow-word">と</span>`;
  }
  if (energyCount > 0) {
    rollHtml += `<div class="dr-energy-icons one-row">`;
    for (let i = 0; i < energyCount; i++) {
      const num = i % 6 + 1;
      rollHtml += `<div class="dr-inline-icon big"><img src="image/ICON/エネコロ${num}.webp" class="img-icon" alt="エネコロ"></div>`;
    }
    rollHtml += `</div>`;
  }
  rollHtml += `<span class="dr-flow-word">を振ろう！</span>`;
  rollLine.innerHTML = rollHtml;
  topRow.appendChild(rollLine);
  ov.appendChild(topRow);
  const resultCols = document.createElement("div");
  resultCols.className = "dr-result-cols";
  const successCol = document.createElement("div");
  successCol.className = "dr-success-col";
  successCol.style.background = typeBgColor(mv.type);
  const successHeader = document.createElement("div");
  successHeader.className = "dr-col-header dr-header-success";
  successHeader.innerHTML = `ワザ成功 <span class="arrow">▶</span> <span class="hl">キャラコロチェック</span>`;
  successCol.appendChild(successHeader);
  const btnList = document.createElement("div");
  btnList.className = "dr-btn-list";
  const successOnlyBtn = document.createElement("button");
  successOnlyBtn.className = "dr-success-only-btn";
  const successDmgClass = dmgInfo.mode === "weak" ? "weak" : dmgInfo.mode === "up" ? "up" : dmgInfo.mode === "down" ? "down" : "";
  successOnlyBtn.innerHTML = `\n    <div class="dr-success-only-left">\n      <div class="dr-type-icon">${typeIcon(mv.type)}</div>\n      <div class="dr-chara-btn-text">ワザのみ（キャラコロ効果なし）</div>\n    </div>\n    <div class="mc-dmg dr-success-only-dmg ${successDmgClass}">${dmgInfo.display}</div>`;
  if (isEvolution) {
    // 進化サイコロ（6 面中 4 面成功）とキャラコロ効果は同時に判定するので、4 通りを出す
    const ce = mv.chara[0];
    const canChara = !!ce && hasChara && (!p.fixCharaDice || charaDiceOrientationAllowed(ce.orientations, p.fixCharaDice));
    const combos = [
      ...(canChara ? [{ kind: "evolution", ce: ce, label: "進化成功 ＋ もう1回自分の番" }] : []),
      { kind: "evolution", ce: null, label: "進化成功 ＋ 効果なし" },
      ...(canChara ? [{ kind: "success", ce: ce, label: "進化せず ＋ もう1回自分の番" }] : []),
      { kind: "success", ce: null, label: "進化せず ＋ 効果なし" },
    ];
    combos.forEach(c => {
      const b = document.createElement("button");
      b.className = "dr-success-only-btn";
      b.innerHTML = `\n    <div class="dr-success-only-left">\n      <div class="dr-type-icon">${typeIcon(mv.type)}</div>\n      <div class="dr-chara-btn-text">${c.label}</div>\n    </div>`;
      b.onclick = () => resolveTurn({ kind: c.kind, ce: c.ce, dmgInfo: dmgInfo });
      btnList.appendChild(b);
    });
  } else {
    successOnlyBtn.onclick = () => resolveTurn({
      kind: "success",
      dmgInfo: dmgInfo
    });
    btnList.appendChild(successOnlyBtn);
  }
  if (!isEvolution) mv.chara.forEach(ce => {
    const btn = document.createElement("button");
    const allowedByFix = !p.fixCharaDice || charaDiceOrientationAllowed(ce.orientations, p.fixCharaDice);
    const btnDisabled = !hasChara || !allowedByFix;
    btn.className = "dr-chara-btn" + (btnDisabled ? " chara-unavailable" : "");
    const ceHighlight = !btnDisabled && isCharaColorConditionMet(ce.type, p, opp);
    btn.innerHTML = `\n      <div class="dr-chara-btn-icons">\n        ${ce.orientations.map(ori => `<div class="oi"><img src="image/ICON/${ori}.webp" class="img-icon" alt="${ori}"></div>`).join("")}\n      </div>\n      <div class="dr-chara-btn-text"${ceHighlight ? ' style="color:#F5F842;"' : ''}>${ce.text}</div>`;
    if (!btnDisabled) {
      btn.onclick = () => resolveTurn({
        kind: "chara",
        ce: ce,
        dmgInfo: dmgInfo
      });
    } else {
      btn.disabled = true;
    }
    btnList.appendChild(btn);
  });
  successCol.appendChild(btnList);
  resultCols.appendChild(successCol);
  const rightCol = document.createElement("div");
  rightCol.className = "dr-right-col";
  const failBox = document.createElement("div");
  failBox.className = "dr-fail-box";
  const failHeader = document.createElement("div");
  failHeader.className = "dr-col-header dr-header-fail";
  failHeader.textContent = (p.nextMoveFailFaces || []).length ? "相手の効果" : isEvolution ? "ワザ失敗" : "エネ不足";
  if ((p.nextMoveFailFaces || []).length) {
    const faceBtn = document.createElement("button");
    faceBtn.className = "dr-fail-btn";
    faceBtn.style.marginBottom = "8px";
    faceBtn.innerHTML = `キャラコロが ${p.nextMoveFailFaces.join("/")} → ワザ失敗`;
    faceBtn.onclick = () => resolveTurn({ kind: "fail" });
    failBox.appendChild(faceBtn);
  }
  failBox.appendChild(failHeader);
  if ((opp.nextDamageNullifyFaces || []).length) {
    const nullBtn = document.createElement("button");
    nullBtn.className = "dr-fail-btn";
    nullBtn.style.marginBottom = "8px";
    nullBtn.innerHTML = `相手の効果: ${opp.nextDamageNullifyFaces.join("/")} → ダメージ無効`;
    nullBtn.onclick = () => resolveTurn({ kind: "success", dmgInfo: dmgInfo, noDamage: true });
    failBox.appendChild(nullBtn);
  }
  if ((p.rerollChara || 0) > 0) {
    const rr = document.createElement("button");
    rr.className = "dr-back-btn";
    rr.style.marginBottom = "8px";
    rr.textContent = `キャラコロを振り直す（残り${p.rerollChara}）`;
    rr.onclick = () => { p.rerollChara -= 1; render(); };
    failBox.appendChild(rr);
  }
  const failBtn = document.createElement("button");
  failBtn.className = "dr-fail-btn";
  failBtn.textContent = "ワザ失敗";
  failBtn.onclick = () => resolveTurn({
    kind: "fail"
  });
  failBox.appendChild(failBtn);
  rightCol.appendChild(failBox);
  const backBox = document.createElement("div");
  backBox.className = "dr-back-box";
  const backBtn = document.createElement("button");
  backBtn.className = "dr-back-btn";
  backBtn.textContent = "戻る";
  if (state.repeatActive) {
    backBtn.disabled = true;
    backBtn.style.opacity = ".35";
    backBtn.style.pointerEvents = "none";
  } else {
    backBtn.onclick = () => {
      state.selectedMove = null;
      state.phase = "moveSelect";
      render();
    };
  }
  backBox.appendChild(backBtn);
  rightCol.appendChild(backBox);
  resultCols.appendChild(rightCol);
  ov.appendChild(resultCols);
  return ov;
}

// 読み上げ用の常設ライブリージョン（index.html に最初から置いてある）。render() が app を消しても残る
let lastAnnounce = "";
let lastAnnouncePadded = false;
function announce(text) {
  let live = document.getElementById("sr-live");
  if (!live) {
    live = document.createElement("div");
    live.id = "sr-live";
    live.className = "visually-hidden";
    live.setAttribute("role", "status");
    document.body.appendChild(live);
  }
  // 同じ文言が続くと読み上げられない環境があるので、不可視の文字を付ける・付けないを交互にする
  // （3 回以上続いても、直前とは必ず違う文字列になる）
  lastAnnouncePadded = text === lastAnnounce && !lastAnnouncePadded;
  live.textContent = lastAnnouncePadded ? text + "\u200B" : text;
  lastAnnounce = text;
}

// フォーカス移動から読み上げまでの間（ボタン名の読み上げと重ならないように）
const ANNOUNCE_DELAY_MS = 150;

// 再描画後にフォーカスを戻す先（振り直しの直後だけ振り直しボタンへ）
let autoFocusSel = ".ar-next";

// バトルモードのコロ画面。振る前と振った後を同じ場所に描く
function renderAutoRollOverlay() {
  const mv = MOVES[state.selectedMove];
  const p = state.players[state.turnPlayer];
  const ov = document.createElement("div");
  ov.className = "dice-overlay ar";

  const topRow = document.createElement("div");
  topRow.className = "dr-top-row";
  topRow.appendChild(drMoveCard(mv));

  const head = document.createElement("div");
  head.className = "ar-head";
  topRow.appendChild(head);
  ov.appendChild(topRow);

  const actions = document.createElement("div");
  actions.className = "ar-actions";

  if (!state.roll) {
    head.textContent = autoRollHeadText(mv, p);
    ov.appendChild(renderAutoLines(autoRollBeforeLines(mv, p)));
    const rollBtn = document.createElement("button");
    rollBtn.className = "btn ar-roll";
    rollBtn.textContent = "コロを振る";
    rollBtn.onclick = () => doAutoRoll();
    actions.appendChild(rollBtn);
    const back = document.createElement("button");
    back.className = "dr-back-btn";
    back.textContent = "戻る";
    if (state.repeatActive) {
      back.disabled = true;
    } else {
      back.onclick = () => {
        state.selectedMove = null;
        state.phase = "moveSelect";
        render();
      };
    }
    actions.appendChild(back);
    ov.appendChild(actions);
    requestAnimationFrame(() => ov.querySelector(".ar-roll")?.focus());
    return ov;
  }

  const rr = state.roll.roll;
  const judge = state.roll.judge;
  const verdict = document.createElement("div");
  verdict.className = "ar-verdict " + (judge.kind === "fail" ? "ng" : "ok");
  verdict.textContent = judge.kind === "fail" ? "ワザ失敗…" : "ワザ成功！";
  head.appendChild(verdict);

  const tray = document.createElement("div");
  tray.className = "ar-tray";
  tray.setAttribute("role", "group");
  tray.setAttribute("aria-label", "出目");
  rr.chara.forEach((face, i) => tray.appendChild(autoCharaDieEl(face, i)));
  rr.energy.forEach((types, i) => tray.appendChild(autoEnergyDieEl(types, i)));
  if (rr.evolution !== null) tray.appendChild(autoEvolutionDieEl(rr.evolution, rr.chara.length + rr.energy.length));
  ov.appendChild(tray);

  const lines = autoRollAfterLines(rr, judge);
  ov.appendChild(renderAutoLines(lines));

  const next = document.createElement("button");
  next.className = "btn ar-next";
  next.textContent = "つぎへ";
  next.onclick = () => confirmAutoRoll();
  actions.appendChild(next);
  if ((p.rerollChara || 0) > 0 && rr.chara.length > 0 && !rr.charaFixed) {
    const rerollBtn = document.createElement("button");
    rerollBtn.className = "dr-back-btn ar-reroll";
    rerollBtn.textContent = "キャラコロを振り直す（残り" + p.rerollChara + "）";
    rerollBtn.onclick = () => rerollAuto();
    actions.appendChild(rerollBtn);
  }
  ov.appendChild(actions);

  // 振り直した直後は、同じボタンにフォーカスを戻す（連続で押せるように）。
  // 読み上げは、フォーカス先のボタン名の読み上げと重ならないよう少し遅らせる。
  // フォーカスは「つぎへ」に移るので、出目そのものも文にして読む
  const spoken = [verdict.textContent.replace(/[！…]+$/, ""), describeRoll(rr), ...lines].join("。");
  const focusSel = autoFocusSel;
  autoFocusSel = ".ar-next";
  requestAnimationFrame(() => {
    // 連打で描き直された古い画面なら何もしない（古い結果を読み上げない）
    if (!ov.isConnected) return;
    // 振り直しを使い切るとボタンが消えるので、そのときは「つぎへ」へ
    (ov.querySelector(focusSel) ?? ov.querySelector(".ar-next"))?.focus();
    setTimeout(() => {
      if (ov.isConnected) announce(spoken);
    }, ANNOUNCE_DELAY_MS);
  });
  return ov;
}

function autoRollHeadText(mv, p) {
  const parts = [];
  const nChara = charaRollCount(mv, p);
  const nEne = energyRollCount(mv, p, state.turnCount === 0);
  if (nChara > 0) parts.push("キャラコロ " + nChara + " 個");
  if (nEne > 0) parts.push("エネコロ " + nEne + " 個");
  if (mv.effectType === "SPECIAL_EVOLUTION") parts.push("進化サイコロ");
  if (parts.length === 0) return "振るコロがない";
  return parts.join(" と ") + " を振る";
}

function autoRollBeforeLines(mv, p) {
  const lines = [];
  const isEvolution = mv.effectType === "SPECIAL_EVOLUTION";
  const nEne = energyRollCount(mv, p, state.turnCount === 0);
  if (!isEvolution && state.turnCount === 0 && nEne > 0) lines.push("先攻の最初の番はエネコロ 2 個");
  if (!isEvolution && (p.diceModBadges || []).length) lines.push("エネコロの数が変わっている（" + p.diceModBadges.map(b => b.name).join("・") + "）");
  if (p.charaDiceBlocked) lines.push("相手の効果でキャラコロを振れない");
  if (p.fixCharaDice) lines.push("相手の効果でキャラコロの向きが決まっている");
  if (!isEvolution && nEne > 0) lines.push("エネコロの面: " + dieSummary(p.energyDie));
  return lines;
}

function autoRollAfterLines(rr, judge) {
  const lines = [];
  if (rr.charaFixed) lines.push("相手の効果でキャラコロは " + rr.chara[0] + " に決まっている");
  if (judge.failReason === "energy") lines.push("エネルギーが足りない");
  if (judge.failReason === "face") lines.push("相手の効果: キャラコロが " + judge.failFace + " → ワザ失敗");
  if (judge.kind !== "fail") {
    if (rr.evolution === true) lines.push("進化サイコロ成功 → 進化！");
    else if (rr.evolution === false) lines.push("進化サイコロはずれ");
    if (judge.ce) {
      const hits = rr.chara.length > 1 ? "（" + judge.charaHits + " 回成功）" : "";
      lines.push("キャラコロ効果: " + hits + judge.ce.text);
    } else {
      lines.push("キャラコロ効果なし");
    }
  }
  if (judge.noDamage) lines.push("相手の効果: キャラコロが " + judge.nullFace + " → ダメージ無効");
  return lines;
}

function renderAutoLines(lines) {
  const box = document.createElement("div");
  box.className = "ar-lines";
  lines.forEach(t => {
    const d = document.createElement("div");
    d.className = "ar-line";
    d.textContent = t;
    box.appendChild(d);
  });
  return box;
}

// 出目はアイコンだけだと色と形に頼るので、短い文字を添える（読み上げは describeRoll の文が担う）
function autoDieLabel(d, text) {
  const label = document.createElement("span");
  label.className = "ar-die-label";
  label.textContent = text;
  d.appendChild(label);
}

function autoCharaDieEl(face, i) {
  const d = document.createElement("div");
  d.className = "ar-die ar-chara";
  d.style.setProperty("--i", String(i));
  const img = document.createElement("img");
  img.src = "image/ICON/" + face + ".webp";
  img.alt = "";
  d.appendChild(img);
  autoDieLabel(d, face);
  return d;
}

function autoEnergyDieEl(types, i) {
  const d = document.createElement("div");
  d.className = "ar-die ar-ene";
  d.style.setProperty("--i", String(i));
  types.forEach(t => {
    const img = document.createElement("img");
    img.src = "image/ICON/" + t + ".webp";
    img.alt = "";
    d.appendChild(img);
  });
  // 面に複数タイプが載る場合もあるので、重複を除いて全部ラベルに出す
  if (types.length) autoDieLabel(d, [...new Set(types.map(t => TYPE_KANJI[t] ?? t))].join(""));
  return d;
}

function autoEvolutionDieEl(success, i) {
  const d = document.createElement("div");
  d.className = "ar-die ar-evo" + (success ? "" : " miss");
  d.style.setProperty("--i", String(i));
  const img = document.createElement("img");
  img.src = "image/ICON/進化サイコロ.webp";
  img.alt = "進化サイコロ";
  d.appendChild(img);
  const label = document.createElement("span");
  label.textContent = success ? "進化！" : "はずれ";
  d.appendChild(label);
  return d;
}

function doAutoRoll() {
  const mv = MOVES[state.selectedMove];
  const p = state.players[state.turnPlayer];
  const opp = state.players[opponentKey(state.turnPlayer)];
  const rr = rollTurn({ mv, mover: p, isFirstTurn: state.turnCount === 0, die: p.energyDie, rng: state.rng });
  state.roll = { roll: rr, judge: judgeTurn({ mv, mover: p, opp, roll: rr }) };
  render();
}

function rerollAuto() {
  const mv = MOVES[state.selectedMove];
  const p = state.players[state.turnPlayer];
  const opp = state.players[opponentKey(state.turnPlayer)];
  p.rerollChara -= 1;
  autoFocusSel = ".ar-reroll";
  const rr = rerollCharaDice(state.roll.roll, mv, p, state.rng);
  state.roll = { roll: rr, judge: judgeTurn({ mv, mover: p, opp, roll: rr }) };
  render();
}

function confirmAutoRoll() {
  const mv = MOVES[state.selectedMove];
  const p = state.players[state.turnPlayer];
  const opp = state.players[opponentKey(state.turnPlayer)];
  const rr = state.roll.roll;
  const judge = state.roll.judge;
  // 繰り返しワザの続きでも相手の妨害を効かせるため、判定に使った向きを控える（resolveTurn が消す前）
  state.resolvedRoll = { roll: rr, judge, failFaces: [...(p.nextMoveFailFaces || [])], nullFaces: [...(opp.nextDamageNullifyFaces || [])] };
  state.roll = null;
  if (judge.kind === "fail") return resolveTurn({ kind: "fail" });
  resolveTurn({ kind: judge.kind, ce: judge.ce, dmgInfo: computeDisplayDamage(mv, p, opp), noDamage: judge.noDamage });
}

function charaById() {
  return new Map(CHARACTERS.map(c => [c.id, c]));
}

function resolveTurn(result) {
  const moverKey = state.turnPlayer;
  const mover = state.players[moverKey];
  const oppKey = opponentKey(moverKey);
  const opp = state.players[oppKey];
  const mv = MOVES[state.selectedMove];
  // 前の番に仕込まれた「次の自分の番」効果を使い切る。この番のワザ効果は、このあとの効果キューが入れる
  consumeOwnEffectsForTurn(mover);
  let evo = null;
  if (mv.effectType === "SPECIAL_EVOLUTION" && result.kind === "evolution") {
    const target = evolutionTarget(mover.character, charaById(), mv.effectValue || 30);
    if (target) {
      const before = { hp: mover.hp, energyDice: mover.energyDice ?? 3 };
      applyEvolution(mover, target);
      evo = {
        from: target.from,
        to: mover.character,
        diff: evolutionStatDiff(before, { hp: mover.hp, energyDice: mover.energyDice ?? 3 })
      };
      mover.locked = true;
    }
  }
  mover.lastMoveId = state.selectedMove;
  mover.lastMoveFailed = result.kind === "fail";
  mover.bannedMoveIds = [];
  mover.bannedMoveSourceName = "";
  state.phase = "resolve";
  render();

  const startEffects = () => {
    if (result.kind === "fail") {
      clearOpponentReservations(opp);
      proceedToAnimateWithCtx({
        moverKey: moverKey,
        mover: mover,
        oppKey: oppKey,
        opp: opp,
        mv: mv,
        dmgToOpp: 0,
        dmgToSelf: 0,
        isMiss: true
      });
      return;
    }
    const queue = [];
    if (mv.effectType) queue.push({
      type: mv.effectType,
      value: mv.effectValue
    });
    if (result.ce && result.ce.type) {
      queue.push({
        type: result.ce.type,
        value: result.ce.value
      });
    }
    const ctx = {
      moverKey: moverKey,
      mover: mover,
      oppKey: oppKey,
      opp: opp,
      mv: mv,
      dmgToOpp: result.noDamage ? 0 : result.dmgInfo.raw,
      dmgToSelf: 0
    };
    runEffectQueue(queue, 0, ctx, () => {
      // 「この向きが出たらダメージを受けない」: 効果でダメージが足されても 0 のまま
      if (result.noDamage || ctx.noDamage) ctx.dmgToOpp = 0;
      if (evo) {
        // 進化先のワザが 4 枚以下なら選びようがないので、そのまま決める
        if (mover.character.moves.length <= 4) {
          mover.moveIds = [...mover.character.moves];
          saveMoveHistoryForChar(mover.character.id, mover.moveIds);
          render();
          proceedToAnimateWithCtx(ctx);
          return;
        }
        const hist = loadMoveHistory()[mover.character.id];
        const valid = Array.isArray(hist) && hist.length === 4 && hist.every(mid => mover.character.moves.includes(mid));
        if (valid) {
          mover.moveIds = [...hist];
          render();
          proceedToAnimateWithCtx(ctx);
          return;
        }
        state.evoResume = () => proceedToAnimateWithCtx(ctx);
        state.modal = {
          type: "move",
          playerKey: moverKey,
          tempChar: mover.character,
          tempMoves: valid ? [...hist] : mover.character.moves.slice(0, 4),
          evolve: true
        };
        render();
        return;
      }
      proceedToAnimateWithCtx(ctx);
    });
  };

  if (evo) {
    // カットインが終わってから効果解決・攻撃演出へ（裏で進めない）
    showEvolutionCutIn(evo, startEffects);
  } else {
    startEffects();
  }
}



function showDicePrompt(maxNum, multiplier, onPick) {
  state.effectPrompt = {
    kind: "diceNumber",
    max: maxNum,
    multiplier: multiplier,
    onPick: onPick
  };
  state.phase = "effectPrompt";
  render();
}

function showCharaDiceCountPrompt(n, effectValue, ctx, onPick) {
  const dmgInfo = computeDisplayDamage(ctx.mv, ctx.mover, ctx.opp);
  state.effectPrompt = {
    kind: "charaDiceCount",
    n: n,
    effectValue: effectValue,
    mv: ctx.mv,
    dmgInfo: dmgInfo,
    mover: ctx.mover,
    opp: ctx.opp,
    onPick: onPick
  };
  state.phase = "effectPrompt";
  render();
}

function showCharaDiceRepeatPrompt(effectValue, ctx, onPick) {
  const dmgInfo = computeDisplayDamage(ctx.mv, ctx.mover, ctx.opp);
  state.effectPrompt = {
    kind: "charaDiceRepeat",
    effectValue: effectValue,
    mv: ctx.mv,
    dmgInfo: dmgInfo,
    mover: ctx.mover,
    opp: ctx.opp,
    onPick: onPick
  };
  state.phase = "effectPrompt";
  render();
}

function showBindWazaPrompt(targetKey, count, onDone) {
  state.effectPrompt = {
    kind: "bindWaza",
    targetKey: targetKey,
    count: count,
    picked: [],
    onDone: onDone
  };
  state.phase = "effectPrompt";
  render();
}

function showEneCountPrompt(effectValue, ctx, onPick) {
  const dmgInfo = computeDisplayDamage(ctx.mv, ctx.mover, ctx.opp);
  state.effectPrompt = {
    kind: "eneCount",
    effectValue: effectValue,
    mv: ctx.mv,
    dmgInfo: dmgInfo,
    mover: ctx.mover,
    opp: ctx.opp,
    onPick: onPick
  };
  state.phase = "effectPrompt";
  render();
}

function showCharaDiceEnemyManualPrompt(orientations, effectValue, ctx, onPick) {
  const dmgInfo = computeDisplayDamage(ctx.mv, ctx.mover, ctx.opp);
  state.effectPrompt = {
    kind: "charaDiceEnemyManual",
    orientations: orientations,
    effectValue: effectValue,
    mv: ctx.mv,
    dmgInfo: dmgInfo,
    mover: ctx.mover,
    opp: ctx.opp,
    onPick: onPick
  };
  state.phase = "effectPrompt";
  render();
}

function showCharaDiceSelectPrompt(orientations, effectValue, ctx, target, onPick) {
  const dmgInfo = computeDisplayDamage(ctx.mv, ctx.mover, ctx.opp);
  state.effectPrompt = {
    kind: "charaDiceSelect",
    orientations: orientations,
    effectValue: effectValue,
    target: target,
    mv: ctx.mv,
    dmgInfo: dmgInfo,
    mover: ctx.mover,
    opp: ctx.opp,
    onPick: onPick
  };
  state.phase = "effectPrompt";
  render();
}

function showCharaDiceComboEnemyPrompt(n, orientations, effectValue, ctx, onPick) {
  const dmgInfo = computeDisplayDamage(ctx.mv, ctx.mover, ctx.opp);
  state.effectPrompt = {
    kind: "charaDiceComboEnemy",
    n: n,
    orientations: orientations,
    effectValue: effectValue,
    mv: ctx.mv,
    dmgInfo: dmgInfo,
    mover: ctx.mover,
    opp: ctx.opp,
    onPick: onPick
  };
  state.phase = "effectPrompt";
  render();
}

function showAutoRollPrompt(info, onNext) {
  state.effectPrompt = { kind: "autoRoll", title: info.title, faces: info.faces || [], energy: info.energy || [], summary: info.summary, onNext };
  state.phase = "effectPrompt";
  render();
}

function proceedToAnimateWithCtx(ctx) {
  const {moverKey: moverKey, mover: mover, oppKey: oppKey, opp: opp, mv: mv} = ctx;
  // 弱点・軽減・無効の順番はルール層（resolveDamage）に置く
  const dmgToOpp = resolveDamage(ctx.dmgToOpp, mv, opp, !!ctx.isMiss);
  const dmgToSelf = ctx.dmgToSelf;
  playEffectOn(oppKey, mv.type, dmgToOpp, () => {
    if (dmgToOpp > 0) opp.tookDamageLastOpponentTurn = true;
    opp.hp = Math.max(opp.hp - dmgToOpp, 0);
    updateHpBar(oppKey);
    const finishSelf = () => {
      if (opp.hp <= 0 || mover.hp <= 0) {
        let winnerKey;
        if (opp.hp <= 0 && mover.hp <= 0) winnerKey = oppKey; else if (opp.hp <= 0) winnerKey = moverKey; else winnerKey = oppKey;
        const deadKeys = [];
        if (opp.hp <= 0) deadKeys.push(oppKey);
        if (mover.hp <= 0) deadKeys.push(moverKey);
        Promise.all(deadKeys.map(k => new Promise(res => frameOutDeadMon(k, res)))).then(() => {
          state.winner = winnerKey;
          state.phase = "win";
          render();
        });
        return;
      }
      if (ctx.repeatValue) {
        state.repeatActive = true;
        state.phase = "diceRoll";
        render();
        return;
      }
      state.repeatActive = false;
      // 相手の番が終わったので、こちらに予約されていた「ダメージ軽減・無効」を消す
      clearOpponentReservations(opp);
      mover.committedLastMoveId = mover.lastMoveId;
      mover.committedLastMoveFailed = mover.lastMoveFailed;
      mover.committedBannedMoveIds = mover.bannedMoveIds;
      mover.committedBannedMoveSourceName = mover.bannedMoveSourceName;
      opp.committedBannedMoveIds = opp.bannedMoveIds;
      opp.committedBannedMoveSourceName = opp.bannedMoveSourceName;
      mover.charaDiceBlockedDisplay = undefined;
      mover.fixCharaDiceDisplay = undefined;
      mover.tookDamageLastOpponentTurn = false;
      // 進化チャンス！のキャラコロ効果（extraTurn）なら、自分の番をもう一度行う
      const nt = nextTurn(state.turnCount, moverKey, oppKey, !!ctx.extraTurn);
      state.turnPlayer = nt.turnPlayer;
      state.turnCount = nt.turnCount;
      state.selectedMove = null;
      state.phase = "moveSelect";
      render();
      showTurnCutIn(nt.turnPlayer);
    };
    if (dmgToSelf !== 0) {
      setTimeout(() => {
        playEffectOn(moverKey, mv.type, dmgToSelf, () => {
          if (dmgToSelf > 0) {
            mover.hp = Math.max(mover.hp - dmgToSelf, 0);
          } else {
            mover.hp = Math.min(mover.hp - dmgToSelf, mover.maxHp);
          }
          updateHpBar(moverKey);
          setTimeout(finishSelf, 1e3);
        });
      }, 250);
    } else {
      setTimeout(finishSelf, 1e3);
    }
  }, moverKey, !!ctx.isMiss);
}

function renderEffectPromptOverlay() {
  const ov = document.createElement("div");
  ov.className = "overlay full";
  const ep = state.effectPrompt;
  if (ep.kind === "autoRoll") {
    const title = document.createElement("div");
    title.className = "overlay-title";
    title.textContent = ep.title;
    ov.appendChild(title);
    const tray = document.createElement("div");
    tray.className = "ar-tray";
    ep.faces.forEach((face, i) => tray.appendChild(autoCharaDieEl(face, i)));
    ep.energy.forEach((types, i) => tray.appendChild(autoEnergyDieEl(types, i)));
    ov.appendChild(tray);
    const sub = document.createElement("div");
    sub.className = "overlay-sub";
    sub.textContent = ep.summary;
    ov.appendChild(sub);
    const next = document.createElement("button");
    next.className = "btn ar-next";
    next.textContent = "つぎへ";
    next.onclick = () => {
      const cb = ep.onNext;
      state.effectPrompt = null;
      state.phase = "resolve";
      render();
      cb();
    };
    ov.appendChild(next);
    requestAnimationFrame(() => {
      next.focus();
      announce(ep.title + "。" + ep.summary);
    });
    return ov;
  }
  if (ep.kind === "diceNumber") {
    const diceCountLabel = ep.max === 6 ? "３個" : ep.max === 4 ? "２個" : "１個";
    const title = document.createElement("div");
    title.className = "overlay-title";
    title.textContent = `相手はエネコロを${diceCountLabel}振る`;
    ov.appendChild(title);
    const sub = document.createElement("div");
    sub.className = "overlay-sub";
    sub.textContent = ep.max === 2 ? "出たエネルギーの数を選んで下さい。" : "一番多く出たタイプのエネルギーの数を選んで下さい。";
    ov.appendChild(sub);
    const grid = document.createElement("div");
    grid.style.cssText = "display:flex; gap:10px; flex-wrap:wrap; justify-content:center; margin-top:10px;";
    for (let n = 1; n <= ep.max; n++) {
      const b = document.createElement("button");
      b.className = "btn";
      b.textContent = String(n);
      b.onclick = () => {
        const cb = ep.onPick;
        state.effectPrompt = null;
        state.phase = "resolve";
        render();
        cb(n);
      };
      grid.appendChild(b);
    }
    ov.appendChild(grid);
  }
  if (ep.kind === "charaDiceCount") {
    const title = document.createElement("div");
    title.className = "overlay-title";
    title.textContent = `合計${ep.n}回キャラコロを振り、成功した数を選択。`;
    ov.appendChild(title);
    const cardWrap = document.createElement("div");
    cardWrap.style.cssText = "width:100%; max-width:300px; margin:10px auto 0;";
    const card = document.createElement("div");
    card.className = "move-card";
    card.style.cssText = "cursor:default; pointer-events:none; min-height:172px;";
    card.innerHTML = buildMoveCardInnerHTML(ep.mv, ep.dmgInfo, ep.mover, ep.opp);
    cardWrap.appendChild(card);
    ov.appendChild(cardWrap);
    const grid = document.createElement("div");
    grid.style.cssText = "display:flex; gap:10px; flex-wrap:wrap; justify-content:center; margin-top:14px;";
    for (let n = 0; n <= ep.n; n++) {
      const b = document.createElement("button");
      b.className = "btn";
      b.textContent = String(n);
      b.onclick = () => {
        const cb = ep.onPick;
        state.effectPrompt = null;
        state.phase = "resolve";
        render();
        cb(n);
      };
      grid.appendChild(b);
    }
    ov.appendChild(grid);
  }
  if (ep.kind === "charaDiceRepeat") {
    const title = document.createElement("div");
    title.className = "overlay-title";
    title.textContent = "キャラコロが連続で成功した数を選択。";
    ov.appendChild(title);
    const cardWrap = document.createElement("div");
    cardWrap.style.cssText = "width:100%; max-width:300px; margin:10px auto 0;";
    const card = document.createElement("div");
    card.className = "move-card";
    card.style.cssText = "cursor:default; pointer-events:none; min-height:172px;";
    card.innerHTML = buildMoveCardInnerHTML(ep.mv, ep.dmgInfo, ep.mover, ep.opp);
    cardWrap.appendChild(card);
    ov.appendChild(cardWrap);
    const pickRow = document.createElement("div");
    pickRow.style.cssText = "display:flex; align-items:center; justify-content:center; gap:12px; margin-top:14px;";
    const select = document.createElement("select");
    select.style.cssText = "font-size:18px; font-weight:800; padding:8px 12px; border-radius:10px; border:2px solid #EDEBE3; background:#fff; color:var(--ink);";
    for (let n = 1; n <= 20; n++) {
      const opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = String(n);
      select.appendChild(opt);
    }
    select.value = "1";
    pickRow.appendChild(select);
    const confirmBtn = document.createElement("button");
    confirmBtn.className = "btn";
    confirmBtn.textContent = "確定";
    confirmBtn.onclick = () => {
      const n = parseInt(select.value, 10) || 1;
      const cb = ep.onPick;
      state.effectPrompt = null;
      state.phase = "resolve";
      render();
      cb(n);
    };
    pickRow.appendChild(confirmBtn);
    ov.appendChild(pickRow);
  }
  if (ep.kind === "bindWaza") {
    const target = state.players[ep.targetKey];
    const targetOpp = state.players[opponentKey(ep.targetKey)];
    const remaining = ep.count - ep.picked.length;
    const title = document.createElement("div");
    title.className = "overlay-title";
    title.textContent = "次のターン使用できなくするワザを選択して下さい";
    ov.appendChild(title);
    const sub = document.createElement("div");
    sub.className = "overlay-sub";
    sub.textContent = `あと${remaining}個選んで下さい`;
    ov.appendChild(sub);
    const grid = document.createElement("div");
    grid.className = "ms-grid";
    grid.style.cssText = "margin-top:10px; width:100%; max-width:640px; flex:1 1 auto; min-height:0;";
    target.moveIds.forEach(mid => {
      const mv = MOVES[mid];
      const isPrevUsed = mid === target.lastMoveId;
      const isPicked = ep.picked.includes(mid);
      const dmgInfo = computeDisplayDamage(mv, target, targetOpp);
      const card = document.createElement("div");
      card.className = "move-card" + (isPrevUsed || isPicked ? " disabled" : "");
      card.innerHTML = buildMoveCardInnerHTML(mv, dmgInfo, target, targetOpp);
      if (!isPrevUsed && !isPicked) {
        card.onclick = () => {
          ep.picked.push(mid);
          if (ep.picked.length >= ep.count) {
            const cb = ep.onDone;
            const picked = ep.picked.slice();
            state.effectPrompt = null;
            state.phase = "resolve";
            render();
            cb(picked);
          } else {
            render();
          }
        };
      }
      grid.appendChild(card);
    });
    ov.appendChild(grid);
  }
  if (ep.kind === "eneCount") {
    const title = document.createElement("div");
    title.className = "overlay-title";
    title.textContent = "対象エネルギー数を選択";
    ov.appendChild(title);
    const cardWrap = document.createElement("div");
    cardWrap.style.cssText = "width:100%; max-width:300px; margin:10px auto 0;";
    const card = document.createElement("div");
    card.className = "move-card";
    card.style.cssText = "cursor:default; pointer-events:none; min-height:172px;";
    card.innerHTML = buildMoveCardInnerHTML(ep.mv, ep.dmgInfo, ep.mover, ep.opp);
    cardWrap.appendChild(card);
    ov.appendChild(cardWrap);
    const pickRow = document.createElement("div");
    pickRow.style.cssText = "display:flex; align-items:center; justify-content:center; gap:12px; margin-top:14px;";
    const select = document.createElement("select");
    select.style.cssText = "font-size:18px; font-weight:800; padding:8px 12px; border-radius:10px; border:2px solid #EDEBE3; background:#fff; color:var(--ink);";
    for (let n = 0; n <= 12; n++) {
      const opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = String(n);
      select.appendChild(opt);
    }
    select.value = "0";
    pickRow.appendChild(select);
    const confirmBtn = document.createElement("button");
    confirmBtn.className = "btn";
    confirmBtn.textContent = "確定";
    confirmBtn.onclick = () => {
      const n = parseInt(select.value, 10) || 0;
      const cb = ep.onPick;
      state.effectPrompt = null;
      state.phase = "resolve";
      render();
      cb(n);
    };
    pickRow.appendChild(confirmBtn);
    ov.appendChild(pickRow);
  }
  if (ep.kind === "charaDiceEnemyManual") {
    const title = document.createElement("div");
    title.className = "overlay-title";
    const oriHtml = ep.orientations.map(ori => `<img src="image/ICON/${ori}.webp" alt="${ori}" style="height:1em; width:1em; object-fit:contain; vertical-align:-0.15em; margin:0 1px;">`).join("");
    title.innerHTML = `相手のキャラコロを振り、${oriHtml}が出たなら成功`;
    ov.appendChild(title);
    const cardWrap = document.createElement("div");
    cardWrap.style.cssText = "width:100%; max-width:300px; margin:10px auto 0;";
    const card = document.createElement("div");
    card.className = "move-card";
    card.style.cssText = "cursor:default; pointer-events:none; min-height:172px;";
    card.innerHTML = buildMoveCardInnerHTML(ep.mv, ep.dmgInfo, ep.mover, ep.opp);
    cardWrap.appendChild(card);
    ov.appendChild(cardWrap);
    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex; gap:12px; justify-content:center; margin-top:14px;";
    const successBtn = document.createElement("button");
    successBtn.className = "btn";
    successBtn.textContent = "成功";
    successBtn.onclick = () => {
      const cb = ep.onPick;
      state.effectPrompt = null;
      state.phase = "resolve";
      render();
      cb(true);
    };
    btnRow.appendChild(successBtn);
    const failBtn = document.createElement("button");
    failBtn.className = "btn fail";
    failBtn.textContent = "失敗";
    failBtn.onclick = () => {
      const cb = ep.onPick;
      state.effectPrompt = null;
      state.phase = "resolve";
      render();
      cb(false);
    };
    btnRow.appendChild(failBtn);
    ov.appendChild(btnRow);
  }
  if (ep.kind === "charaDiceComboEnemy") {
    const title = document.createElement("div");
    title.className = "overlay-title";
    const oriHtml = ep.orientations.map(ori => `<img src="image/ICON/${ori}.webp" alt="${ori}" style="height:1em; width:1em; object-fit:contain; vertical-align:-0.15em; margin:0 1px;">`).join("");
    title.innerHTML = `相手のキャラコロを${ep.n}回振って、${oriHtml}が出た回数を選択`;
    ov.appendChild(title);
    const cardWrap = document.createElement("div");
    cardWrap.style.cssText = "width:100%; max-width:300px; margin:10px auto 0;";
    const card = document.createElement("div");
    card.className = "move-card";
    card.style.cssText = "cursor:default; pointer-events:none; min-height:172px;";
    card.innerHTML = buildMoveCardInnerHTML(ep.mv, ep.dmgInfo, ep.mover, ep.opp);
    cardWrap.appendChild(card);
    ov.appendChild(cardWrap);
    const grid = document.createElement("div");
    grid.style.cssText = "display:flex; gap:10px; flex-wrap:wrap; justify-content:center; margin-top:14px;";
    for (let n = 0; n <= ep.n; n++) {
      const b = document.createElement("button");
      b.className = "btn";
      b.textContent = String(n);
      b.onclick = () => {
        const cb = ep.onPick;
        state.effectPrompt = null;
        state.phase = "resolve";
        render();
        cb(n);
      };
      grid.appendChild(b);
    }
    ov.appendChild(grid);
  }
  if (ep.kind === "charaDiceSelect") {
    const title = document.createElement("div");
    title.className = "overlay-title";
    title.textContent = "このワザで出たキャラコロの向きを選択。";
    ov.appendChild(title);
    const cardWrap = document.createElement("div");
    cardWrap.style.cssText = "width:100%; max-width:300px; margin:10px auto 0;";
    const card = document.createElement("div");
    card.className = "move-card";
    card.style.cssText = "cursor:default; pointer-events:none; min-height:172px;";
    card.innerHTML = buildMoveCardInnerHTML(ep.mv, ep.dmgInfo, ep.mover, ep.opp);
    cardWrap.appendChild(card);
    ov.appendChild(cardWrap);
    const grid = document.createElement("div");
    grid.style.cssText = "display:flex; gap:12px; flex-wrap:wrap; justify-content:center; margin-top:14px;";
    ep.orientations.forEach(ori => {
      const b = document.createElement("button");
      b.className = "btn";
      b.style.cssText = "width:56px; height:56px; padding:0; display:flex; align-items:center; justify-content:center;";
      b.innerHTML = `<img src="image/ICON/${ori}.webp" class="img-icon" alt="${ori}">`;
      b.onclick = () => {
        const cb = ep.onPick;
        state.effectPrompt = null;
        state.phase = "resolve";
        render();
        cb(ori);
      };
      grid.appendChild(b);
    });
    ov.appendChild(grid);
  }
  return ov;
}

function updateHpBar(key) {
  const p = state.players[key];
  const fill = document.getElementById("hpfill-" + key);
  if (fill) {
    fill.style.width = Math.max(0, p.hp / p.maxHp * 100) + "%";
    fill.className = "hp-bar-fill " + hpBarClass(p);
  }
  const num = document.getElementById("hpnum-" + key);
  if (num) num.textContent = `${Math.max(0, p.hp)}`;
  if (num) num.className = "pc-hp-num " + hpBarClass(p);
}

function frameOutDeadMon(key, cb) {
  const slot = document.querySelector("#card-" + key + " .mon-slot");
  const img = slot ? slot.querySelector(".img-icon") : null;
  if (!img) {
    cb();
    return;
  }
  img.classList.add("frame-out");
  setTimeout(cb, 1e3);
}

function playEffectOn(targetKey, type, dmg, cb, attackerKey, isMiss) {
  const isHeal = dmg < 0;
  const doHit = () => {
    const slot = document.querySelector("#card-" + targetKey + " .mon-slot");
    if (!slot) {
      cb();
      return;
    }
    const img = slot.querySelector(".img-icon");
    const didBlink = !isMiss && !isHeal && dmg > 0;
    if (img && didBlink) img.classList.add("hit-blink");
    const overlay = document.createElement("div");
    overlay.className = "dmg-overlay-num" + (isHeal ? " heal" : "");
    overlay.textContent = isHeal ? `+${-dmg}` : isMiss ? "MISS" : dmg > 0 ? `-${dmg}` : "0";
    slot.appendChild(overlay);
    setTimeout(() => {
      if (img && didBlink) img.classList.remove("hit-blink");
      overlay.remove();
      cb();
    }, 550);
  };
  if (attackerKey) {
    const moverSlot = document.querySelector("#card-" + attackerKey + " .mon-slot");
    if (moverSlot) {
      const dirClass = attackerKey === "A" ? "atk-right" : "atk-left";
      moverSlot.classList.add(dirClass);
      setTimeout(() => {
        moverSlot.classList.remove(dirClass);
        doHit();
      }, 550);
    } else {
      doHit();
    }
  } else {
    doHit();
  }
}

function showTurnCutIn(key) {
  const app = document.getElementById("app");
  if (!app) return;
  const p = state.players[key];
  const isFirstTurn = state.turnCount === 0;
  const energyCount = Math.max(0, (isFirstTurn ? 2 : (p.energyDice ?? 3)) + (p.diceMod || 0));
  const hasChara = !p.charaDiceBlocked;
  let diceHtml = "";
  if (hasChara) {
    diceHtml += `<div class="tc-icon"><img src="image/ICON/キャラコロ.webp" class="img-icon" alt="キャラコロ"></div>`;
    if (energyCount > 0) diceHtml += `<span class="tc-flow"></span>`;
  }
  if (energyCount > 0) {
    for (let i = 0; i < energyCount; i++) {
      const num = i % 6 + 1;
      diceHtml += `<div class="tc-icon"><img src="image/ICON/エネコロ${num}.webp" class="img-icon" alt="エネコロ"></div>`;
    }
  }
  const wrap = document.createElement("div");
  wrap.className = "turn-cutin " + (key === "A" ? "cutin-a" : "cutin-b");
  wrap.innerHTML = `\n    <div class="turn-cutin-backdrop"></div>\n    <div class="turn-cutin-line1">${p.name}</div>\n    <div class="turn-cutin-line2">${diceHtml}</div>`;
  app.appendChild(wrap);
  setTimeout(() => {
    wrap.remove();
  }, 1970);
}

// 進化カットインの長さ。CSS 側は --evo-dur でこの値を受け取る（秒数を 2 か所に書かない）
const EVO_CUTIN_MS = 4000;

function showEvolutionCutIn(evo, onDone) {
  // render() は #app の中身を消すので、その外に出す。#stage の中なら縦持ちの回転にも付いていく
  const stage = document.getElementById("stage");
  if (!stage) {
    onDone();
    return;
  }
  const { from, to, diff } = evo;
  const el = (cls, text) => {
    const d = document.createElement("div");
    d.className = cls;
    if (text) d.textContent = text;
    return d;
  };
  const monImg = (c, cls) => {
    const img = charImgEl(c);
    img.className = cls;
    img.alt = "";
    return img;
  };
  const ov = el("evo-cutin");
  ov.style.setProperty("--evo-dur", EVO_CUTIN_MS + "ms");
  ov.style.setProperty("--evo-color", typeBgColor(to.type));
  ov.appendChild(el("evo-cutin-backdrop"));
  ov.appendChild(el("evo-cutin-rays"));

  const mon = el("evo-cutin-mon");
  mon.appendChild(el("evo-cutin-ring"));
  mon.appendChild(monImg(from, "evo-img-old"));
  mon.appendChild(monImg(from, "evo-img-old-white"));
  mon.appendChild(monImg(to, "evo-img-new-white"));
  mon.appendChild(monImg(to, "evo-img-new"));
  // 光の粒: 集まる粒（変化中）と、はじける星（進化した瞬間）
  for (let i = 0; i < 8; i++) {
    const dot = el("evo-gather");
    dot.style.setProperty("--a", i * 45 + "deg");
    mon.appendChild(dot);
  }
  for (let i = 0; i < 12; i++) {
    const star = el("evo-spark");
    star.style.setProperty("--a", i * 30 + "deg");
    star.style.setProperty("--d", (i % 2 ? 44 : 34) + "cqh");
    mon.appendChild(star);
  }
  ov.appendChild(mon);

  const stats = el("evo-cutin-stats");
  if (diff.hpGain > 0) stats.appendChild(el("evo-stat", `HP +${diff.hpGain}`));
  if (diff.energyFrom !== diff.energyTo) stats.appendChild(el("evo-stat", `エネコロ ${diff.energyFrom} → ${diff.energyTo}`));
  if (stats.children.length) ov.appendChild(stats);

  // 見た目用の 2 行は重ねて出すので読み上げから外し、読み上げは下の 1 文だけにする
  const msg = el("evo-cutin-msg");
  msg.setAttribute("aria-hidden", "true");
  msg.appendChild(el("evo-msg-1", `おや……？ ${from.name}の ようすが……！`));
  msg.appendChild(el("evo-msg-2", `おめでとう！ ${from.name}は ${to.name}に しんかした！`));
  ov.appendChild(msg);
  ov.appendChild(el("evo-cutin-flash"));
  const announce = el("visually-hidden");
  announce.setAttribute("role", "status");
  ov.appendChild(announce);

  stage.appendChild(ov);
  // 空の状態で置いてから文を入れる（入れた瞬間の変化として読み上げられる）
  requestAnimationFrame(() => {
    announce.textContent = `${from.name}は ${to.name}に 進化した`;
  });
  setTimeout(() => {
    ov.remove();
    onDone();
  }, EVO_CUTIN_MS);
}

function renderWinOverlay() {
  const winner = state.players[state.winner];
  const type = winner.character.type;
  const ov = document.createElement("div");
  ov.className = "win-screen";
  ov.style.backgroundImage = backUrl(type);
  const mon = document.createElement("div");
  mon.className = "win-mon-big";
  mon.innerHTML = `<img ${charImgAttr(winner.character)} alt="${winner.character.name}">`;
  ov.appendChild(mon);
  const textCol = document.createElement("div");
  textCol.className = "win-text-col";
  const title = document.createElement("div");
  title.className = "win-title";
  title.innerHTML = `${winner.name}<span class="hl">勝利！</span>`;
  textCol.appendChild(title);
  const btn = document.createElement("button");
  btn.className = "win-again-btn";
  btn.textContent = "もう一度遊ぶ";
  btn.onclick = () => {
    state = initialState();
    render();
  };
  textCol.appendChild(btn);
  ov.appendChild(textCol);
  return ov;
}

loadData();
