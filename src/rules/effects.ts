import type { Effect, EffectCtx, Player } from "../types";
import { lastSucceeded } from "./dice";

export interface EffectHost {
  diceNumber(max: number, multiplier: number, ctx: EffectCtx, cb: (n: number) => void): void;
  charaDiceCount(n: number, value: number, ctx: EffectCtx, cb: (n: number) => void): void;
  charaDiceRepeat(value: number, ctx: EffectCtx, cb: (n: number) => void): void;
  bindWaza(targetKey: string, count: number, ctx: EffectCtx, cb: (ids: string[]) => void): void;
  eneCount(value: number, ctx: EffectCtx, cb: (n: number) => void): void;
  charaDiceEnemyManual(orientations: string[], value: number, ctx: EffectCtx, cb: (success: boolean) => void): void;
  charaDiceComboEnemy(n: number, orientations: string[], value: number, ctx: EffectCtx, cb: (n: number) => void): void;
  charaDiceSelect(orientations: string[], value: number, ctx: EffectCtx, who: "self" | "enemy", cb: (o: string) => void): void;
  /** そのタイプのエネルギーがいくつ出たか（エネコロの結果を聞く） */
  eneTypeCount(type: string, value: number, ctx: EffectCtx, cb: (count: number) => void): void;
}

const list = (s: string) => s.split(",").map((x) => x.trim()).filter((x) => x !== "");

export function pushDiceModBadge(player: Player, name: string, type: string): void {
  if (player.diceModBadges.some((b) => b.name === name)) return;
  player.diceModBadges.push({ name, type });
}

export function runEffectQueue(host: EffectHost, queue: Effect[], idx: number, ctx: EffectCtx, done: () => void): void {
  if (idx >= queue.length) return done();
  const eff = queue[idx];
  const next = () => runEffectQueue(host, queue, idx + 1, ctx, done);
  const { mover, opp, mv } = ctx;
  const badge = (p: Player) => pushDiceModBadge(p, mv.name, mv.type);
  const t = eff.type;
  const v = eff.value;
  let m: RegExpExecArray | null;

  if ((m = /^DAMAGE_BY_ENEMY_(\d+)DICE$/.exec(t))) {
    return host.diceNumber(parseInt(m[1], 10) * 2, v, ctx, (n) => { ctx.dmgToOpp += n * v; next(); });
  }
  if ((m = /^DAMAGE_EXTRA_(\d+)CHARADICE$/.exec(t))) {
    return host.charaDiceCount(parseInt(m[1], 10), v, ctx, (n) => { ctx.dmgToOpp += n * v; next(); });
  }
  if ((m = /^DAMAGE_EXTRA_(\d+)HP_LOW$/.exec(t))) {
    if (mover.hp <= parseInt(m[1], 10)) ctx.dmgToOpp += v;
    return next();
  }
  if ((m = /^MOD_REDUCE_TAKEN_(\d+)HP_LOW$/.exec(t))) {
    if (mover.hp <= parseInt(m[1], 10)) mover.incomingDamageMod += v;
    return next();
  }
  if ((m = /^DAMAGE_EXTRA_CHARADICE_ENEMY_(.+)$/.exec(t))) {
    return host.charaDiceEnemyManual(list(m[1]), v, ctx, (ok) => { if (ok) ctx.dmgToOpp += v; next(); });
  }
  if ((m = /^DAMAGE_EXTRA_CHARADICE_(\d+)COMBO_ENEMY_(.+)$/.exec(t))) {
    return host.charaDiceComboEnemy(parseInt(m[1], 10), list(m[2]), v, ctx, (n) => { ctx.dmgToOpp += n * v; next(); });
  }
  if ((m = /^FIX_CHARADICE_SELECT_SELF_(.+)$/.exec(t))) {
    return host.charaDiceSelect(list(m[1]), v, ctx, "self", (o) => {
      mover.fixCharaDice = { value: v, orientations: [o] };
      badge(mover);
      next();
    });
  }
  if ((m = /^FIX_CHARADICE_SELECT_ENEMY_(.+)$/.exec(t))) {
    return host.charaDiceSelect(list(m[1]), v, ctx, "enemy", (o) => {
      opp.fixCharaDice = { value: v, orientations: [o] };
      badge(opp);
      next();
    });
  }
  if ((m = /^DAMAGE_EXTRA_IF_TYPE_(.+)$/.exec(t))) {
    // 相手のタイプが条件（例: 相手が竜タイプなら追加）
    if (opp.character?.type === m[1]) ctx.dmgToOpp += v;
    return next();
  }
  if ((m = /^MOD_NULLIFY_TAKEN_MAX_(\d+)$/.exec(t))) {
    mover.incomingDamageNullifyMax = parseInt(m[1], 10);
    return next();
  }
  if ((m = /^MOD_NULLIFY_DAMAGE_ON_FACE_(.+)$/.exec(t))) {
    mover.nextDamageNullifyFaces = list(m[1]);
    return next();
  }
  if ((m = /^SPECIAL_REROLL_CHARA$/.exec(t))) {
    // 「1 回ではなく 2 回」は合計の指定なので、加算ではなく上書き
    mover.rerollChara = v;
    return next();
  }
  if ((m = /^(DAMAGE_SELF_BY_ENE|MOD_REDUCE_TAKEN_BY_ENE)_(.+)$/.exec(t))) {
    const kind = m[1];
    return host.eneTypeCount(m[2], v, ctx, (count) => {
      if (kind === "DAMAGE_SELF_BY_ENE") ctx.dmgToSelf += count * v;
      else mover.incomingDamageMod += count * v;
      next();
    });
  }
  if ((m = /^SPECIAL_FAIL_ON_OPPONENT_CHARA_(.+)$/.exec(t))) {
    // 次の相手の番、相手のキャラコロでこの向きが出たら相手のワザは失敗する
    opp.nextMoveFailFaces = list(m[1]);
    return next();
  }
  if ((m = /^FIX_CHARADICE_ENEMY_(.+)$/.exec(t))) {
    opp.fixCharaDice = { value: v, orientations: list(m[1]) };
    badge(opp);
    return next();
  }
  if ((m = /^FIX_CHARADICE_SELF_(.+)$/.exec(t))) {
    mover.fixCharaDice = { value: v, orientations: list(m[1]) };
    badge(mover);
    return next();
  }
  if ((m = /^DAMAGE_EXTRA_DICE_SUCCESS_SELF_(.+)$/.exec(t))) {
    if (lastSucceeded(mover, m[1])) ctx.dmgToOpp += v;
    return next();
  }
  if ((m = /^DAMAGE_SELF_DICE_SUCCESS_SELF_(.+)$/.exec(t))) {
    if (lastSucceeded(mover, m[1])) ctx.dmgToSelf += v;
    return next();
  }

  switch (t) {
    case "DAMAGE_EXTRA": ctx.dmgToOpp += v; return next();
    case "MOD_REDUCE_TAKEN": mover.incomingDamageMod += v; return next();
    case "MOD_NULLIFY_TAKEN": mover.incomingDamageNullify = v; return next();
    case "DAMAGE_SELF": ctx.dmgToSelf += v; return next();
    case "MOD_DICE_ENEMY": opp.diceMod += v; badge(opp); return next();
    case "MOD_CHARADICE_ENEMY": opp.charaDiceBlocked = true; badge(opp); return next();
    case "MOD_DICE-CHARADICE_ENEMY": opp.charaDiceBlocked = true; opp.diceMod += v; badge(opp); return next();
    case "SPECIAL_REPEAT": ctx.repeatValue = v; return next();
    case "SPECIAL_EXTRA_TURN": ctx.extraTurn = true; return next();
    // 進化はワザ解決の前段（進化サイコロ）で処理済み。ここでは何もしない
    case "SPECIAL_EVOLUTION": return next();
    case "MOD_DICE_SELF": mover.diceMod += v; badge(mover); return next();
    case "DAMAGE_MULTIPLY": ctx.dmgToOpp *= v; return next();
    case "MOD_DICE_STEAL":
      opp.diceMod -= v; badge(opp);
      mover.diceMod += v; badge(mover);
      return next();
    case "DAMAGE_EXTRA_DICE_MISS_ENEMY": if (opp.committedLastMoveFailed) ctx.dmgToOpp += v; return next();
    case "DAMAGE_EXTRA_DICE_MISS_SELF": if (mover.committedLastMoveFailed) ctx.dmgToOpp += v; return next();
    case "DAMAGE_EXTRA_IF_NO_DAMAGE_LAST": if (!mover.tookDamageLastOpponentTurn) ctx.dmgToOpp += v; return next();
    case "DAMAGE_SELF_ALL": ctx.dmgToSelf = -(mover.maxHp - mover.hp); return next();
    case "SPECIAL_MOVE_FAIL": ctx.dmgToOpp = 0; ctx.dmgToSelf = 0; return next();
    case "SPECIAL_SWAP_CHIP":
    case "SPECIAL_REROLL_ENEMY_ENE":
    case "SPECIAL_CHOOSE_ENEMY_MOVE":
      // アプリでは表現しない効果（docs/roadmap.md Phase 2 参照）。黙って落とさずここで明示する。
      return next();
    case "DAMAGE_EXTRA_CHARADICE_REPEAT":
      return host.charaDiceRepeat(v, ctx, (n) => { ctx.dmgToOpp += n * v; next(); });
    case "SPECIAL_BIND_WAZA":
      return host.bindWaza(ctx.oppKey, v, ctx, (ids) => {
        opp.bannedMoveIds = ids;
        opp.bannedMoveSourceName = mv.name;
        next();
      });
    case "DAMAGE_EXTRA_ENE":
      return host.eneCount(v, ctx, (n) => { ctx.dmgToOpp += n * v; next(); });
    default:
      return next();
  }
}

const KNOWN_EXACT = new Set([
  "DAMAGE_EXTRA", "DAMAGE_SELF", "DAMAGE_SELF_ALL", "DAMAGE_MULTIPLY", "DAMAGE_COPY_LAST",
  "SPECIAL_IGNORE_WEAKNESS", "SPECIAL_REPEAT", "SPECIAL_BIND_WAZA", "SPECIAL_EVOLUTION",
  "SPECIAL_EXTRA_TURN", "SPECIAL_SWAP_CHIP", "SPECIAL_REROLL_ENEMY_ENE", "SPECIAL_CHOOSE_ENEMY_MOVE",
  "SPECIAL_MOVE_FAIL", "SPECIAL_REROLL_CHARA",
  "MOD_REDUCE_TAKEN", "MOD_NULLIFY_TAKEN", "MOD_DICE_ENEMY", "MOD_DICE_SELF", "MOD_DICE_STEAL",
  "MOD_CHARADICE_ENEMY", "MOD_DICE-CHARADICE_ENEMY",
  "DAMAGE_EXTRA_ENE", "DAMAGE_BY_ENEMY_3DICE", "DAMAGE_EXTRA_CHARADICE_REPEAT",
  "DAMAGE_EXTRA_DICE_MISS_ENEMY", "DAMAGE_EXTRA_DICE_MISS_SELF",
  "DAMAGE_EXTRA_IF_NO_DAMAGE_LAST", "DAMAGE_EXTRA_IF_TYPE_ドラゴン",
  "DAMAGE_SELF_BY_ENE_くさ", "MOD_REDUCE_TAKEN_BY_ENE_みず",
]);

const KNOWN_PATTERNS = [
  /^DAMAGE_EXTRA_\d+HP_LOW$/, /^MOD_REDUCE_TAKEN_\d+HP_LOW$/, /^MOD_NULLIFY_TAKEN_MAX_\d+$/,
  /^DAMAGE_EXTRA_\d+CHARADICE$/, /^DAMAGE_BY_ENEMY_\d+DICE$/,
  /^DAMAGE_EXTRA_CHARADICE_ENEMY_.+$/, /^DAMAGE_EXTRA_CHARADICE_\d+COMBO_ENEMY_.+$/,
  /^FIX_CHARADICE_/, /^DAMAGE_EXTRA_DICE_SUCCESS_SELF_.+$/, /^DAMAGE_SELF_DICE_SUCCESS_SELF_.+$/,
  /^SPECIAL_FAIL_ON_OPPONENT_CHARA_.+$/, /^MOD_NULLIFY_DAMAGE_ON_FACE_.+$/,
  /^DAMAGE_EXTRA_IF_TYPE_.+$/, /^DAMAGE_SELF_BY_ENE_.+$/, /^MOD_REDUCE_TAKEN_BY_ENE_.+$/,
];

/** データに書かれた効果タイプを、実装が解釈できるか。typo をテストで見つけるためのもの。 */
export function isKnownEffect(type: string): boolean {
  if (!type) return true;
  return KNOWN_EXACT.has(type) || KNOWN_PATTERNS.some((r) => r.test(type));
}
