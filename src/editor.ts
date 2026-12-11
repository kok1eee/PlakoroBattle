// @ts-nocheck  ponytail: 編集ページは元の JS を移設しただけ
import "./editor.css";
import { rawData } from "./data";
(() => {
  "use strict";

  const DRAFT_KEY = "plakoro_editor_draft_v1";
  const TYPES = ["くさ", "ほのお", "みず", "かみなり", "ちょう", "かくとう", "あく", "はがね", "ひこう", "無色"];
  const DICE = ["立", "上", "下", "右", "左", "逆"];

  const CHARA_KEYS = ["id", "name", "type", "HP", "weakness_type1", "weakness_damage1", "weakness_type2", "weakness_damage2", "image_URL"];
  const WAZA_KEYS = [
    "id", "chara_name", "waza_name", "waza_type", "waza_damage", "waza_effect", "waza_effect_type", "waza_effect_value",
    "chara_die1", "chara_effect1", "chara_effect_type1", "chara_effect_value1",
    "chara_die2", "chara_effect2", "chara_effect_type2", "chara_effect_value2",
    "waza_energy",
    "chara_die3", "chara_effect3", "chara_effect_type3", "chara_effect_value3"
  ];

  const CHARA_FIELDS = [
    { key: "id", label: "ID", type: "text", required: true, placeholder: "例: STC04-002", hint: "半角英数字とハイフン。重複不可。", group: "基本情報" },
    { key: "name", label: "名前", type: "text", required: true, placeholder: "例: ピカチュウ", group: "基本情報" },
    { key: "type", label: "タイプ", type: "select", options: TYPES, required: true, group: "基本情報" },
    { key: "HP", label: "HP", type: "number", min: 0, max: 9999, step: 10, fallback: 120, group: "基本情報" },
    { key: "weakness_type1", label: "弱点タイプ", type: "select", options: TYPES, allowEmpty: true, group: "弱点" },
    { key: "weakness_damage1", label: "弱点ダメージ", type: "number", min: 0, max: 9999, step: 10, fallback: 20, group: "弱点" },
    { key: "weakness_type2", label: "弱点タイプ（2つ目）", type: "select", options: TYPES, allowEmpty: true, group: "弱点" },
    { key: "weakness_damage2", label: "弱点ダメージ（2つ目）", type: "number", min: 0, max: 9999, step: 10, fallback: 0, group: "弱点" },
    { key: "image_URL", label: "画像URL", type: "url", placeholder: "https://…", hint: "空欄可。公式ずかんの画像URLなど。", group: "画像" }
  ];

  const WAZA_FIELDS = [
    { key: "id", label: "ID", type: "text", required: true, placeholder: "例: STW04-007", hint: "半角英数字とハイフン。重複不可。", group: "ワザ基本情報" },
    { key: "chara_name", label: "キャラクター", type: "select", optionsFrom: "charaNames", required: true, group: "ワザ基本情報" },
    { key: "waza_name", label: "ワザ名", type: "text", required: true, placeholder: "例: 10まんボルト", group: "ワザ基本情報" },
    { key: "waza_type", label: "タイプ", type: "select", options: TYPES, required: true, group: "ワザ基本情報" },
    { key: "waza_damage", label: "基本ダメージ", type: "number", min: 0, max: 9999, step: 10, fallback: 0, group: "ワザ基本情報" },
    { key: "waza_energy", label: "必要なエネルギー", type: "energy", hint: "各タイプの個数を指定します。", group: "ワザ基本情報" },
    { key: "waza_effect", label: "ワザ効果テキスト", type: "textarea", group: "ワザ効果" },
    { key: "waza_effect_type", label: "ワザ効果タイプ", type: "text", list: "effect-types", hint: "空欄可。既存の値を候補から選べます。", group: "ワザ効果" },
    { key: "waza_effect_value", label: "ワザ効果の値", type: "number", min: 0, max: 9999, step: 10, fallback: 0, group: "ワザ効果" }
  ];

  for (let i = 1; i <= 3; i++) {
    WAZA_FIELDS.push(
      { key: "chara_die" + i, label: "コロ" + i + "（出目）", type: "dice", group: "コロ効果 " + i },
      { key: "chara_effect" + i, label: "コロ効果" + i + "テキスト", type: "textarea", group: "コロ効果 " + i },
      { key: "chara_effect_type" + i, label: "コロ効果" + i + "タイプ", type: "text", list: "effect-types", hint: "空欄可。", group: "コロ効果 " + i },
      { key: "chara_effect_value" + i, label: "コロ効果" + i + "の値", type: "number", min: 0, max: 9999, step: 10, fallback: 0, group: "コロ効果 " + i }
    );
  }

  const el = (id) => document.getElementById(id);
  const statusEl = el("status");
  const fieldsEl = el("form-fields");
  const draftNotice = el("draft-notice");
  const editorForm = el("editor");

  const baseData = () => {
    const src = rawData;
    return {
      chara: JSON.parse(JSON.stringify(src.chara || [])),
      waza: JSON.parse(JSON.stringify(src.waza || []))
    };
  };

  let data = baseData();
  let tab = "chara";
  let selected = null;      // { kind, originalId } | null
  let draftRestored = false;

  const storage = {
    read() {
      try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.chara) || !Array.isArray(parsed.waza)) return null;
        return parsed;
      } catch (e) { return null; }
    },
    write() {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(data)); } catch (e) {}
    },
    clear() {
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
    }
  };

  function setStatus(message, kind) {
    statusEl.textContent = message || "";
    statusEl.className = kind || "";
  }

  const restored = storage.read();
  if (restored) {
    data = restored;
    draftRestored = true;
    draftNotice.hidden = false;
  }

  // ---- 候補（effect type） ----
  function refreshEffectTypeOptions() {
    const values = new Set();
    data.waza.forEach((w) => {
      ["waza_effect_type", "chara_effect_type1", "chara_effect_type2", "chara_effect_type3"].forEach((k) => {
        if (w[k]) values.add(String(w[k]));
      });
    });
    const list = el("effect-types");
    list.innerHTML = "";
    [...values].sort().forEach((v) => {
      const opt = document.createElement("option");
      opt.value = v;
      list.appendChild(opt);
    });
  }

  function charaNames() {
    return [...new Set(data.chara.map((c) => c.name))].sort((a, b) => a.localeCompare(b, "ja"));
  }

  // ---- フォーム生成 ----
  function currentFields() {
    return tab === "chara" ? CHARA_FIELDS : WAZA_FIELDS;
  }

  function allFields() {
    return [...CHARA_FIELDS, ...WAZA_FIELDS];
  }

  function makeId(prefix) {
    return prefix + "-" + Math.random().toString(36).slice(2, 8);
  }

  function emptyItem() {
    if (tab === "chara") {
      return { id: makeId("CHARA"), name: "", type: "くさ", HP: 120, weakness_type1: "", weakness_damage1: 20, weakness_type2: "", weakness_damage2: 0, image_URL: "" };
    }
    return {
      id: makeId("WAZA"), chara_name: charaNames()[0] || "", waza_name: "", waza_type: "くさ",
      waza_damage: 0, waza_effect: "", waza_effect_type: "", waza_effect_value: 0,
      chara_die1: "", chara_effect1: "", chara_effect_type1: "", chara_effect_value1: 0,
      chara_die2: "", chara_effect2: "", chara_effect_type2: "", chara_effect_value2: 0,
      waza_energy: "",
      chara_die3: "", chara_effect3: "", chara_effect_type3: "", chara_effect_value3: 0
    };
  }

  function fieldId(field) {
    return "f-" + tab + "-" + field.key.replace(/[^a-zA-Z0-9_-]/g, "_");
  }

  function findItem(kind, id) {
    const list = kind === "chara" ? data.chara : data.waza;
    return list.find((row) => row.id === id) || null;
  }

  function renderForm(item) {
    fieldsEl.innerHTML = "";
    const fields = currentFields();
    let currentGroup = null;
    let fieldset = null;

    fields.forEach((field) => {
      if (field.group !== currentGroup) {
        currentGroup = field.group;
        fieldset = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.textContent = currentGroup;
        fieldset.appendChild(legend);
        fieldsEl.appendChild(fieldset);
      }
      fieldset.appendChild(renderField(field, item ? item[field.key] : undefined));
    });

    // 選択状態に応じたボタン制御
    const isExisting = item && findItem(tab, item.id);
    el("delete").disabled = !isExisting;
    el("duplicate").disabled = !item;
    el("form-heading").textContent = isExisting ? "編集: " + (item.name || item.waza_name || item.id) : "新規追加";
  }

  function renderField(field, value) {
    const wrap = document.createElement("div");
    wrap.className = "field";
    const id = fieldId(field);

    const label = document.createElement("label");
    label.htmlFor = id;
    label.textContent = field.label;
    if (field.required) {
      const star = document.createElement("span");
      star.textContent = " *";
      star.setAttribute("aria-hidden", "true");
      label.appendChild(star);
    }
    wrap.appendChild(label);

    let control;

    if (field.type === "select") {
      control = document.createElement("select");
      if (field.allowEmpty) {
        const empty = document.createElement("option");
        empty.value = "";
        empty.textContent = "（なし）";
        control.appendChild(empty);
      }
      const options = field.options || (field.optionsFrom === "charaNames" ? charaNames() : []);
      options.forEach((opt) => {
        const o = document.createElement("option");
        o.value = opt;
        o.textContent = opt;
        control.appendChild(o);
      });
      control.value = value == null ? (field.allowEmpty ? "" : (options[0] || "")) : String(value);
    } else if (field.type === "textarea") {
      control = document.createElement("textarea");
      control.value = value == null ? "" : String(value);
    } else if (field.type === "dice") {
      control = document.createElement("div");
      control.className = "checks";
      control.id = id;
      control.setAttribute("role", "group");
      control.setAttribute("aria-labelledby", "lbl-" + id);
      label.id = "lbl-" + id;
      label.htmlFor = "";
      const selectedDice = new Set(String(value || "").replace(/"/g, "").split(",").map((s) => s.trim()).filter(Boolean));
      DICE.forEach((die, i) => {
        const lab = document.createElement("label");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.value = die;
        cb.checked = selectedDice.has(die);
        cb.dataset.dice = "1";
        cb.id = id + "-" + i;
        lab.htmlFor = cb.id;
        lab.appendChild(cb);
        lab.appendChild(document.createTextNode(die));
        control.appendChild(lab);
      });
    } else if (field.type === "energy") {
      control = document.createElement("div");
      control.className = "energy-grid";
      control.id = id;
      control.setAttribute("role", "group");
      control.setAttribute("aria-labelledby", "lbl-" + id);
      label.id = "lbl-" + id;
      label.htmlFor = "";
      const tokens = String(value || "").replace(/"/g, "").split(",").map((s) => s.trim()).filter(Boolean);
      const counts = {};
      tokens.forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
      TYPES.forEach((type) => {
        const f = document.createElement("div");
        f.className = "field";
        const l = document.createElement("label");
        const inputId = id + "-" + TYPES.indexOf(type);
        l.htmlFor = inputId;
        l.textContent = type;
        const inp = document.createElement("input");
        inp.type = "number";
        inp.min = "0";
        inp.max = "9";
        inp.step = "1";
        inp.value = String(counts[type] || 0);
        inp.dataset.energy = type;
        inp.id = inputId;
        f.appendChild(l);
        f.appendChild(inp);
        control.appendChild(f);
      });
    } else {
      control = document.createElement("input");
      control.type = field.type === "number" ? "number" : field.type;
      if (field.type === "number") {
        if (field.min != null) control.min = String(field.min);
        if (field.max != null) control.max = String(field.max);
        control.step = String(field.step || 1);
        control.inputMode = "numeric";
      }
      if (field.placeholder) control.placeholder = field.placeholder;
      if (field.list) control.setAttribute("list", field.list);
      let v = value;
      if ((v == null || v === "") && field.fallback != null) v = field.fallback;
      control.value = v == null ? "" : String(v);
    }

    if (control.tagName !== "DIV") control.id = id;
    control.name = field.key;
    if (field.required) control.setAttribute("required", "required");
    if (field.hint) {
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.id = id + "-hint";
      hint.textContent = field.hint;
      control.setAttribute("aria-describedby", hint.id);
      wrap.appendChild(control);
      wrap.appendChild(hint);
    } else {
      wrap.appendChild(control);
    }
    return wrap;
  }

  function readForm() {
    const out = {};
    const fields = currentFields();
    fields.forEach((field) => {
      const id = fieldId(field);
      if (field.type === "dice") {
        const box = document.getElementById(id);
        const chosen = box ? [...box.querySelectorAll('input[data-dice]:checked')].map((c) => c.value) : [];
        out[field.key] = chosen.length ? chosen.join(",") : null;
      } else if (field.type === "energy") {
        const box = document.getElementById(id);
        const tokens = [];
        if (box) {
          box.querySelectorAll("input[data-energy]").forEach((inp) => {
            const n = Math.max(0, Math.min(9, parseInt(inp.value, 10) || 0));
            for (let i = 0; i < n; i++) tokens.push(inp.dataset.energy);
          });
        }
        out[field.key] = tokens.length ? tokens.join(",") : null;
      } else {
        const control = document.getElementById(id);
        if (!control) { out[field.key] = ""; return; }
        if (field.type === "number") {
          const n = parseInt(control.value, 10);
          out[field.key] = Number.isFinite(n) ? n : (field.fallback || 0);
        } else {
          out[field.key] = control.value;
        }
      }
    });
    return out;
  }

  // ---- 一覧 ----
  function rowMatches(row, query) {
    if (!query) return true;
    const q = query.toLowerCase();
    return Object.values(row).some((v) => String(v == null ? "" : v).toLowerCase().includes(q));
  }

  function renderList() {
    const query = el("search").value.trim();
    const rows = (tab === "chara" ? data.chara : data.waza).filter((row) => rowMatches(row, query));

    const columns = tab === "chara"
      ? [
          { label: "ID", render: (r) => span(r.id, "row-id") },
          { label: "名前", render: (r) => span(r.name, "name") },
          { label: "タイプ", render: (r) => span(r.type) },
          { label: "HP", render: (r) => span(r.HP) }
        ]
      : [
          { label: "ID", render: (r) => span(r.id, "row-id") },
          { label: "キャラ", render: (r) => span(r.chara_name) },
          { label: "ワザ名", render: (r) => span(r.waza_name, "name") },
          { label: "タイプ", render: (r) => span(r.waza_type) },
          { label: "ダメージ", render: (r) => span(r.waza_damage) }
        ];

    const head = el("table-head");
    head.innerHTML = "";
    const htr = document.createElement("tr");
    columns.forEach((c) => {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = c.label;
      htr.appendChild(th);
    });
    head.appendChild(htr);

    el("table-caption").textContent = tab === "chara" ? "キャラクター一覧" : "ワザ一覧";

    const body = el("table-body");
    body.innerHTML = "";
    if (rows.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = columns.length;
      td.className = "empty";
      td.textContent = "該当するデータがありません。";
      tr.appendChild(td);
      body.appendChild(tr);
      return;
    }
    rows.forEach((row) => {
      const tr = document.createElement("tr");
      tr.dataset.id = row.id;
      tr.setAttribute("aria-selected", selected && selected.originalId === row.id ? "true" : "false");
      columns.forEach((c) => {
        const td = document.createElement("td");
        if (c.label === "ID") {
          // 行選択はボタンで行う（キーボード操作可能にするため）
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "row-id";
          btn.style.cssText = "all:unset;cursor:pointer;font:inherit;font-size:12px;";
          btn.textContent = String(row.id);
          btn.addEventListener("click", (e) => { e.stopPropagation(); selectItem(row.id); });
          td.appendChild(btn);
        } else {
          td.appendChild(c.render(row));
        }
        tr.appendChild(td);
      });
      tr.addEventListener("click", () => selectItem(row.id));
      body.appendChild(tr);
    });

    el("list-heading").textContent = (tab === "chara" ? "キャラクター" : "ワザ") + "一覧（" + rows.length + " 件）";
  }

  function span(text, className) {
    const s = document.createElement("span");
    s.textContent = text == null ? "" : String(text);
    if (className) s.className = className;
    return s;
  }

  // ---- 操作 ----
  function selectItem(id) {
    const item = findItem(tab, id);
    if (!item) return;
    selected = { kind: tab, originalId: id };
    renderForm(JSON.parse(JSON.stringify(item)));
    renderList();
    el("form-heading").focus?.();
  }

  function startNew() {
    selected = { kind: tab, originalId: null };
    renderForm(emptyItem());
    renderList();
  }

  function validateAndSave(event) {
    event.preventDefault();
    let renameNote = "";
    const values = readForm();
    const idControl = document.getElementById(fieldId(currentFields()[0]));
    const list = tab === "chara" ? data.chara : data.waza;
    const originalId = selected && selected.originalId;
    const duplicate = list.some((row) => row.id === values.id && row.id !== originalId);

    // カスタム検証（重複ID）
    if (duplicate) {
      idControl.setCustomValidity("このIDは既に使われています。");
    } else {
      idControl.setCustomValidity("");
    }

    if (!editorForm.checkValidity()) {
      const invalid = editorForm.querySelector(":invalid");
      if (invalid) {
        invalid.setAttribute("aria-invalid", "true");
        invalid.focus();
      }
      setStatus("入力内容を確認してください。", "error");
      editorForm.reportValidity();
      return;
    }

    const item = {};
    const keys = tab === "chara" ? CHARA_KEYS : WAZA_KEYS;
    keys.forEach((key) => { item[key] = values[key] !== undefined ? values[key] : null; });

    if (tab === "chara") {
      if (!item.weakness_type1) { item.weakness_type1 = null; item.weakness_damage1 = 0; }
      if (!item.weakness_type2) { item.weakness_type2 = null; item.weakness_damage2 = 0; }
    } else {
      [1, 2, 3].forEach((i) => {
        if (!item["chara_effect_type" + i]) item["chara_effect_type" + i] = "";
      });
    }

    if (originalId != null) {
      const idx = list.findIndex((row) => row.id === originalId);
      if (idx >= 0) {
        const previous = list[idx];
        list[idx] = item;
        // キャラクター名を変えたら、そのキャラのワザの chara_name も追従させる
        if (tab === "chara" && previous.name !== item.name) {
          let renamed = 0;
          data.waza.forEach((w) => {
            if (w.chara_name === previous.name) { w.chara_name = item.name; renamed++; }
          });
          if (renamed > 0) renameNote = "（ワザ " + renamed + " 件のキャラクター名も更新）";
        }
      }
    } else {
      list.push(item);
    }

    data[tab].sort((a, b) => String(a.id).localeCompare(String(b.id), "ja"));
    selected = { kind: tab, originalId: item.id };
    storage.write();
    refreshEffectTypeOptions();
    renderList();
    renderForm(JSON.parse(JSON.stringify(item)));
    setStatus("保存しました（ブラウザ内）。書き出して commit すると反映されます。" + renameNote, "ok");
    // 保存後は次の入力をしやすいよう先頭項目へ
    const first = document.getElementById(fieldId(currentFields()[0]));
    if (first) first.focus();
  }

  function duplicateItem() {
    if (!selected) return;
    const source = findItem(tab, selected.originalId);
    if (!source) return;
    const copy = JSON.parse(JSON.stringify(source));
    copy.id = makeId(tab === "chara" ? "CHARA" : "WAZA");
    if (tab === "waza") copy.waza_name = (copy.waza_name || "") + "（コピー）";
    selected = { kind: tab, originalId: null };
    renderForm(copy);
    setStatus("複製しました。ID と内容を直して保存してください。", "warn");
  }

  function deleteItem() {
    if (!selected || selected.originalId == null) return;
    const item = findItem(tab, selected.originalId);
    if (!item) return;
    const name = item.name || item.waza_name || item.id;
    let warning = "「" + name + "」を削除します。よろしいですか？";
    if (tab === "chara") {
      const related = data.waza.filter((w) => w.chara_name === item.name).length;
      if (related > 0) warning = "「" + name + "」にはワザが " + related + " 件あります。キャラクターだけを削除すると、ワザは紐づかないまま残ります。削除しますか？";
    }
    if (!confirm(warning)) return;
    const list = tab === "chara" ? data.chara : data.waza;
    const idx = list.findIndex((row) => row.id === selected.originalId);
    if (idx >= 0) list.splice(idx, 1);
    selected = null;
    storage.write();
    refreshEffectTypeOptions();
    renderList();
    renderForm(emptyItem());
    setStatus("削除しました。書き出して commit すると反映されます。", "ok");
  }

  // ---- 書き出し ----
  function serialize() {
    const chara = data.chara.map((row) => orderKeys(row, CHARA_KEYS));
    const waza = data.waza.map((row) => orderKeys(row, WAZA_KEYS));
        return JSON.stringify({ chara: chara, waza: waza }, null, 1) + "\n";
  }

  function orderKeys(row, keys) {
    const out = {};
    keys.forEach((k) => { out[k] = row[k] !== undefined ? row[k] : null; });
    return out;
  }

  async function exportFile() {
    const text = serialize();
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) { /* クリップボード不可でもダウンロードは続行 */ }
    const blob = new Blob([text], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "plakoro-data.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("plakoro-data.json を書き出しました。data/ に上書きして commit してください。", "ok");
  }

  async function copyJson() {
    const text = JSON.stringify({ chara: data.chara, waza: data.waza }, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setStatus("JSON をコピーしました。", "ok");
    } catch (e) {
      setStatus("コピーできませんでした（ブラウザの権限をご確認ください）。", "error");
    }
  }

  function switchTab(next) {
    if (next === tab) return;
    tab = next;
    selected = null;
    el("tab-chara").setAttribute("aria-pressed", String(tab === "chara"));
    el("tab-waza").setAttribute("aria-pressed", String(tab === "waza"));
    el("search").value = "";
    renderList();
    renderForm(emptyItem());
  }

  // ---- イベント ----
  editorForm.addEventListener("submit", validateAndSave);
  editorForm.addEventListener("input", (e) => {
    if (e.target.matches("input, select, textarea")) {
      e.target.setAttribute("aria-invalid", "false");
      if (e.target.setCustomValidity) e.target.setCustomValidity("");
    }
  });
  el("search").addEventListener("input", renderList);
  el("new-item").addEventListener("click", startNew);
  el("duplicate").addEventListener("click", duplicateItem);
  el("delete").addEventListener("click", deleteItem);
  el("export").addEventListener("click", exportFile);
  el("copy-json").addEventListener("click", copyJson);
  el("reset-all").addEventListener("click", () => {
    if (!confirm("ブラウザ内の編集内容を破棄して、ファイルの元データに戻します。よろしいですか？")) return;
    storage.clear();
    data = baseData();
    draftRestored = false;
    draftNotice.hidden = true;
    selected = null;
    refreshEffectTypeOptions();
    renderList();
    renderForm(emptyItem());
    setStatus("元のデータに戻しました。", "ok");
  });
  el("tab-chara").addEventListener("click", () => switchTab("chara"));
  el("tab-waza").addEventListener("click", () => switchTab("waza"));

  // ---- 初期描画 ----
  refreshEffectTypeOptions();
  renderList();
  renderForm(emptyItem());
  if (draftRestored) setStatus("未書き出しの編集を復元しました。", "warn");
})();