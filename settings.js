const $ = id => document.getElementById(id);
const load = () => JSON.parse(localStorage.getItem("floaty-state") || "null") || { playlists: [{ id: "default", name: "내 플레이리스트", items: [] }], activePlaylistId: "default" };
// 항상 최신 상태를 읽은 뒤 수정해 메인 창의 변경을 덮어쓰지 않음
function change(fn) { const s = load(); fn(s); localStorage.setItem("floaty-state", JSON.stringify(s)); }
function move(arr, from, to) { if (from >= 0 && to >= 0 && to < arr.length) arr.splice(to, 0, arr.splice(from, 1)[0]); }
function el(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }
const btn = (text, title, onclick) => el("button", { textContent: text, title, onclick, className: "small-btn" });
let drag = null;

const folded = new Set(JSON.parse(localStorage.getItem("floaty-folded") || "[]"));
const fold = id => { folded.has(id) ? folded.delete(id) : folded.add(id); localStorage.setItem("floaty-folded", JSON.stringify([...folded])); render(); };

function render() {
  const edit = fn => { change(fn); render(); };
  $("lists").replaceChildren(...load().playlists.map((p, pi) => {
    const find = s => s.playlists.find(x => x.id === p.id);
    const shift = (id, d) => edit(s => { const a = find(s).items, i = a.findIndex(v => v.id === id); move(a, i, i + d); });
    const head = el("div", { className: "playlist-toolbar" },
      btn(folded.has(p.id) ? "▸" : "▾", "영상 목록 접기/펼치기", () => fold(p.id)),
      el("input", { type: "text", value: p.name, ariaLabel: "목록 이름", style: "flex:1;min-width:0", onchange: e => edit(s => { find(s).name = e.target.value.trim() || p.name; }) }),
      btn("▲", "목록 위로", () => edit(s => move(s.playlists, pi, pi - 1))),
      btn("▼", "목록 아래로", () => edit(s => move(s.playlists, pi, pi + 1))),
      btn("삭제", "목록 삭제", () => {
        if (load().playlists.length < 2) return alert("마지막 목록은 삭제할 수 없습니다.");
        if (confirm(`'${p.name}' 목록을 삭제할까요?`)) edit(s => {
          s.playlists = s.playlists.filter(x => x.id !== p.id);
          if (s.activePlaylistId === p.id) s.activePlaylistId = s.playlists[0].id;
        });
      }));
    const rows = p.items.map(v => el("div", {
      className: "playlist-item", draggable: true,
      ondragstart: () => { drag = { list: p.id, id: v.id }; },
      ondragover: e => e.preventDefault(),
      ondrop: e => { e.preventDefault(); if (drag?.list === p.id) edit(s => { const a = find(s).items; move(a, a.findIndex(x => x.id === drag.id), a.findIndex(x => x.id === v.id)); }); }
    },
      el("div", { className: "item-info" }, el("div", { className: "item-title", textContent: v.title })),
      btn("▲", "위로", () => shift(v.id, -1)),
      btn("▼", "아래로", () => shift(v.id, 1)),
      btn("✕", "영상 삭제", () => edit(s => { find(s).items = find(s).items.filter(x => x.id !== v.id); }))));
    return el("div", {}, head, folded.has(p.id)
      ? el("div", { className: "hint", textContent: `영상 ${p.items.length}개 (접힘)` })
      : el("div", { className: "playlist-items" }, ...(rows.length ? rows : [el("div", { className: "hint", textContent: "영상이 없습니다. 메인 창에서 링크를 추가하세요." })])));
  }));
}

const s = load();
for (const id of ["tvName", "apiKey", "googleClientId"]) {
  $(id).value = s[id] ?? "";
  $(id).oninput = e => { const value = e.target.value.trim(); change(st => { st[id] = value; }); };
}
$("addList").onclick = () => { change(st => st.playlists.push({ id: crypto.randomUUID(), name: `새 목록 ${st.playlists.length + 1}`, items: [] })); render(); };

const applyBg = () => { const bg = localStorage.getItem("floaty-bg"); document.body.style.backgroundImage = bg ? `url("${bg}")` : ""; };
$("bgFile").onchange = async e => {
  try {
    const img = await createImageBitmap(e.target.files[0]);
    const k = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = el("canvas", { width: img.width * k, height: img.height * k });
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    localStorage.setItem("floaty-bg", c.toDataURL("image/jpeg", 0.85));
    applyBg();
  } catch (_) { alert("이 이미지는 사용할 수 없습니다. JPG나 PNG를 선택해 주세요."); }
};
$("bgReset").onclick = () => { localStorage.removeItem("floaty-bg"); applyBg(); };

window.addEventListener("storage", () => { FloatyTheme.apply(); applyBg(); if (!document.activeElement?.closest("#lists")) render(); });
applyBg(); render();

// ===== 테마 =====
FloatyTheme.apply();
const cur = () => FloatyTheme.get() || FloatyTheme.PALETTE[0].hex;
function drawSwatches() {
  $("swatches").replaceChildren(...FloatyTheme.PALETTE.map(c =>
    el("button", { className: "swatch" + (c.hex === cur() ? " on" : ""), title: c.name, style: `background:${c.hex}`, onclick: () => pick(c.hex) })));
  $("colorInput").value = cur(); $("colorHex").textContent = cur();
}
function pick(hex) { if (FloatyTheme.set(hex)) drawSwatches(); }
$("themeBtn").onclick = () => { drawSwatches(); $("colorDialog").showModal(); };
$("colorInput").oninput = e => pick(e.target.value);
$("eyedropBtn").onclick = async () => {
  if (!window.EyeDropper) return alert("이 환경에서는 스포이드를 쓸 수 없습니다. 오른쪽 색상 상자를 이용해 주세요.");
  try { pick((await new EyeDropper().open()).sRGBHex); } catch (_) {}
};
$("colorReset").onclick = () => { FloatyTheme.reset(); drawSwatches(); };
$("colorClose").onclick = () => $("colorDialog").close();

const toDataUrl = async (file, max) => {
  const img = await createImageBitmap(file), k = Math.min(1, max / Math.max(img.width, img.height));
  const c = el("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
};
$("idleFile").onchange = async e => {
  try { localStorage.setItem("floaty-idle", await toDataUrl(e.target.files[0], 960)); }
  catch (_) { alert("이 이미지는 사용할 수 없습니다. JPG나 PNG를 선택해 주세요."); }
};
$("idleReset").onclick = () => localStorage.removeItem("floaty-idle");
