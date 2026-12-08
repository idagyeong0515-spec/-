// 색상 테마 공식: 고른 색 1개 → 버튼/배경/글자 등 모든 UI 색상을 자동 계산
// 규칙: 색상(Hue)과 채도는 고른 색에서 가져오고, 밝기는 역할별로 고정한다.
(function () {
  const KEY = "floaty-theme";
  const PALETTE = [
    { name: "핑크 (기본)", hex: "#ee7fb0", isDefault: true },
    { name: "빨강", hex: "#f2777a" },
    { name: "주황", hex: "#f5a05c" },
    { name: "노랑", hex: "#f2cb4e" },
    { name: "초록", hex: "#6fcf8a" },
    { name: "하늘", hex: "#5bc4ef" },
    { name: "파랑", hex: "#7a8cf0" },
    { name: "보라", hex: "#b080f0" }
  ];

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    let h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return [h, s * 100, l * 100];
  }

  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = clamp(s, 0, 100) / 100;
    l = clamp(l, 0, 100) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return "#" + [r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("");
  }

  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map(v => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrast(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // 배경 대비가 부족하면 읽을 수 있을 때까지 어둡게
  function inkOn(h, s, l, bg, min) {
    let L = l;
    while (L > 10 && contrast(hslToHex(h, s, L), bg) < min) L -= 2;
    return hslToHex(h, s, L);
  }

  function heartThumb(fill, stroke) {
    return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 21C5 16 2 12.500 2 8.500 2 5.500 4.300 3.500 7 3.500c2 0 3.800 1.100 5 3 1.200-1.900 3-3 5-3 2.700 0 5 2 5 5 0 4-3 7.500-10 12.500z' fill='%23${fill.slice(1)}' stroke='%23${stroke.slice(1)}' stroke-width='1.800'/%3E%3C/svg%3E")`;
  }

  // 고른 색(hex) → CSS 변수 묶음
  function derive(hex) {
    const rgb = hexToRgb(hex);
    if (!rgb) return null;
    const [h, S] = rgbToHsl(rgb);
    const sA = S < 12 ? 10 : clamp(S, 45, 100); // 회색 계열은 채도를 낮게 유지
    const k = sA / 77;                            // 기본 핑크(채도 77)를 기준 1.0으로 환산
    const sat = v => clamp(v * k, 0, 100);
    const H = (offset, s, l) => hslToHex(h + offset, s, l);

    const panelSolid = H(-10, sat(100), 99);
    const primBot = H(0, sat(80), 67);
    const thumbFill = H(1, sat(100), 72);
    const thumbStroke = H(-5, sat(23), 41);

    return {
      "--accent": H(0, sA, 72),                              // 포인트 색
      "--ink": inkOn(h, sA, 72, panelSolid, 2.4),            // 작은 영문 라벨 (대비 확보)
      "--line": H(-6, sat(16), 47),                          // 테두리
      "--panel": panelSolid + "ee",                          // 카드 배경
      "--panel-solid": panelSolid,
      "--panel2": H(-6, sat(68), 95),                        // 목록/입력창 배경
      "--text": H(-16, sat(17), 27),                         // 본문 글자
      "--muted": H(-18, sat(11), 50),                        // 보조 글자
      "--bg1": H(-4, sat(76), 93),                           // 전체 배경 그라데이션 3색
      "--bg2": H(-76, sat(77), 93),
      "--bg3": H(-123, sat(79), 92),
      "--brand": inkOn(h - 2, sat(52), 56, panelSolid, 3.5), // 상단 제목
      "--btn-bot": H(-2, sat(100), 95),                      // 일반 버튼
      "--btn-text": H(-10, sat(26), 38),                     // 버튼 글자
      "--prim-top": H(0, sat(100), 81),                      // 강조 버튼
      "--prim-bot": primBot,
      "--play-top": H(1, sat(100), 85),                      // 재생 버튼
      "--play-bot": H(0, sat(86), 70),
      "--on-accent": contrast("#ffffff", primBot) >= 2.4 ? "#ffffff" : H(-16, 40, 20), // 강조 버튼 글자
      "--slider": H(-1, sat(81), 84),                        // 슬라이더 바
      "--focus": H(-83, 68, 69),                             // 키보드 포커스 테두리
      "--thumb": heartThumb(thumbFill, thumbStroke)          // 슬라이더 하트
    };
  }

  const VAR_NAMES = Object.keys(derive("#ee7fb0"));

  const get = () => localStorage.getItem(KEY) || "";

  function apply() {
    const body = document.body;
    if (!body) return;
    const vars = derive(get() || "#ee7fb0");
    for (const name of VAR_NAMES) body.style.removeProperty(name); // 기본 색상(CSS)으로 복귀
    if (vars) for (const [name, value] of Object.entries(vars)) body.style.setProperty(name, value);
  }

  function set(hex) {
    if (!hexToRgb(hex)) return false;
    localStorage.setItem(KEY, String(hex).toLowerCase());
    apply();
    return true;
  }

  function reset() {
    localStorage.removeItem(KEY);
    apply();
  }

  window.FloatyTheme = { PALETTE, derive, apply, set, reset, get, contrast };
})();
