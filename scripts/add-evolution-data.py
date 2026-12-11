import json, collections

P = "data/plakoro-data.json"
d = json.load(open(P, encoding="utf-8"), object_pairs_hook=collections.OrderedDict)

ORI = {"直": "立", "仰": "上", "俯": "下", "右": "右", "左": "左", "逆": "逆"}
def ori(s):  # "直仰右左" -> "立,上,右,左"
    return ",".join(ORI[c] for c in s)

# --- 既存のたねポケモンに進化情報を付ける ---
base = {"STC01-001": ("STC01-002", 1), "STC02-001": ("STC02-002", 1), "STC03-001": ("STC03-002", 1)}
for c in d["chara"]:
    if c["id"] in base:
        to, stage = base[c["id"]]
        c["stage"] = stage
        c["evolves_to"] = to
        c["energy_dice"] = 3

# --- 進化先のキャラを追加 ---
new_chara = [
    ("STC01-002", "フシギソウ", "くさ", "STC01-003", 2),
    ("STC01-003", "フシギバナ", "くさ", None, 3),
    ("STC02-002", "リザード", "ほのお", "STC02-003", 2),
    ("STC02-003", "リザードン", "ほのお", None, 3),
    ("STC03-002", "カメール", "みず", "STC03-003", 2),
    ("STC03-003", "カメックス", "みず", None, 3),
]
weak = {"くさ": "ほのお", "ほのお": "みず", "みず": "かみなり"}
for cid, name, typ, to, stage in new_chara:
    d["chara"].append(collections.OrderedDict([
        ("id", cid), ("name", name), ("type", typ),
        ("HP", 150 if stage == 2 else 180),
        ("weakness_type1", weak[typ]), ("weakness_damage1", 20),
        ("weakness_type2", None), ("weakness_damage2", None),
        ("image_URL", ""),
        ("stage", stage), ("evolves_to", to), ("energy_dice", 5 if stage == 3 else 4),
    ]))

def card(no, chara, name, typ, dmg, cost, ceff, waza_eff=("", None, 0)):
    """ceff = [(向き, 効果文, type, value), ...]"""
    e = collections.OrderedDict()
    e["id"] = f"EVW01-{no:03d}"
    e["chara_name"] = chara
    e["waza_name"] = name
    e["waza_type"] = typ
    e["waza_damage"] = dmg
    e["waza_effect"] = waza_eff[0] or None
    e["waza_effect_type"] = waza_eff[1]
    e["waza_effect_value"] = waza_eff[2]
    for i in range(1, 4):
        if i - 1 < len(ceff):
            o, t, ty, v = ceff[i - 1]
            e[f"chara_die{i}"] = o
            e[f"chara_effect{i}"] = t
            e[f"chara_effect_type{i}"] = ty
            e[f"chara_effect_value{i}"] = v
        else:
            e[f"chara_die{i}"] = None
            e[f"chara_effect{i}"] = None
            e[f"chara_effect_type{i}"] = None
            e[f"chara_effect_value{i}"] = 0
    e["waza_energy"] = cost
    # 既存ファイルの並び（waza_energy の後ろに die3 が来る）に合わせる
    order = ["id","chara_name","waza_name","waza_type","waza_damage","waza_effect","waza_effect_type","waza_effect_value",
             "chara_die1","chara_effect1","chara_effect_type1","chara_effect_value1",
             "chara_die2","chara_effect2","chara_effect_type2","chara_effect_value2","waza_energy",
             "chara_die3","chara_effect3","chara_effect_type3","chara_effect_value3"]
    return collections.OrderedDict((k, e[k]) for k in order)

K = "くさ"; H = "ほのお"; M = "みず"
EVO = "このワザは進化サイコロとキャラコロを同時に振り、進が出たら進化！さらにHPを＋30！"
EXTRA = "もう1回自分の番を行う。（進化サイコロが失敗でも行う。）"
FAILX = "次の相手の番、相手が使うワザのキャラコロで{q}が出たなら、そのワザは失敗する。"

cards = [
    # フシギダネ
    card(1, "フシギダネ", "ひっかける", K, 10, K, [(ori("直仰右左"), "10ダメージ追加。", "DAMAGE_EXTRA", 10)]),
    card(2, "フシギダネ", "プチドレイン", K, 20, f"{K},{K}", [(ori("直仰"), "このポケモンのHPを20回復する。", "DAMAGE_SELF", -20)]),
    card(3, "フシギダネ", "タネばくだん", K, 20, f"{K},{K},{K}", [(ori("直右左"), "30ダメージ追加。", "DAMAGE_EXTRA", 30)]),
    card(4, "フシギダネ", "進化チャンス！", K, 0, "", [(ori("直"), EXTRA, "SPECIAL_EXTRA_TURN", 1)], (EVO, "SPECIAL_EVOLUTION", 30)),
    # フシギソウ
    card(5, "フシギソウ", "リーフタックル", K, 20, f"{K},{K},{K}", [(ori("直仰右左"), "20ダメージ追加。", "DAMAGE_EXTRA", 20)]),
    card(6, "フシギソウ", "ねむりごな", K, 20, f"{K},{K},{K},{K}", [(ori("直右左"), FAILX.format(q="下,右,左"), "SPECIAL_FAIL_ON_OPPONENT_CHARA_下,右,左", 0)]),
    card(7, "フシギソウ", "メガドレイン", K, 40, f"{K},{K},{K},{K},{K}", [(ori("直仰"), "このポケモンのHPを50回復する。", "DAMAGE_SELF", -50)]),
    card(8, "フシギソウ", "進化チャンス！", K, 0, "", [(ori("直"), EXTRA, "SPECIAL_EXTRA_TURN", 1)], (EVO, "SPECIAL_EVOLUTION", 30)),
    # フシギバナ
    card(9, "フシギバナ", "パワードレイン", K, 30, f"{K},{K},{K},{K},{K}", [(ori("直仰右左"), "次の相手の番、相手の振るエネコロを2個少なくする。", "MOD_DICE_ENEMY", -2)]),
    card(10, "フシギバナ", "こうごうせい", K, 0, f"{K},{K},{K},{K},{K}", [(ori("直俯"), "さらに40回復する。", "DAMAGE_SELF", -40)], ("このポケモンのHPを20回復する。", "DAMAGE_SELF", -20)),
    card(11, "フシギバナ", "リーフストーム", K, 50, f"{K},{K},{K},{K},{K},{K}", [(ori("直仰"), "50ダメージ追加。", "DAMAGE_EXTRA", 50)]),
    card(12, "フシギバナ", "ブロッサムトルネード", "無色", 40, ",".join(["無色"] * 7), [(ori("直仰"), "エネコロで出た草エネルギーの数1個につき、このポケモンのHPを10回復する。", "DAMAGE_SELF_BY_ENE", -10)]),
    card(13, "フシギバナ", "ポイズンウィップ", "あく", 40, f"あく,無色,無色,無色,無色,無色", [(ori("直仰右左"), "相手のワザを1つ選ぶ。次の相手の番、そのワザは使えない。", "SPECIAL_BIND_WAZA", 1)]),
    # ヒトカゲ
    card(14, "ヒトカゲ", "もやす", H, 10, H, [(ori("直仰"), "20ダメージ追加。", "DAMAGE_EXTRA", 20)]),
    card(15, "ヒトカゲ", "ほのおのツメ", H, 20, f"{H},{H}", [(ori("直仰俯"), "20ダメージ追加。", "DAMAGE_EXTRA", 20)]),
    card(16, "ヒトカゲ", "ヒートタックル", H, 30, f"{H},{H},{H}", [(ori("直仰"), "40ダメージ追加。", "DAMAGE_EXTRA", 40), (ori("逆俯"), "このポケモンにも20ダメージ。", "DAMAGE_SELF", 20)]),
    card(17, "ヒトカゲ", "進化チャンス！", H, 0, "", [(ori("直"), EXTRA, "SPECIAL_EXTRA_TURN", 1)], (EVO, "SPECIAL_EVOLUTION", 30)),
    # リザード
    card(18, "リザード", "ひをはく", H, 20, f"{H},{H},{H}", [(ori("直仰"), "40ダメージ追加。", "DAMAGE_EXTRA", 40)]),
    card(19, "リザード", "あついえんまく", H, 30, f"{H},{H},{H},{H}", [(ori("直右左"), FAILX.format(q="逆,下"), "SPECIAL_FAIL_ON_OPPONENT_CHARA_逆,下", 0)]),
    card(20, "リザード", "フレアテール", H, 50, f"{H},{H},{H},{H},{H}", [(ori("直仰"), "30ダメージ追加。", "DAMAGE_EXTRA", 30), (ori("逆俯"), "このワザは失敗する。", "DAMAGE_EXTRA", -50)]),
    card(21, "リザード", "進化チャンス！", H, 0, "", [(ori("直"), EXTRA, "SPECIAL_EXTRA_TURN", 1)], (EVO, "SPECIAL_EVOLUTION", 30)),
    # リザードン
    card(22, "リザードン", "フレイムアクセル", H, 20, f"{H},{H},{H},{H}", [(ori("直仰俯"), "次の自分の番、自分のエネコロを2個多くする。", "MOD_DICE_SELF", 2)]),
    card(23, "リザードン", "ほのおのつばさ", H, 40, f"{H},{H},{H},{H},{H}", [(ori("直右左"), "40ダメージ追加。", "DAMAGE_EXTRA", 40), (ori("逆"), "このポケモンにも30ダメージ。", "DAMAGE_SELF", 30)]),
    card(24, "リザードン", "フレアストーム", H, 30, ",".join(["無色"] * 7), [(ori("直右左"), "エネコロで出た炎エネルギーの数×10ダメージ追加。", "DAMAGE_EXTRA_ENE", 10)]),
    card(25, "リザードン", "ブラストバーン", H, 100, ",".join([H] * 8), [(ori("直仰"), "100ダメージ追加。", "DAMAGE_EXTRA", 100)]),
    card(26, "リザードン", "かみなりパンチ", "かみなり", 40, f"かみなり,無色,無色,無色,無色,無色", [(ori("直仰右左"), "30ダメージ追加。", "DAMAGE_EXTRA", 30)]),
    # ゼニガメ
    card(27, "ゼニガメ", "みずかけ", M, 10, M, [(ori("直俯右左"), "10ダメージ追加。", "DAMAGE_EXTRA", 10)]),
    card(28, "ゼニガメ", "こうらタックル", M, 20, f"{M},{M}", [(ori("直逆俯"), "次の相手の番、このポケモンが受けるダメージを-10する。", "MOD_REDUCE_TAKEN", -10)]),
    card(29, "ゼニガメ", "かいてんアタック", M, 20, f"{M},{M},{M}", [(ori("直俯右左"), "20ダメージ追加。", "DAMAGE_EXTRA", 20)]),
    card(30, "ゼニガメ", "進化チャンス！", M, 0, "", [(ori("直"), EXTRA, "SPECIAL_EXTRA_TURN", 1)], (EVO, "SPECIAL_EVOLUTION", 30)),
    # カメール
    card(31, "カメール", "スプラッシュ", M, 20, f"{M},{M},{M}", [(ori("直右左"), "30ダメージ追加。", "DAMAGE_EXTRA", 30)]),
    card(32, "カメール", "こうらプレス", M, 30, f"{M},{M},{M},{M}", [(ori("直仰俯"), "次の相手の番、このポケモンが受けるダメージを-30する。", "MOD_REDUCE_TAKEN", -30)]),
    card(33, "カメール", "アクアテール", M, 40, f"{M},{M},{M},{M},{M}", [(ori("直俯"), "30ダメージ追加。", "DAMAGE_EXTRA", 30)]),
    card(34, "カメール", "進化チャンス！", M, 0, "", [(ori("直"), EXTRA, "SPECIAL_EXTRA_TURN", 1)], (EVO, "SPECIAL_EVOLUTION", 30)),
    # カメックス
    card(35, "カメックス", "こうらストライク", M, 30, f"{M},{M},{M},{M}", [(ori("直俯右左"), "次の相手の番、このポケモンが受けるダメージを-30する。", "MOD_REDUCE_TAKEN", -30)]),
    card(36, "カメックス", "ダブルランチャー", M, 0, f"{M},{M},{M},{M},{M}", [(ori("直仰俯"), "このワザでキャラコロが成功するたび、50ダメージ追加。", "DAMAGE_EXTRA_2CHARADICE", 50)], ("このワザはキャラコロを合計2回振る。", "", 0)),
    card(37, "カメックス", "ハイドロアンガー", M, 40, f"{M},{M},{M},{M},{M},{M}", [(ori("直仰俯"), "このポケモンの残りHPが50以下なら、80ダメージ追加。", "DAMAGE_EXTRA_50HP_LOW", 80)]),
    card(38, "カメックス", "げきりゅうシェルター", M, 40, ",".join(["無色"] * 7), [(ori("直仰俯"), "次の相手の番、このポケモンが受けるダメージを、このワザのエネコロで出た水エネルギーの数1個につき、-10する。", "MOD_REDUCE_TAKEN_BY_ENE", -10)]),
    card(39, "カメックス", "きあいだま", "かくとう", 80, f"かくとう,無色,無色,無色,無色,無色", [(ori("直仰"), "20ダメージ追加。", "DAMAGE_EXTRA", 20), (ori("逆俯右左"), "このワザは失敗する。", "DAMAGE_EXTRA", -80)]),
]

d["waza"].extend(cards)
json.dump(d, open(P, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
open(P, "a", encoding="utf-8").write("\n")
print("chara", len(d["chara"]), "waza", len(d["waza"]))
