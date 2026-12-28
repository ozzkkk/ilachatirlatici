// Tema ve liste görünümü modülü — Tur 49, inceleme raporu Aşama 5 / 7.1 üçüncü dilim.
// İşletim sistemi renk şemasını izler, data-theme / colorScheme / theme-color meta ve
// data-list-view özelliklerini uygular. settings.js sonrasında, app.js öncesinde yüklenir.
//
// Yükleme sırası: common.js → settings.js → theme.js → app.js (index.html, sw.js, test/boot.cjs).

// Tema: "system" işletim sistemi tercihini izler, aksi hâlde sabit açık/koyu.
function preferredDark() {
  try { return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches); }
  catch { return false; }
}
function resolvedTheme(theme = settings.theme) {
  if (theme === "dark") return "dark";
  if (theme === "light") return "light";
  return preferredDark() ? "dark" : "light";
}
// Liste görünümü: kart (geniş) ya da kompakt (kalan gün halkası).
function applyListView() {
  const value = LIST_VIEW_OPTIONS.includes(settings.listView) ? settings.listView : "card";
  document.documentElement.dataset.listView = value;
  return value;
}
function applyTheme() {
  const theme = resolvedTheme();
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#12161a" : "#f5f6f8");
}
try {
  const scheme = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  if (scheme) {
    const onChange = () => { if (settings.theme === "system") applyTheme(); };
    if (typeof scheme.addEventListener === "function") scheme.addEventListener("change", onChange);
    else if (typeof scheme.addListener === "function") scheme.addListener(onChange);
  }
} catch (error) { console.warn("Tema dinleyicisi kurulamadı:", error); }
applyTheme();
applyListView();
