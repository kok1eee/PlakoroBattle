import raw from "../data/plakoro-data.json";
import type { CharaEffect, Character, Move, RawChara, RawData, RawWaza } from "./types";

const splitList = (s: unknown): string[] =>
  String(s ?? "").replace(/"/g, "").split(",").map((x) => x.trim()).filter((x) => x !== "");

function charaEffect(w: RawWaza, i: 1 | 2 | 3): CharaEffect | null {
  const die = w[`chara_die${i}`];
  if (!die || String(die) === "0") return null;
  return {
    orientations: String(die).replace(/"/g, "").split(",").map((s) => s.trim()),
    text: String(w[`chara_effect${i}`] ?? ""),
    type: String(w[`chara_effect_type${i}`] ?? ""),
    value: parseInt(String(w[`chara_effect_value${i}`]), 10) || 0,
  };
}

export function buildMoves(waza: RawWaza[]): Record<string, Move> {
  const moves: Record<string, Move> = {};
  for (const w of waza) {
    moves[w.id] = {
      id: w.id,
      chara_name: w.chara_name,
      name: w.waza_name,
      type: w.waza_type,
      cost: w.waza_energy && String(w.waza_energy) !== "0" ? splitList(w.waza_energy) : [],
      baseDamage: parseInt(String(w.waza_damage), 10) || 0,
      effect: w.waza_effect || "",
      effectType: w.waza_effect_type || "",
      effectValue: parseInt(String(w.waza_effect_value), 10) || 0,
      chara: ([1, 2, 3] as const).map((i) => charaEffect(w, i)).filter((e): e is CharaEffect => e !== null),
    };
  }
  return moves;
}

const byId = (a: string, b: string) => {
  const na = Number(a), nb = Number(b);
  return !isNaN(na) && !isNaN(nb) ? na - nb : a.localeCompare(b);
};

/** 収録パック。id と進化段階から決まる（データに列を増やさない） */
export function packOf(c: { id: string; stage?: number }): string {
  if (c.stage && c.stage > 1) return "進化セット";
  if (c.id.startsWith("STC")) return "スタートセット";
  if (c.id.startsWith("EBC01")) return "たんけんボックス01";
  if (c.id.startsWith("TBC02")) return "たんけんボックス02";
  if (c.id.startsWith("PRW")) return "プロモ";
  return "その他";
}

export function buildCharacters(chara: RawChara[], moves: Record<string, Move>): Character[] {
  return chara.map((c) => ({
    id: c.id,
    name: c.name,
    type: c.type,
    weakness: c.weakness_type1 || "",
    weaknessDamage: c.weakness_damage1 || 20,
    hp: c.HP || 100,
    imageUrl: c.image_URL || "",
    stage: c.stage,
    evolvesTo: c.evolves_to ?? null,
    energyDice: c.energy_dice,
    moves: Object.values(moves).filter((m) => m.chara_name === c.name).map((m) => m.id).sort(byId),
    pack: packOf(c),
  }));
}

export function load(data: RawData) {
  const MOVES = buildMoves(data.waza);
  return { MOVES, CHARACTERS: buildCharacters(data.chara, MOVES) };
}

export const rawData = raw as unknown as RawData;
