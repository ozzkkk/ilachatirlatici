// Tur 47 (#98): modül ayrımı + CSS tekilleştirme sözleşmeleri (rapor Aşama 5).
//   7.1 app.js kademeli modüllere bölünür: ilk dilim common.js (saf tarih/saat + metin
//       yardımcıları). app.js tanımları YENIDEN yapmaz, yalnız çağırır.
//   7.2 styles.css üst düzey aynı-seçici tekrarları tekilleştirilir (son blok kazanır;
//       etkin değerler korunur). Bu test aynı tekrarların geri dönmesini engeller.
//
//   npm install && node test/structure-modules.test.cjs
const fs = require("node:fs");
const path = require("node:path");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const read = (...parts) => fs.readFileSync(path.join(__dirname, "..", ...parts), "utf8");
const appJs = read("app.js");
const commonJs = read("common.js");
const settingsJs = read("settings.js");
const themeJs = read("theme.js");
const lockJs = read("lock.js");
const remindersJs = read("reminders.js");
const html = read("index.html");
const sw = read("sw.js");
const boot = read("test/boot.cjs");
const setVersion = read("tools/set-version.mjs");
const buildWeb = read("scripts/build-web.mjs");
const css = read("styles.css");

// ---------------------------------------------------------------------------
// 7.1) common.js ilk modül
// ---------------------------------------------------------------------------
const HELPERS = [
  "const pad2 = value => String(value).padStart(2, \"0\");",
  "function parseDateValue(value) {",
  "function dateKeyFrom(d) {",
  "const fmt = d =>",
  "function dateKey(date) {",
  "function daysUntil(date) {",
  "const timeLabel = date =>",
  "const occurrenceKey = date =>",
  "function parseOccurrenceKey(key) {",
  "const todayKey = () => {",
  "function normalizeImportText(value) {",
  "function normalizeMedicineName(value) {",
  "const isoWeekday = date =>",
  "const daysInMonth = date =>",
  "const startOfDay = date =>",
  "const addDays = (date, days) =>"
];
check("common.js yardımcıları tanımlar", HELPERS.filter(h => commonJs.includes(h)).length, HELPERS.length);
check("app.js tanımları yeniden yapmaz",
  ["function parseDateValue", "function daysUntil", "const fmt =", "const timeLabel =",
   "function normalizeImportText", "function normalizeMedicineName", "function parseOccurrenceKey",
   "const todayKey =", "function dateKey(", "function dateKeyFrom("].filter(d => appJs.includes(d)).length, 0);
check("app.js yardımcıları çağırır", [
  /parseDateValue\(/.test(appJs), /timeLabel\(/.test(appJs), /fmt\(/.test(appJs),
  /normalizeMedicineName\(/.test(appJs), /occurrenceKey\(/.test(appJs)].every(Boolean), true);
check("common.js DOM'ya dokunmaz", /document\.|window\.|localStorage/.test(commonJs), false);
check("common.js yasak anahtar taşımaz", commonJs.includes("ilac-takip-filter-v1"), false);

// ---------------------------------------------------------------------------
// 7.1 dilim 2) settings.js — ayar şeması modülü
// ---------------------------------------------------------------------------
check("settings.js şemayı tanımlar", [
  settingsJs.includes('const SETTINGS_STORE = "ilac-takip-settings-v1";'),
  settingsJs.includes("const DEFAULT_SETTINGS = {"),
  settingsJs.includes("function normalizeSettings(raw) {"),
  settingsJs.includes("function readSettings() {"),
  settingsJs.includes("let settings = readSettings();")].every(Boolean), true);
check("app.js ayar şemasını yeniden tanımlamaz", [
  "const DEFAULT_SETTINGS = {", "function normalizeSettings(raw) {", "function readSettings() {",
  "let settings = readSettings();", 'const SETTINGS_STORE = "ilac-takip-settings-v1";'
].filter(d => appJs.includes(d)).length, 0);
check("settings.js saf kalır (DOM'ya dokunmaz)", /document\.|getElementById|window\./.test(settingsJs), false);
check("persistSettings app.js'te kalır ($ ile durum yazar)",
  /const persistSettings = \(\) => \{/.test(appJs) && /const persistSettings/.test(settingsJs) === false, true);

// ---------------------------------------------------------------------------
// 7.1 dilim 3) theme.js — tema ve liste görünümü modülü
// ---------------------------------------------------------------------------
check("theme.js tema/görünüm işlevlerini tanımlar", [
  themeJs.includes("function preferredDark() {"),
  themeJs.includes("function resolvedTheme("),
  themeJs.includes("function applyListView() {"),
  themeJs.includes("function applyTheme() {")].every(Boolean), true);
check("app.js tema/görünüm işlevlerini yeniden tanımlamaz", [
  "function preferredDark() {", "function resolvedTheme(",
  "function applyListView() {", "function applyTheme() {"
].filter(d => appJs.includes(d)).length, 0);

// ---------------------------------------------------------------------------
// 7.1 dilim 4) lock.js — PIN kripto ve kilitleme politikası modülü
// ---------------------------------------------------------------------------
check("lock.js kripto ve kilitleme yardımcılarını tanımlar", [
  lockJs.includes("const PIN_PBKDF2_ITERATIONS = 100000;"),
  lockJs.includes("function pinHash(pin) {"),
  lockJs.includes("async function pinHashV2(pin, saltHex) {"),
  lockJs.includes("function pinLockRemainingSeconds("),
  lockJs.includes("function pinLockSecondsForFails(fails) {"),
  lockJs.includes("function pinLockedMessage(seconds) {")].every(Boolean), true);
check("app.js PIN kripto/politika tanımlarını yeniden yapmaz", [
  "const PIN_PBKDF2_ITERATIONS = 100000;", "function pinHash(pin) {",
  "async function pinHashV2(pin, saltHex) {", "function pinLockSecondsForFails(fails) {"
].filter(d => appJs.includes(d)).length, 0);

// ---------------------------------------------------------------------------
// 7.1 dilim 5) reminders.js — hatırlatıcı ve alarm şeması modülü
// ---------------------------------------------------------------------------
check("reminders.js sabitleri ve yardımcıları tanımlar", [
  remindersJs.includes('const REMINDER_STORE = "ilac-takip-reminders-v1";'),
  remindersJs.includes("const REMINDER_LOG_LIMIT = 20000;"),
  remindersJs.includes("const REPEAT_LABELS = {"),
  remindersJs.includes("function normalizeReminder(value) {"),
  remindersJs.includes("function readReminders() {")].every(Boolean), true);
check("app.js hatırlatıcı şemasını yeniden tanımlamaz", [
  'const REMINDER_STORE = "ilac-takip-reminders-v1";',
  "function normalizeReminder(value) {", "function readReminders() {"
].filter(d => appJs.includes(d)).length, 0);
check("index.html common.js'i app.js'ten önce yükler",
  html.indexOf('src="./common.js?v=') > -1 && html.indexOf('src="./common.js?v=') < html.indexOf('src="./app.js?v='), true);
check("boot.cjs altı dosyayı sırayla eval eder", /const APP_FILES = \["common.js", "settings.js", "theme.js", "lock.js", "reminders.js", "app.js"\];/.test(boot), true);
check("index.html lock.js ve reminders.js'i doğru sırada yükler",
  html.indexOf('src="./lock.js?v=') > html.indexOf('src="./theme.js?v=') &&
  html.indexOf('src="./reminders.js?v=') > html.indexOf('src="./lock.js?v=') &&
  html.indexOf('src="./reminders.js?v=') < html.indexOf('src="./app.js?v='), true);
check("index.html theme.js'i doğru sırada yükler",
  html.indexOf('src="./theme.js?v=') > html.indexOf('src="./settings.js?v=') && html.indexOf('src="./theme.js?v=') < html.indexOf('src="./app.js?v='), true);
check("index.html settings.js'i doğru sırada yükler",
  html.indexOf('src="./settings.js?v=') > html.indexOf('src="./common.js?v=') && html.indexOf('src="./settings.js?v=') < html.indexOf('src="./app.js?v='), true);
check("sw.js common.js'i önbellekler", /"\.\/common\.js\?v=/.test(sw), true);
check("set-version common.js'i damgalar", [
  /\["index.html", \/common\\\.js\\\?v=\[\^"\]\+\//.test(setVersion),
  /"common\.js\?v=" \+ version/.test(setVersion)].every(Boolean), true);
check("sw.js settings.js'i önbellekler", /"\.\/settings\.js\?v=/.test(sw), true);
check("build:web settings.js'i kopyalar", /"settings.js",/.test(buildWeb), true);
check("set-version settings.js'i damgalar", [
  /\["index.html", \/settings\\\.js\\\?v=\[\^"\]\+\//.test(setVersion),
  /"settings\.js\?v=" \+ version/.test(setVersion)].every(Boolean), true);
check("sw.js theme.js'i önbellekler", /"\.\/theme\.js\?v=/.test(sw), true);
check("build:web theme.js'i kopyalar", /"theme.js",/.test(buildWeb), true);
check("set-version theme.js'i damgalar", [
  /\["index.html", \/theme\\\.js\\\?v=\[\^"\]\+\//.test(setVersion),
  /"theme\.js\?v=" \+ version/.test(setVersion)].every(Boolean), true);
check("sw.js lock.js ve reminders.js'i önbellekler",
  /"\.\/lock\.js\?v=/.test(sw) && /"\.\/reminders\.js\?v=/.test(sw), true);
check("build:web lock.js ve reminders.js'i kopyalar",
  /"lock.js",/.test(buildWeb) && /"reminders.js",/.test(buildWeb), true);
check("set-version lock.js ve reminders.js'i damgalar", [
  /\["index.html", \/lock\\\.js\\\?v=\[\^"\]\+\//.test(setVersion),
  /\["index.html", \/reminders\\\.js\\\?v=\[\^"\]\+\//.test(setVersion)].every(Boolean), true);
check("build:web common.js'i kopyalar", /"common.js",/.test(buildWeb), true);

// ---------------------------------------------------------------------------
// 7.2) CSS tekilleştirme — üst düzey aynı-seçici tekrarlar geri dönmez
// ---------------------------------------------------------------------------
function topLevelRuleBlocks(text) {
  // Tek geçişli durum makinesi: yorumlar ve dize içerikleri yürüyüş sırasında atlanır.
  const blocks = [];
  let depth = 0, ruleStart = 0, bodyStart = -1;
  const stack = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === "/" && text[i + 1] === "*") {
      const j = text.indexOf("*/", i + 2);
      i = j < 0 ? n : j + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && text[j] !== c) { if (text[j] === "\\") j++; j++; }
      i = j + 1;
      continue;
    }
    if (c === "{") {
      if (depth === 0) {
        const raw = text.slice(ruleStart, i).replace(/\/\*[\s\S]*?\*\//g, " ");
        const sel = raw.replace(/\s+/g, " ").trim();
        stack.push([sel.startsWith("@") ? "at" : "rule", sel, ruleStart]);
        depth++;
        if (!sel.startsWith("@")) bodyStart = i + 1;
        i++;
        continue;
      }
      depth++;
      i++;
      continue;
    }
    if (c === "}") {
      depth--;
      if (depth === 0) {
        const [kind, sel, start] = stack.pop();
        if (kind === "rule") blocks.push([sel, text.slice(bodyStart, i), start, i + 1]);
        ruleStart = i + 1;
      }
      i++;
      continue;
    }
    i++;
  }
  return blocks;
}
const blocks = topLevelRuleBlocks(css);
const counts = {};
for (const [sel, body] of blocks) {
  if (body.includes("{") || body.includes("@") || !body.trim()) continue;
  counts[sel] = (counts[sel] || 0) + 1;
}
const dups = Object.entries(counts).filter(([, n]) => n > 1);
check("üst düzey aynı-seçici tekrar kalmadı", dups, []);
check("raporun seçicileri tek blokta", [".medicine-title", ".topbar", ".medicine-row", ".section-title h1",
  ".side-menu", "footer", ".hint", "body"].map(sel => counts[sel] || 0), [1, 1, 1, 1, 1, 1, 1, 1]);
check("etkin değerler korundu (swipe)", /\.medicine-row\{[^}]*touch-action:pan-y/.test(css), true);
check("etkin değerler korundu (çekmece genişliği)", /\.side-menu\{[^}]*width:min\(86vw,330px\)/.test(css), true);

// ---------------------------------------------------------------------------
// 7.2 dilim 2) eski tasarım kalıntısı (ölü) sınıflar geri dönmez
// ---------------------------------------------------------------------------
const DEAD_CLASSES = ["medicine-day", "medicine-full-name", "menu-caret", "menu-upload",
  "stock-actions", "toolbar", "toolbar-actions", "topbar-button", "topbar-menu"];
check("ölü sınıf seçicileri styles.css'te yok", DEAD_CLASSES.filter(name => new RegExp("\\." + name + "[{,:.\\s]").test(css)), []);

const failed = results.filter(ok => !ok).length;
console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
process.exit(failed ? 1 : 0);
