const $ = (id) => document.getElementById(id);

let currentVideoId = null, currentIndex = -1;
let shuffle = false, repeatMode = 0, dragIndex = null, isSeeking = false;
let playerState = { playing: false, currentTime: 0, duration: 0 };

const DEFAULT = {
  googleClientId: "",
  playlists: [{ id: "default", name: "내 플레이리스트", items: [] }],
  activePlaylistId: "default",
  opacity: 100,
  top: true,
  apiKey: "",
  size: "medium",
  tvName: "My TV",
  volume: 70,
  speed: 1,
  adblock: false
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem("floaty-state") || "null");
    if (saved && Array.isArray(saved.playlists) && saved.playlists.length) return { ...DEFAULT, ...saved };
  } catch (_) {}
  return JSON.parse(JSON.stringify(DEFAULT));
}

let state = loadState();
const saveState = () => localStorage.setItem("floaty-state", JSON.stringify(state));
const activePlaylist = () => state.playlists.find(p => p.id === state.activePlaylistId) || state.playlists[0];
function toast(message) {
  const el = $("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 2500);
}

function parseYouTubeUrl(raw) {
  try {
    const u = new URL(raw.trim());
    let id = "";
    if (u.hostname === "youtu.be") id = u.pathname.split("/").filter(Boolean)[0] || "";
    else if (["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(u.hostname)) {
      id = u.searchParams.get("v") || u.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] || "";
    }
    const listId = u.searchParams.get("list");
    if (listId && !id) return { type: "playlist", listId };
    if (/^[\w-]{11}$/.test(id)) return { type: "video", id, listId };
  } catch (_) {}
  return null;
}

function makeItem(id, title) {
  return { id, title: title || `YouTube 영상 (${id})`, url: `https://www.youtube.com/watch?v=${id}` };
}

function renderSelect() {
  const select = $("playlistSelect");
  if (!select) return;
  select.innerHTML = "";
  state.playlists.forEach(p => {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.name;
    select.appendChild(opt);
  });
  select.value = state.activePlaylistId;
}

function renderItems() {
  const list = $("playlistItems");
  if (!list) return;
  list.innerHTML = "";
  const items = activePlaylist()?.items || [];
  items.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "playlist-item" + (index === currentIndex ? " playing" : "");
    row.draggable = true;
    row.dataset.index = index;

    const img = document.createElement("img");
    img.className = "thumb";
    img.src = `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`;
    img.alt = "";

    const info = document.createElement("div");
    info.className = "item-info";
    const title = document.createElement("div");
    title.className = "item-title";
    title.textContent = item.title;
    const sub = document.createElement("div");
    sub.className = "item-sub";
    sub.textContent = index === currentIndex ? "재생 중" : `영상 ${index + 1}`;
    info.append(title, sub);

    const actions = document.createElement("div");
    actions.className = "item-actions";
    const play = document.createElement("button");
    play.textContent = "▶";
    play.title = "재생";
    play.onclick = (e) => { e.stopPropagation(); playIndex(index); };

    const del = document.createElement("button");
    del.textContent = "×";
    del.title = "삭제";
    del.onclick = (e) => { e.stopPropagation(); removeItem(index); };

    actions.append(play, del);
    row.append(img, info, actions);

    row.addEventListener("dragstart", e => { dragIndex = index; row.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; });
    row.addEventListener("dragend", () => row.classList.remove("dragging"));
    row.addEventListener("dragover", e => e.preventDefault());
    row.addEventListener("drop", e => { e.preventDefault(); reorder(dragIndex, index); });
    row.addEventListener("dblclick", () => playIndex(index));
    list.appendChild(row);
  });
  if ($("playlistHint")) $("playlistHint").textContent = `${items.length}개 영상 · 드래그로 순서 변경 · 더블클릭으로 재생`;
}

function renderAll() { renderSelect(); renderItems(); }

function removeItem(index) {
  const pl = activePlaylist();
  const removed = pl.items[index];
  pl.items.splice(index, 1);
  if (removed?.id === currentVideoId) {
    currentVideoId = null;
    currentIndex = -1;
    stopVideo();
    updateNowPlaying(null);
  } else if (index < currentIndex) {
    currentIndex--;
  }
  saveState();
  renderItems();
}

function reorder(from, to) {
  const items = activePlaylist().items;
  if (from == null || to == null || from === to || !items[from]) return;
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved);
  if (currentVideoId) currentIndex = items.findIndex(v => v.id === currentVideoId);
  saveState();
  renderItems();
}

function updateNowPlaying(item) {
  if ($("currentTitle")) $("currentTitle").textContent = item?.title || "재생할 영상이 없습니다";
  if ($("currentSubtitle")) $("currentSubtitle").textContent = item ? "YouTube · " + activePlaylist().name : "플레이리스트에서 영상을 선택하세요";
  if ($("videoFallback")) $("videoFallback").style.display = item ? "none" : "grid";
  if ("mediaSession" in navigator && item) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: item.title, artist: "Floaty", artwork: [{ src: `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`, sizes: "320x180", type: "image/jpeg" }] });
  }
  updateMini();
}

// ===== YouTube IFrame Player =====
let yt = null, ytReady = false, pendingId = null;
const ytTag = document.createElement("script");
ytTag.src = "https://www.youtube.com/iframe_api";
document.head.appendChild(ytTag);
window.onYouTubeIframeAPIReady = () => {
  yt = new YT.Player("player", {
    width: "100%", height: "100%",
    playerVars: { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, origin: location.origin },
    events: {
      onReady: () => {
        ytReady = true;
        yt.setVolume(state.volume);
        if (pendingId) { yt.loadVideoById(pendingId); pendingId = null; }
      },
      onStateChange: e => {
        if (e.data === YT.PlayerState.ENDED) nextVideo(true);
        if (e.data === YT.PlayerState.PLAYING) { yt.setPlaybackRate(Number(state.speed) || 1); yt.setVolume(state.volume); }
      },
      onError: () => { toast("이 영상은 재생할 수 없어 다음 영상으로 넘어갑니다."); setTimeout(() => nextVideo(true), 800); }
    }
  });
};

function stopVideo() {
  pendingId = null;
  if (ytReady) { try { yt.stopVideo(); } catch (_) {} }
}

function playIndex(index) {
  const item = activePlaylist()?.items[index];
  if (!item) return;
  currentIndex = index;
  currentVideoId = item.id;
  playerState = { playing: false, currentTime: 0, duration: 0 };
  updateNowPlaying(item);
  renderItems();
  if ($("playStatus")) $("playStatus").textContent = "불러오는 중…";
  if (ytReady) yt.loadVideoById(item.id);
  else { pendingId = item.id; toast("플레이어를 준비하는 중입니다."); }
}

function nextVideo(auto) {
  const items = activePlaylist()?.items || [];
  if (!items.length) return;
  let next = currentIndex + 1;
  if (auto === true && repeatMode === 2 && currentIndex >= 0) next = currentIndex;
  else if (shuffle && items.length > 1) {
    do { next = Math.floor(Math.random() * items.length); } while (next === currentIndex);
  }
  playIndex(next >= items.length ? 0 : next);
}

function previousVideo() {
  const items = activePlaylist()?.items || [];
  if (!items.length) return;
  if (playerState.currentTime > 3 && ytReady) { yt.seekTo(0, true); return; }
  let prev = currentIndex - 1;
  if (prev < 0) prev = items.length - 1;
  playIndex(prev);
}

function togglePlay() {
  if (!currentVideoId) {
    if (activePlaylist()?.items.length) playIndex(0);
    return;
  }
  if (!ytReady) return;
  if (yt.getPlayerState() === YT.PlayerState.PLAYING) yt.pauseVideo(); else yt.playVideo();
}

function seekBy(seconds) {
  if (!ytReady || !currentVideoId) return;
  yt.seekTo(Math.max(0, (yt.getCurrentTime() || 0) + Number(seconds)), true);
}

function timeText(value) {
  if (!Number.isFinite(value) || value < 0) return "00:00";
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
}

function pollStatus() {
  if (!currentVideoId || !ytReady) {
    if (!currentVideoId) {
      if ($("currentTime")) $("currentTime").textContent = "00:00";
      if ($("duration")) $("duration").textContent = "00:00";
      if (!isSeeking && $("seekBar")) $("seekBar").value = 0;
      if ($("playBtn")) $("playBtn").textContent = "▶";
      if ($("miniPlay")) $("miniPlay").textContent = "▶";
    }
    return;
  }
  let st, cur, dur, title;
  try { st = yt.getPlayerState(); cur = yt.getCurrentTime(); dur = yt.getDuration(); title = yt.getVideoData()?.title; } catch (_) { return; }
  const playing = st === YT.PlayerState.PLAYING || st === YT.PlayerState.BUFFERING;
  playerState.playing = playing;
  playerState.currentTime = cur || 0;
  playerState.duration = dur || 0;
  if ($("playBtn")) $("playBtn").textContent = playing ? "Ⅱ" : "▶";
  if ($("miniPlay")) $("miniPlay").textContent = playing ? "Ⅱ" : "▶";
  if ($("playStatus")) $("playStatus").textContent = playing ? "재생 중" : "일시정지";

  const item = activePlaylist()?.items[currentIndex];
  if (title && item && item.title !== title && /^YouTube 영상 \(/.test(item.title)) {
    item.title = title;
    updateNowPlaying(item);
    saveState();
    renderItems();
  }
  if (!isSeeking) {
    if ($("currentTime")) $("currentTime").textContent = timeText(playerState.currentTime);
    if ($("duration")) $("duration").textContent = timeText(playerState.duration);
    if ($("seekBar")) $("seekBar").value = playerState.duration ? Math.round((playerState.currentTime / playerState.duration) * 1000) : 0;
  }
}

function updateModeLabels() {
  if ($("shuffleBtn")) $("shuffleBtn").classList.toggle("active", shuffle);
  if ($("repeatBtn")) $("repeatBtn").classList.toggle("active", repeatMode === 2);
  if ($("shuffleStatus")) $("shuffleStatus").textContent = `${shuffle ? "랜덤 재생" : "순차 재생"} · ${["반복 끔", "전체 반복", "한 곡 반복"][repeatMode]}`;
}

// ===== 작은 화면(미니 플레이어): 플레이어가 화면 밖으로 나가면 구석에 작게 따라옴 =====
let slotVisible = true;
function updateMini() {
  const slot = $("videoSlot");
  if (slot) slot.classList.toggle("mini-on", !!currentVideoId && !slotVisible);
}
if ("IntersectionObserver" in window && $("videoSlot")) {
  new IntersectionObserver(entries => {
    slotVisible = entries[0].isIntersecting;
    updateMini();
  }, { root: document.querySelector("main"), threshold: 0.05 }).observe($("videoSlot"));
}

// ===== 설정 창 (페이지 이동 없이 위에 덮어서 열기 → 재생이 끊기지 않음) =====
function openSettings() {
  $("settingsFrame").src = "settings.html?t=" + Date.now();
  $("settingsOverlay").classList.remove("hidden");
}
function closeSettings() {
  $("settingsOverlay").classList.add("hidden");
  $("settingsFrame").src = "about:blank";
  state = loadState();
  applyLook();
  renderAll();
  if (state.googleClientId) loadGis().catch(() => {});
}
window.addEventListener("message", e => {
  if (e.origin === location.origin && e.data === "floaty-close-settings") closeSettings();
});

// ===== YouTube / Google API =====
const TOKEN_KEY = "floaty-gtoken";
function cachedToken() {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null");
    if (t && t.exp > Date.now() + 60000) return t.token;
  } catch (_) {}
  return "";
}
let gisLoading = null;
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoading) return gisLoading;
  gisLoading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = resolve;
    s.onerror = () => { gisLoading = null; reject(new Error("Google 로그인 스크립트를 불러오지 못했습니다.")); };
    document.head.appendChild(s);
  });
  return gisLoading;
}
function requestToken() {
  return new Promise((resolve, reject) => {
    if (!state.googleClientId) return reject(new Error("설정에서 Google OAuth 웹 클라이언트 ID를 먼저 입력해 주세요."));
    if (!window.google?.accounts?.oauth2) { loadGis().catch(() => {}); return reject(new Error("Google 로그인을 준비하는 중입니다. 잠시 후 다시 눌러 주세요.")); }
    const client = google.accounts.oauth2.initTokenClient({
      client_id: state.googleClientId,
      scope: "https://www.googleapis.com/auth/youtube.readonly",
      callback: r => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 }));
        resolve(r.access_token);
      },
      error_callback: e => reject(new Error(e?.type === "popup_closed" ? "로그인 창이 닫혔습니다." : (e?.message || e?.type || "로그인에 실패했습니다.")))
    });
    client.requestAccessToken();
  });
}
const getToken = () => cachedToken() || requestToken();

async function ytApi(endpoint, params, { auth = false } = {}) {
  const q = new URLSearchParams(params);
  const headers = {};
  if (auth) headers.Authorization = `Bearer ${await getToken()}`;
  else if (state.apiKey) q.set("key", state.apiKey);
  else {
    const t = cachedToken();
    if (!t) throw new Error("검색에는 설정에서 YouTube Data API 키를 입력해야 합니다.");
    headers.Authorization = `Bearer ${t}`;
  }
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${endpoint}?${q}`, { headers });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401) localStorage.removeItem(TOKEN_KEY);
    throw new Error(data.error?.message || "YouTube API 요청 실패");
  }
  return data;
}
const decodeHtml = s => { const t = document.createElement("textarea"); t.innerHTML = s || ""; return t.value; };
const thumbOf = sn => sn?.thumbnails?.medium?.url || sn?.thumbnails?.default?.url || "";

function addToPlaylist(v, playNow) {
  const pl = activePlaylist();
  let idx = pl.items.findIndex(x => x.id === v.id);
  if (idx === -1) {
    pl.items.push(makeItem(v.id, v.title));
    idx = pl.items.length - 1;
    saveState();
    renderItems();
    if (!playNow) toast("재생목록에 추가했습니다.");
  } else if (!playNow) toast("이미 재생목록에 있습니다.");
  if (playNow) playIndex(idx);
}

function showBrowseMessage(text) {
  $("browseSection").classList.remove("hidden");
  $("browseTitle").textContent = text;
  $("browseResults").innerHTML = "";
}
function showBrowse(title, rows) {
  $("browseSection").classList.remove("hidden");
  $("browseTitle").textContent = title;
  const list = $("browseResults");
  list.innerHTML = "";
  if (!rows.length) { list.innerHTML = '<div class="hint">결과가 없습니다.</div>'; return; }
  rows.forEach(v => {
    const row = document.createElement("div");
    row.className = "playlist-item";
    const img = document.createElement("img");
    img.className = "thumb"; img.src = v.thumb || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`; img.alt = "";
    const info = document.createElement("div");
    info.className = "item-info";
    const t = document.createElement("div"); t.className = "item-title"; t.textContent = v.title;
    const sub = document.createElement("div"); sub.className = "item-sub"; sub.textContent = v.channel || "";
    info.append(t, sub);
    const actions = document.createElement("div");
    actions.className = "item-actions";
    const play = document.createElement("button"); play.textContent = "▶"; play.title = "바로 재생";
    play.onclick = () => addToPlaylist(v, true);
    const add = document.createElement("button"); add.textContent = "＋"; add.title = "재생목록에 추가";
    add.onclick = () => addToPlaylist(v, false);
    actions.append(play, add);
    row.append(img, info, actions);
    list.appendChild(row);
  });
}

async function runSearch() {
  const q = ($("searchInput").value || "").trim();
  if (!q) return;
  showBrowseMessage(`"${q}" 검색 중…`);
  try {
    const data = await ytApi("search", { part: "snippet", type: "video", maxResults: "25", q });
    showBrowse(`검색: ${q}`, (data.items || []).map(x => ({ id: x.id?.videoId, title: decodeHtml(x.snippet?.title), channel: decodeHtml(x.snippet?.channelTitle), thumb: thumbOf(x.snippet) })).filter(x => x.id));
  } catch (e) { showBrowseMessage(e.message); }
}

async function openChannel(channelId, name) {
  showBrowseMessage(`${name} 불러오는 중…`);
  try {
    const ch = await ytApi("channels", { part: "contentDetails", id: channelId });
    const uploads = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploads) throw new Error("채널의 영상을 찾지 못했습니다.");
    const data = await ytApi("playlistItems", { part: "snippet", playlistId: uploads, maxResults: "30" });
    showBrowse(`${name} · 최근 영상`, (data.items || []).map(x => ({ id: x.snippet?.resourceId?.videoId, title: decodeHtml(x.snippet?.title), channel: decodeHtml(x.snippet?.videoOwnerChannelTitle || name), thumb: thumbOf(x.snippet) })).filter(x => x.id && x.title !== "Private video" && x.title !== "Deleted video"));
  } catch (e) { showBrowseMessage(e.message); }
}

let subsLoaded = false;
function toggleSubscriptions() {
  const list = $("subscriptionItems"), btn = $("loadSubscriptionsBtn");
  if (!list.classList.contains("hidden")) {
    list.classList.add("hidden");
    btn.textContent = "구독 불러오기";
    return;
  }
  list.classList.remove("hidden");
  btn.textContent = "구독 숨기기";
  if (!subsLoaded) loadSubscriptions();
}
async function loadSubscriptions() {
  const list = $("subscriptionItems");
  list.innerHTML = '<div class="hint">불러오는 중…</div>';
  try {
    const all = [];
    let pageToken = "", guard = 0;
    do {
      const params = { part: "snippet", mine: "true", maxResults: "50" };
      if (pageToken) params.pageToken = pageToken;
      const data = await ytApi("subscriptions", params, { auth: true });
      all.push(...(data.items || []).map(x => ({ channelId: x.snippet?.resourceId?.channelId, title: decodeHtml(x.snippet?.title), thumb: x.snippet?.thumbnails?.default?.url })).filter(x => x.channelId));
      pageToken = data.nextPageToken || "";
    } while (pageToken && ++guard < 20);
    all.sort((a, b) => a.title.localeCompare(b.title, "ko"));
    list.innerHTML = "";
    if (!all.length) { list.innerHTML = '<div class="hint">구독 채널이 없습니다.</div>'; return; }
    all.forEach(ch => {
      const row = document.createElement("div");
      row.className = "playlist-item";
      const img = document.createElement("img"); img.className = "thumb"; img.src = ch.thumb || ""; img.alt = "";
      const info = document.createElement("div"); info.className = "item-info";
      const t = document.createElement("div"); t.className = "item-title"; t.textContent = ch.title;
      info.append(t);
      const open = document.createElement("button"); open.className = "small-btn"; open.textContent = "열기";
      open.onclick = () => openChannel(ch.channelId, ch.title);
      row.append(img, info, open);
      list.appendChild(row);
    });
    subsLoaded = true;
  } catch (e) {
    list.innerHTML = "";
    const hint = document.createElement("div"); hint.className = "hint"; hint.textContent = e.message;
    list.appendChild(hint);
  }
}

async function handleBulkImport(rawText) {
  const tokens = String(rawText || "").split(/[\s,]+/).map(s => s.trim()).filter(Boolean);
  if (!tokens.length) {
    toast("올바른 YouTube URL을 입력하세요.");
    return;
  }

  let addedCount = 0;
  let firstPlayIndex = -1;
  const pl = activePlaylist();

  for (const token of tokens) {
    const parsed = parseYouTubeUrl(token);
    if (!parsed) continue;
    if (parsed.type === "video") {
      const existingIdx = pl.items.findIndex(v => v.id === parsed.id);
      if (existingIdx === -1) {
        pl.items.push(makeItem(parsed.id));
        if (firstPlayIndex === -1) firstPlayIndex = pl.items.length - 1;
        addedCount++;
      } else if (firstPlayIndex === -1) {
        firstPlayIndex = existingIdx;
      }
    } else if (parsed.type === "playlist") {
      await importPlaylist(parsed.listId);
    }
  }

  if (addedCount > 0) {
    saveState();
    renderItems();
    toast(`${addedCount}개 영상을 추가했습니다.`);
  }
  if (!currentVideoId && firstPlayIndex >= 0) {
    playIndex(firstPlayIndex);
  } else if (addedCount === 0 && firstPlayIndex === -1) {
    toast("추가할 수 있는 유효한 YouTube 링크가 없습니다.");
  }
}

async function importPlaylist(listId) {
  if (!state.apiKey) {
    toast("전체 플레이리스트 가져오기에는 YouTube Data API 키가 필요합니다.");
    window.open(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`, "_blank");
    return;
  }
  try {
    let token = "", count = 0;
    do {
      const params = new URLSearchParams({ part: "snippet", maxResults: "50", playlistId: listId, key: state.apiKey });
      if (token) params.set("pageToken", token);
      const response = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || "API 오류");
      for (const entry of data.items || []) {
        const id = entry.snippet?.resourceId?.videoId;
        if (id && !activePlaylist().items.some(v => v.id === id)) {
          activePlaylist().items.push(makeItem(id, entry.snippet.title));
          count++;
        }
      }
      token = data.nextPageToken || "";
    } while (token);
    saveState();
    renderItems();
    toast(`${count}개 영상을 가져왔습니다.`);
  } catch (error) { toast(`가져오기 실패: ${error.message}`); }
}

if ($("importBtn")) {
  $("importBtn").onclick = async () => {
    await handleBulkImport($("urlInput")?.value || "");
    if ($("urlInput")) $("urlInput").value = "";
  };
}
$("urlInput")?.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("importBtn")?.click(); } });
$("searchBtn").onclick = runSearch;
$("searchInput").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); runSearch(); } });
$("closeBrowseBtn").onclick = () => $("browseSection").classList.add("hidden");
$("loadSubscriptionsBtn").onclick = toggleSubscriptions;

$("playlistSelect").onchange = e => {
  state.activePlaylistId = e.target.value;
  currentIndex = -1;
  currentVideoId = null;
  stopVideo();
  updateNowPlaying(null);
  saveState();
  renderItems();
};

function askName(label, value = "") {
  return new Promise(resolve => {
    const d = $("nameDialog");
    $("nameLabel").textContent = label;
    $("nameInput").value = value;
    d.returnValue = "";
    d.onclose = () => resolve(d.returnValue === "ok" ? $("nameInput").value.trim() : "");
    d.showModal();
    $("nameInput").select();
  });
}
function stopPlayback() {
  currentIndex = -1;
  currentVideoId = null;
  stopVideo();
  updateNowPlaying(null);
}
$("newPlaylistBtn").onclick = async () => {
  const name = await askName("새 재생목록 이름");
  if (!name) return;
  const p = { id: crypto.randomUUID(), name, items: [] };
  state.playlists.push(p);
  state.activePlaylistId = p.id;
  stopPlayback();
  saveState();
  renderAll();
};
$("renamePlaylistBtn").onclick = async () => {
  const id = activePlaylist().id;
  const name = await askName("재생목록 이름 변경", activePlaylist().name);
  const p = state.playlists.find(x => x.id === id);
  if (name && p) { p.name = name; saveState(); renderAll(); }
};
$("deletePlaylistBtn").onclick = () => {
  if (state.playlists.length <= 1) { toast("마지막 플레이리스트는 삭제할 수 없습니다."); return; }
  if (!confirm(`'${activePlaylist().name}' 플레이리스트를 삭제할까요?`)) return;
  state.playlists = state.playlists.filter(p => p.id !== state.activePlaylistId);
  state.activePlaylistId = state.playlists[0].id;
  stopPlayback();
  saveState();
  renderAll();
};

$("gearBtn").onclick = openSettings;
$("settingsBtn").onclick = openSettings;
$("closeSettingsBtn").onclick = closeSettings;

$("volumeBar").oninput = e => {
  state.volume = Number(e.target.value);
  saveState();
  if (ytReady) yt.setVolume(state.volume);
};
$("speedSelect").onchange = e => {
  state.speed = Number(e.target.value) || 1;
  saveState();
  if (ytReady) yt.setPlaybackRate(state.speed);
  toast(`${state.speed}배속`);
};

$("playBtn").onclick = togglePlay;
$("prevBtn").onclick = previousVideo;
$("nextBtn").onclick = () => nextVideo();
$("backBtn").onclick = () => seekBy(-10);
$("forwardBtn").onclick = () => seekBy(10);
$("miniPlay").onclick = togglePlay;
$("miniPrev").onclick = previousVideo;
$("miniNext").onclick = () => nextVideo();
$("miniExpand").onclick = () => document.querySelector("main").scrollTo({ top: 0, behavior: "smooth" });
$("shuffleBtn").onclick = () => { shuffle = !shuffle; updateModeLabels(); };
$("repeatBtn").onclick = () => { repeatMode = repeatMode === 2 ? 0 : 2; updateModeLabels(); };

$("seekBar").addEventListener("input", () => { isSeeking = true; });
$("seekBar").addEventListener("change", e => {
  if (ytReady && playerState.duration > 0) yt.seekTo(playerState.duration * (Number(e.target.value) / 1000), true);
  isSeeking = false;
});
$("openYoutube").onclick = () => { if (currentVideoId) window.open(`https://www.youtube.com/watch?v=${currentVideoId}`, "_blank"); };

if ("mediaSession" in navigator) {
  navigator.mediaSession.setActionHandler("play", () => ytReady && yt.playVideo());
  navigator.mediaSession.setActionHandler("pause", () => ytReady && yt.pauseVideo());
  navigator.mediaSession.setActionHandler("nexttrack", () => nextVideo());
  navigator.mediaSession.setActionHandler("previoustrack", previousVideo);
}

function applyFold() {
  const f = !!state.listFolded;
  $("playlistItems")?.classList.toggle("hidden", f);
  $("playlistHint")?.classList.toggle("hidden", f);
  $("togglePlaylistBtn").textContent = f ? "▸" : "▾";
}
$("togglePlaylistBtn").onclick = () => { state.listFolded = !state.listFolded; saveState(); applyFold(); };

function applyLook() {
  FloatyTheme.apply();
  const idle = localStorage.getItem("floaty-idle");
  document.body.style.setProperty("--idle-img", idle ? `url("${idle}")` : "none");
  $("tvName").textContent = state.tvName || "My TV";
  $("volumeBar").value = state.volume;
  if ($("speedSelect")) $("speedSelect").value = String(state.speed || 1);
  const bg = localStorage.getItem("floaty-bg");
  document.body.style.backgroundImage = bg ? `url("${bg}")` : "";
  applyFold();
}

window.addEventListener("storage", () => {
  state = loadState();
  if (currentVideoId) {
    currentIndex = activePlaylist().items.findIndex(v => v.id === currentVideoId);
    if (currentIndex < 0) stopPlayback(); else updateNowPlaying(activePlaylist().items[currentIndex]);
  }
  applyLook();
  renderAll();
});

delete state.history;
delete state.theme;
saveState();
if (state.googleClientId) loadGis().catch(() => {});
applyLook();
renderAll();
updateModeLabels();
setInterval(pollStatus, 600);
