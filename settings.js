// Ayarlar modülü — Tur 48 (#100), inceleme raporu Aşama 5 / 7.1 ikinci dilim.
// Bildirim/kilit/tema/stok-düşümü tercihlerinin şeması: varsayılanlar, doğrulama
// (normalizeSettings) ve depo okuması. app.js bu tanımları yeniden yapmaz; let settings
// üst düzey tanımdır (global sözcüksel kapsam) — IIFE içinden okunur/yazılır.
// persistSettings ($ ile durum mesajı yazar) app.js'te kalır. Saf modül: DOM'ya dokunmaz.
//
// Yükleme sırası: common.js → settings.js → app.js (index.html, sw.js, test/boot.cjs).

const SETTINGS_STORE = "ilac-takip-settings-v1";
// Bildirim ayarları: menüdeki "Bildirim ayarları" ekranından düzenlenir.
// Varsayılan yazı boyutu "Küçük" (0.9); kullanıcı ayarlardan büyütebilir.
const DEFAULT_SETTINGS = {notificationsEnabled:true, daysBefore:3, dateSource:"actual", sound:true, vibrate:true, notificationPrivacy:false, textScale:0.9, theme:"system",
  lockEnabled:false, lockPin:"", lockMinutes:5, lockFails:0, lockUntil:0, weeklySummary:true, bioId:"", listView:"card",
  // Stok düşümü: "dose" → ilacın ilk hatırlatıcı saati (yoksa stockTime), "fixed" → yalnızca stockTime.
  stockTimeMode:"dose", stockTime:"09:00"};
const LIST_VIEW_OPTIONS = ["card", "compact"];
const STOCK_TIME_MODES = ["dose", "fixed"];
const CLOCK_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DEFAULT_STOCK_MINUTES = 9 * 60; // 09:00 — hatırlatıcı ve özel saat yoksa kullanılır
function clockMinutes(value, fallback = DEFAULT_STOCK_MINUTES) {
  const match = CLOCK_PATTERN.exec(String(value == null ? "" : value).trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : fallback;
}
const THEME_OPTIONS = ["system", "light", "dark"];
const TEXT_SCALE_OPTIONS = [0.9, 1, 1.15, 1.3];
function normalizeSettings(raw) {
  const value = raw && typeof raw === "object" ? raw : {};
  const dateSource = ["actual","prescribed","both"].includes(value.dateSource) ? value.dateSource : DEFAULT_SETTINGS.dateSource;
  const daysBefore = Number.isFinite(Number(value.daysBefore)) ? Math.min(30, Math.max(0, Math.round(Number(value.daysBefore)))) : DEFAULT_SETTINGS.daysBefore;
  const flag = (input, fallback) => input === undefined || input === null ? fallback : Boolean(input);
  const scale = Number(value.textScale);
  const target = Number.isFinite(scale) ? scale : DEFAULT_SETTINGS.textScale;
  const textScale = TEXT_SCALE_OPTIONS.reduce((best, option) => Math.abs(option - target) < Math.abs(best - target) ? option : best, DEFAULT_SETTINGS.textScale);
  return {
    notificationsEnabled: flag(value.notificationsEnabled, DEFAULT_SETTINGS.notificationsEnabled),
    daysBefore,
    dateSource,
    sound: flag(value.sound, DEFAULT_SETTINGS.sound),
    vibrate: flag(value.vibrate, DEFAULT_SETTINGS.vibrate),
    // Tur 46 (#96): "yalnız İlaç zamanı" bildirim gizliliği (rapor Aşama 4).
    notificationPrivacy: flag(value.notificationPrivacy, DEFAULT_SETTINGS.notificationPrivacy),
    textScale,
    theme: THEME_OPTIONS.includes(value.theme) ? value.theme : DEFAULT_SETTINGS.theme,
    lockEnabled: flag(value.lockEnabled, DEFAULT_SETTINGS.lockEnabled),
    lockPin: typeof value.lockPin === "string" ? value.lockPin.slice(0, 32) : DEFAULT_SETTINGS.lockPin,
    // Tur 43 (#90): yanlış PIN deneme sayacı ve kilit beklemesi (cihazda kalıcı).
    lockFails: Number.isFinite(Number(value.lockFails)) ? Math.max(0, Math.min(99, Math.floor(Number(value.lockFails)))) : DEFAULT_SETTINGS.lockFails,
    lockUntil: Number.isFinite(Number(value.lockUntil)) ? Math.max(0, Number(value.lockUntil)) : DEFAULT_SETTINGS.lockUntil,
    lockMinutes: Number.isFinite(Number(value.lockMinutes)) ? Math.min(60, Math.max(0, Math.round(Number(value.lockMinutes)))) : DEFAULT_SETTINGS.lockMinutes,
    weeklySummary: flag(value.weeklySummary, DEFAULT_SETTINGS.weeklySummary),
    listView: LIST_VIEW_OPTIONS.includes(value.listView) ? value.listView : DEFAULT_SETTINGS.listView,
    // WebAuthn kimlik kimliği (base64url); yalnız cihazda saklanır.
    bioId: typeof value.bioId === "string" ? value.bioId.slice(0, 400) : DEFAULT_SETTINGS.bioId,
    stockTimeMode: STOCK_TIME_MODES.includes(value.stockTimeMode) ? value.stockTimeMode : DEFAULT_SETTINGS.stockTimeMode,
    stockTime: CLOCK_PATTERN.test(String(value.stockTime || "")) ? String(value.stockTime) : DEFAULT_SETTINGS.stockTime
  };
}
function readSettings() {
  try { return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_STORE) || "{}")); }
  catch { return {...DEFAULT_SETTINGS}; }
}
let settings = readSettings();
