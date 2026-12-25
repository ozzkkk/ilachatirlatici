(() => {
"use strict";
const $ = id => document.getElementById(id);

const STORE = "ilac-hatirlatici-v1";
const ALERT_STORE = "ilac-hatirlatici-alerts-v1";
const SETTINGS_STORE = "ilac-takip-settings-v1";
// Bildirim ayarları: menüdeki "Bildirim ayarları" ekranından düzenlenir.
// Varsayılan yazı boyutu "Küçük" (0.9); kullanıcı ayarlardan büyütebilir.
const DEFAULT_SETTINGS = {notificationsEnabled:true, daysBefore:3, dateSource:"actual", sound:true, vibrate:true, textScale:0.9, webImages:true, theme:"system",
  lockEnabled:false, lockPin:"", lockMinutes:5, weeklySummary:true, bioId:"", listView:"card",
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
    textScale,
    webImages: flag(value.webImages, DEFAULT_SETTINGS.webImages),
    theme: THEME_OPTIONS.includes(value.theme) ? value.theme : DEFAULT_SETTINGS.theme,
    lockEnabled: flag(value.lockEnabled, DEFAULT_SETTINGS.lockEnabled),
    lockPin: typeof value.lockPin === "string" ? value.lockPin.slice(0, 32) : DEFAULT_SETTINGS.lockPin,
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
const persistSettings = () => {
  try { localStorage.setItem(SETTINGS_STORE, JSON.stringify(settings)); }
  catch (error) { $("status").textContent = "Bildirim ayarları kaydedilemedi: " + (error.message || error); }
};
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
// ---- Uygulama kilidi (PIN) --------------------------------------------
// PIN düz metin olarak saklanmaz; cihaz içi iki turlu özet tutulur
// (amaç: localStorage'daki değeri okuyup doğrudan kullanmayı zorlaştırmak).
function pinHash(pin) {
  const text = "ilac-takip|" + String(pin || "");
  let h1 = 5381, h2 = 52711;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = ((h1 * 33) ^ code) >>> 0;
    h2 = ((h2 * 31) + code) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}
function lockIsSet() { return Boolean(settings.lockEnabled && settings.lockPin); }
function lockScreenVisible() {
  const node = $("lockScreen");
  return Boolean(node && !node.classList.contains("hidden"));
}
function showLockScreen() {
  if (!lockIsSet()) return false;
  const node = $("lockScreen");
  if (!node) return false;
  node.classList.remove("hidden");
  updateBiometricUi();
  $("lockInput").value = "";
  $("lockError").textContent = "";
  try { $("lockInput").focus(); } catch (error) { /* odak zorunlu değil */ }
  return true;
}
function hideLockScreen() {
  const node = $("lockScreen");
  if (node) node.classList.add("hidden");
  $("lockInput").value = "";
}
function unlockWithPin() {
  if (!lockIsSet()) { hideLockScreen(); return true; }
  const pin = String($("lockInput").value || "").trim();
  if (!pin) { $("lockError").textContent = "PIN girin."; return false; }
  if (pinHash(pin) !== settings.lockPin) {
    $("lockError").textContent = "PIN hatalı, tekrar deneyin.";
    $("lockInput").value = "";
    return false;
  }
  hideLockScreen();
  $("status").textContent = "Kilit açıldı.";
  return true;
}
function saveLockPin() {
  const pin = String($("pinNew").value || "").trim();
  const repeat = String($("pinRepeat").value || "").trim();
  if (!/^\d{4,6}$/.test(pin)) { $("pinError").textContent = "PIN 4–6 haneli rakam olmalı."; return false; }
  if (pin !== repeat) { $("pinError").textContent = "PIN’ler eşleşmiyor."; return false; }
  settings = {...settings, lockPin: pinHash(pin), lockEnabled: true};
  persistSettings();
  renderSettingsDialog();
  $("pinError").textContent = "";
  $("pinNew").value = "";
  $("pinRepeat").value = "";
  $("pinDialog").close();
  $("status").textContent = "Uygulama kilidi açıldı (PIN kaydedildi).";
  return true;
}
function disableLock() {
  // Kilit kapanınca cihaza bağlı biyometri kimliği de silinir (PIN'siz biyometri anlamsız).
  settings = {...settings, lockEnabled: false, lockPin: "", bioId: ""};
  persistSettings();
  renderSettingsDialog();
  hideLockScreen();
  $("status").textContent = "Uygulama kilidi kapatıldı.";
}
// ---- Biyometrik kilit (WebAuthn platform doğrulayıcı) -------------------
// PIN her zaman yedek yoldur; biyometri yalnızca ek kolaylık sağlar.
function base64UrlFromBytes(bytes) {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function bytesFromBase64Url(value) {
  const text = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = text + "=".repeat((4 - text.length % 4) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}
function bioSupported() {
  return Boolean(window.PublicKeyCredential && navigator.credentials
    && typeof navigator.credentials.create === "function" && typeof navigator.credentials.get === "function"
    && window.crypto && typeof window.crypto.getRandomValues === "function");
}
function bioEnabled() { return Boolean(settings.bioId && bioSupported()); }
function updateBiometricUi() {
  const state = $("biometricState");
  const lockButton = $("lockBiometric");
  if (lockButton) lockButton.classList.toggle("hidden", !(bioEnabled() && lockIsSet()));
  if (!state) return;
  if (!bioSupported()) state.textContent = "Bu cihaz/tarayıcı biyometrik doğrulamayı desteklemiyor.";
  else if (!settings.bioId) state.textContent = "Parmak izi/yüz ile açma kapalı. PIN zorunlu kalır.";
  else state.textContent = "Parmak izi/yüz ile açma açık; PIN yedek olarak çalışır.";
  if ($("setupBiometric")) $("setupBiometric").disabled = !bioSupported();
  if ($("clearBiometric")) $("clearBiometric").disabled = !settings.bioId;
}
async function setupBiometric() {
  if (!bioSupported()) { $("status").textContent = "Bu cihaz biyometrik doğrulamayı desteklemiyor."; return false; }
  if (!lockIsSet()) {
    $("status").textContent = "Önce uygulama kilidi için bir PIN belirleyin.";
    return false;
  }
  try {
    const credential = await navigator.credentials.create({publicKey: {
      challenge: window.crypto.getRandomValues(new Uint8Array(32)),
      rp: {name: "İlaç Takip", id: location.hostname || "localhost"},
      user: {
        id: window.crypto.getRandomValues(new Uint8Array(16)),
        name: "ilac-takip",
        displayName: "İlaç Takip"
      },
      pubKeyCredParams: [{type: "public-key", alg: -7}, {type: "public-key", alg: -257}],
      authenticatorSelection: {authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred"},
      timeout: 60000,
      attestation: "none"
    }});
    if (!credential || !credential.rawId) throw new Error("Doğrulayıcı yanıt vermedi.");
    settings = {...settings, bioId: base64UrlFromBytes(new Uint8Array(credential.rawId))};
    persistSettings();
    updateBiometricUi();
    $("status").textContent = "Parmak izi / yüz ile açma etkinleştirildi.";
    return true;
  } catch (error) {
    console.warn("Biyometrik kayıt yapılamadı:", error);
    $("status").textContent = "Biyometrik kayıt yapılamadı: " + describeBioError(error);
    return false;
  }
}
function clearBiometric() {
  settings = {...settings, bioId: ""};
  persistSettings();
  updateBiometricUi();
  $("status").textContent = "Parmak izi / yüz ile açma kaldırıldı.";
}
function describeBioError(error) {
  const name = error && error.name ? String(error.name) : "";
  if (name === "NotAllowedError") return "izin verilmedi veya zaman aşımı.";
  if (name === "SecurityError") return "güvenli bağlantı (https) gerekir.";
  if (name === "InvalidStateError") return "bu cihazda zaten tanımlı.";
  return (error && error.message) || "bilinmeyen hata.";
}
async function unlockWithBiometric() {
  if (!bioEnabled()) return false;
  const errorNode = $("lockError");
  try {
    const assertion = await navigator.credentials.get({publicKey: {
      challenge: window.crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{type: "public-key", id: bytesFromBase64Url(settings.bioId)}],
      userVerification: "required",
      timeout: 60000
    }});
    if (!assertion) throw new Error("Doğrulama yanıtı alınamadı.");
    hideLockScreen();
    $("status").textContent = "Kilit parmak izi / yüz ile açıldı.";
    return true;
  } catch (error) {
    console.warn("Biyometrik doğrulama başarısız:", error);
    if (errorNode) errorNode.textContent = "Biyometrik doğrulama yapılamadı; PIN ile açın.";
    return false;
  }
}
function applyTextScale() {
  const scale = String(settings.textScale || DEFAULT_SETTINGS.textScale);
  document.documentElement.style.setProperty("--text-scale", scale);
  document.documentElement.setAttribute("data-text-scale", scale);
}
const dateSourceLabel = source => source === "prescribed" ? "doz bitiş tarihi" : source === "both" ? "doz bitişi ve mevcut doz bitişi" : "mevcut doz bitişi";
// Ayar seçimine göre bir ilaç için hangi tarih(ler) bildirim üretir.
function notificationTargets(m) {
  const targets = [];
  const actual = actualEnd(m), prescribed = parseDateValue(m.prescribedEndDate);
  if ((settings.dateSource === "actual" || settings.dateSource === "both") && actual) targets.push({kind:"actual", date:actual});
  if ((settings.dateSource === "prescribed" || settings.dateSource === "both") && prescribed) targets.push({kind:"prescribed", date:prescribed});
  return targets;
}
// Tek sürüm kaynağı: version.json (node tools/set-version.mjs <sürüm> ile güncellenir).
// Bu değer hem service worker kayıt adresini hem de güncelleme bildirimini besler.
const APP_BUILD = "2026.12.25.24";
const APP_BUILD_KEY = "ilac-takip-app-build-v1";
const DAY_MS = 86400000;
let notificationRegistration = null;
let medicines = [];
let pending = [];
let pendingSkippedDuplicates = 0;
let editingId = null;
let showingArchive = false;
let selectedIds = new Set();
let currentPage = 1;
// Sıralama ve filtre tercihi cihazda saklanır; açılışta son seçim geri gelir.
const SORT_STORE = "ilac-takip-sort-v1";
const FILTER_STORE = "ilac-takip-filter-v1";
const SORT_KEYS = ["actualEnd", "prescriptionDate", "prescribedEndDate", ""];
const FILTER_KEYS = ["all", "urgent", "soon", "expired"];
function readStoredChoice(key, allowed, fallback) {
  try {
    const value = localStorage.getItem(key);
    return allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}
function writeStoredChoice(key, value) {
  try { localStorage.setItem(key, value); } catch { /* depo kapalıysa oturumluk kalır */ }
}
// Açılışta varsayılan sıralama: mevcut doz bitiş tarihi (en yakın önce).
let sortKey = readStoredChoice(SORT_STORE, SORT_KEYS, "actualEnd");
// Arama: liste yalnızca adı eşleşen ilaçları gösterir (oturum boyunca).
let searchQuery = "";
let expandedMedicineId = null;
const PAGE_SIZE = 10;
const todayKey = () => {
  const d=new Date();
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
};
function parseDateValue(value) {
  if(value instanceof Date&&!Number.isNaN(value.getTime()))return new Date(value.getFullYear(),value.getMonth(),value.getDate());
  const s=String(value??"").trim();
  let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/),y,mo,day;
  if(m){y=+m[1];mo=+m[2];day=+m[3];}
  else {m=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);if(!m)return null;day=+m[1];mo=+m[2];y=+m[3];}
  const d=new Date(y,mo-1,day);
  return d.getFullYear()===y&&d.getMonth()===mo-1&&d.getDate()===day?d:null;
}
function dateKeyFrom(d) {return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
const fmt = d => d ? [String(d.getDate()).padStart(2,"0"),String(d.getMonth()+1).padStart(2,"0"),d.getFullYear()].join(".") : "—";
const normalizeMedicine = m => ({
  ...m,id:m.id||(crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())),
  name:String(m.name||"").trim(),prescriptionDate:String(m.prescriptionDate||""),
  prescribedEndDate:String(m.prescribedEndDate||""),
  stock:Number.isFinite(Number(m.stock))?Math.max(0,Number(m.stock)):0,
  dailyUse:Number.isFinite(Number(m.dailyUse))?Math.max(0,Number(m.dailyUse)):0,
  stockUpdatedAt:parseDateValue(m.stockUpdatedAt)?dateKeyFrom(parseDateValue(m.stockUpdatedAt)):todayKey(),
  archived:Boolean(m.archived)
});
let storedMedicines=[];
try { storedMedicines=JSON.parse(localStorage.getItem(STORE)||"[]"); }
catch { storedMedicines=[]; }
medicines=Array.isArray(storedMedicines)?storedMedicines.filter(m=>m&&typeof m==="object").map(normalizeMedicine):[];
if(medicines.length) {
  try { localStorage.setItem(STORE,JSON.stringify(medicines)); }
  catch(error) { console.warn("Eski ilaç kayıtları güncellenemedi:",error); }
}
const save=()=>{
  try {localStorage.setItem(STORE,JSON.stringify(medicines));pushSnapshot(medicines);}
  catch(error){$("status").textContent="Kayıt tarayıcıya yazılamadı: "+(error.message||error);}
  render();checkMedicineAlerts();setupNotificationPermissionPrompt();syncNativeNotifications();
};
const BACKUP_FORMAT = "ilac-takip-backup";
// sürüm 1: yalnız ilaç listesi · sürüm 2: + hatırlatıcılar, doz geçmişi, doz notları, tercihler
const BACKUP_VERSION = 2;
const BACKUP_READABLE_VERSIONS = [1, 2];
// Yedeğe giren tercihler: kilit PIN'i ve biyometri kimliği cihaza bağlıdır, dışa aktarılmaz.
function backupPreferences() {
  const {lockPin, bioId, lockEnabled, lockMinutes, ...safe} = settings;
  return safe;
}
function backupHistoryLimits() {
  return {logKeys: 20000, noteKeys: 5000, reminders: 5000};
}
function buildBackupPayload() {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: "İlaç Takip",
    exportedAt: new Date().toISOString(),
    medicines: medicines.map(m => ({...m})),
    reminders: reminders.map(item => ({...item})),
    doseLog: readReminderLog(),
    doseNotes: readDoseNotes(),
    preferences: backupPreferences(),
    view: {sortKey, statusFilter}
  };
}
function downloadBackup() {
  try {
    const payload = buildBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type:"application/json;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ilac-takip-yedek-" + todayKey() + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    const parts = [medicines.length + " ilaç kaydı"];
    if (payload.reminders.length) parts.push(payload.reminders.length + " hatırlatıcı");
    if (Object.keys(payload.doseLog).length) parts.push(Object.keys(payload.doseLog).length + " doz kaydı");
    if (Object.keys(payload.doseNotes).length) parts.push(Object.keys(payload.doseNotes).length + " not");
    parts.push("tercihler");
    $("status").textContent = parts.join(", ") + " yedek dosyasına aktarıldı. Fotoğraflar yedeğe dahil değildir.";
  } catch(error) {
    $("status").textContent = "Yedek oluşturulamadı: " + (error.message || error);
  }
}
function validateBackup(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Yedek dosyasının biçimi geçersiz.");
  if (data.format !== BACKUP_FORMAT || !BACKUP_READABLE_VERSIONS.includes(data.version)) {
    throw new Error("Bu dosya desteklenen İlaç Takip yedek biçiminde değil.");
  }
  if (!Array.isArray(data.medicines)) throw new Error("Yedek dosyasında ilaç listesi bulunamadı.");
  if (data.medicines.length > 10000) throw new Error("Yedek dosyasında izin verilenden fazla kayıt var.");
  const ids = new Set();
  const restored = data.medicines.map((m, index) => {
    if (!m || typeof m !== "object" || Array.isArray(m)) throw new Error((index+1) + ". kayıt geçersiz.");
    if (typeof m.name !== "string" || !m.name.trim()) throw new Error((index+1) + ". kaydın ilaç adı eksik.");
    if (m.id != null && (typeof m.id !== "string" || !m.id.trim())) throw new Error((index+1) + ". kaydın kimliği geçersiz.");
    const id = m.id || "backup-" + index;
    if (ids.has(id)) throw new Error("Yedekte yinelenen kayıt kimliği bulundu: " + id);
    ids.add(id);
    for (const field of ["stock","dailyUse"]) {
      if (m[field] != null && (!Number.isFinite(Number(m[field])) || Number(m[field]) < 0)) {
        throw new Error((index+1) + ". kaydın " + field + " değeri geçersiz.");
      }
    }
    return normalizeMedicine({...m, id});
  });
  return restored;
}
// Yedekteki ek bölümler (sürüm 2): yalnızca bilinen alanlar ve sınırlı sayıda kabul edilir.
function validateBackupExtras(data) {
  const limits = backupHistoryLimits();
  const extras = {reminders: null, doseLog: null, doseNotes: null, preferences: null, view: null};
  if (data.version < 2) return extras;
  const isObject = value => value && typeof value === "object" && !Array.isArray(value);
  if (data.reminders != null) {
    if (!Array.isArray(data.reminders) || data.reminders.length > limits.reminders) {
      throw new Error("Yedekteki hatırlatıcı listesi geçersiz.");
    }
    extras.reminders = data.reminders.map(item => normalizeReminder(item)).filter(item => item.kind === "appointment" || item.medicineId || item.title);
  }
  if (data.doseLog != null) {
    if (!isObject(data.doseLog)) throw new Error("Yedekteki doz geçmişi geçersiz.");
    const entries = Object.entries(data.doseLog);
    if (entries.length > limits.logKeys) throw new Error("Yedekteki doz geçmişi çok büyük.");
    extras.doseLog = {};
    for (const [key, entry] of entries) {
      if (!isObject(entry) || !Object.prototype.hasOwnProperty.call(HISTORY_STATE_LABELS, entry.state)) continue;
      extras.doseLog[key] = {...entry, state: entry.state};
    }
  }
  if (data.doseNotes != null) {
    if (!isObject(data.doseNotes)) throw new Error("Yedekteki doz notları geçersiz.");
    const entries = Object.entries(data.doseNotes);
    if (entries.length > limits.noteKeys) throw new Error("Yedekteki doz notları çok büyük.");
    extras.doseNotes = {};
    for (const [key, note] of entries) {
      if (!isObject(note)) continue;
      extras.doseNotes[key] = {
        note: String(note.note || "").slice(0, 280),
        reason: Object.prototype.hasOwnProperty.call(DOSE_REASON_LABELS, note.reason) ? note.reason : "",
        at: String(note.at || "")
      };
    }
  }
  if (data.preferences != null) {
    if (!isObject(data.preferences)) throw new Error("Yedekteki tercihler geçersiz.");
    // Kilit ve biyometri alanları hiçbir zaman yedekten geri yüklenmez.
    const {lockPin, bioId, lockEnabled, lockMinutes, ...safe} = data.preferences;
    extras.preferences = normalizeSettings({...settings, ...safe, lockPin: settings.lockPin, lockEnabled: settings.lockEnabled, lockMinutes: settings.lockMinutes, bioId: settings.bioId});
  }
  if (isObject(data.view)) {
    extras.view = {
      sortKey: SORT_KEYS.includes(data.view.sortKey) ? data.view.sortKey : null,
      statusFilter: FILTER_KEYS.includes(data.view.statusFilter) ? data.view.statusFilter : null
    };
  }
  return extras;
}
async function restoreBackupFile(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    $("status").textContent = "Yedek dosyası 10 MB sınırını aşıyor.";
    return;
  }
  try {
    const data = JSON.parse(await file.text());
    const restored = validateBackup(data);
    const extras = validateBackupExtras(data);
    const extrasParts = [];
    if (extras.reminders) extrasParts.push(extras.reminders.length + " hatırlatıcı");
    if (extras.doseLog) extrasParts.push(Object.keys(extras.doseLog).length + " doz kaydı");
    if (extras.doseNotes) extrasParts.push(Object.keys(extras.doseNotes).length + " doz notu");
    const accepted = window.confirm(
      restored.length + " ilaç kaydı" + (extrasParts.length ? " (" + extrasParts.join(", ") + ")" : "") +
      " yedekten yüklenecek. Mevcut listedeki " + medicines.length +
      " kayıt bu yedekle değiştirilecek. Devam edilsin mi?"
    );
    if (!accepted) return;
    const serialized = JSON.stringify(restored);
    // Persist first; keep the in-memory list untouched if browser storage rejects the write.
    localStorage.setItem(STORE, serialized);
    medicines = restored;
    try { localStorage.removeItem(ALERT_STORE); } catch {}
    // Ek bölümler: yedekte varsa yazılır, yoksa cihazdaki kayıtlar korunur (sürüm 1 uyumu).
    if (extras.reminders) writeReminders(extras.reminders);
    if (extras.doseLog) writeReminderLog(extras.doseLog);
    if (extras.doseNotes) writeDoseNotes(extras.doseNotes);
    if (extras.preferences) {
      settings = {...settings, ...extras.preferences};
      persistSettings();
      applyTextScale();
      applyTheme();
    }
    if (extras.view && extras.view.sortKey !== null) {
      sortKey = extras.view.sortKey;
      writeStoredChoice(SORT_STORE, sortKey);
    }
    if (extras.view && extras.view.statusFilter !== null) {
      statusFilter = extras.view.statusFilter;
      writeStoredChoice(FILTER_STORE, statusFilter);
      applyStatusFilterChips();
    }
    selectedIds.clear();
    currentPage = 1;
    showingArchive = false;
    renderSettingsDialog();
    render();
    checkMedicineAlerts();
    syncNativeNotifications(true);
    $("status").textContent = restored.length + " ilaç kaydı" + (extrasParts.length ? " ve " + extrasParts.join(", ") : "")
      + " yedekten geri yüklendi.";
  } catch(error) {
    $("status").textContent = "Yedek geri yüklenemedi: " + (error.message || error);
  } finally {
    $("backupFileInput").value = "";
  }
}
// ---- Yerel yedek geçmişi -------------------------------------------------
// Veriler yalnızca bu cihazda tutulur: her değişiklikte son SNAPSHOT_LIMIT kopya
// localStorage'a yazılır. Bulut/senkron yoktur; APK (WebView) içinde de dosya indirmeye
// gerek kalmadan geri dönüş imkânı verir.
const SNAPSHOT_STORE = "ilac-takip-snapshots-v1";
const SNAPSHOT_LIMIT = 10;
function snapshotSignature(records) {
  return JSON.stringify(records.map(m => [m.id,m.name,m.prescriptionDate,m.prescribedEndDate,m.stock,m.dailyUse,m.stockUpdatedAt,Boolean(m.archived)]));
}
function readSnapshots() {
  try {
    const value = JSON.parse(localStorage.getItem(SNAPSHOT_STORE) || "[]");
    return Array.isArray(value) ? value.filter(item => item && typeof item.at === "string" && Array.isArray(item.medicines)) : [];
  } catch { return []; }
}
function writeSnapshots(list) {
  try { localStorage.setItem(SNAPSHOT_STORE, JSON.stringify(list)); return true; }
  catch (error) { console.warn("Yedek geçmişi yazılamadı:", error); return false; }
}
function pushSnapshot(records) {
  const snapshots = readSnapshots();
  const latest = snapshots[snapshots.length - 1];
  // Aynı içerik tekrar tekrar kaydedilmesin.
  if (latest && snapshotSignature(latest.medicines) === snapshotSignature(records)) return false;
  snapshots.push({ at: new Date().toISOString(), medicines: records.map(m => ({...m})) });
  while (snapshots.length > SNAPSHOT_LIMIT) snapshots.shift();
  // Depolama kotası dolarsa en eski kopyalardan vazgeçip tekrar dene.
  while (snapshots.length > 1 && !writeSnapshots(snapshots)) snapshots.shift();
  writeSnapshots(snapshots);
  if ($("snapshotDialog")?.open) renderSnapshots();
  return true;
}
const fmtSnapshotWhen = at => {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "—";
  return fmt(d) + " " + d.toLocaleTimeString("tr-TR", {hour:"2-digit", minute:"2-digit"});
};
function renderSnapshots() {
  const list = $("snapshotList");
  if (!list) return;
  list.innerHTML = "";
  const snapshots = readSnapshots().reverse();
  if (!snapshots.length) {
    list.innerHTML = '<p class="hint">Henüz otomatik yedek yok. Liste her değiştiğinde bu cihazda son ' + SNAPSHOT_LIMIT + ' kopya saklanır.</p>';
    return;
  }
  for (const snapshot of snapshots) {
    const row = document.createElement("div"); row.className = "snapshot-row";
    const label = document.createElement("div");
    const when = document.createElement("strong"); when.textContent = fmtSnapshotWhen(snapshot.at);
    const count = document.createElement("span"); count.className = "hint"; count.textContent = snapshot.medicines.length + " ilaç";
    label.append(when, count);
    const button = document.createElement("button"); button.type = "button"; button.className = "secondary"; button.textContent = "Geri yükle";
    button.addEventListener("click", () => restoreSnapshot(snapshot));
    row.append(label, button);
    list.append(row);
  }
}
function restoreSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.medicines)) return;
  if (!window.confirm(fmtSnapshotWhen(snapshot.at) + " tarihli yedek (" + snapshot.medicines.length + " ilaç) geri yüklensin mi? Mevcut liste bu yedekle değiştirilecek.")) return;
  // Geri alma şansı kalsın diye mevcut durum da geçmişe eklenir.
  pushSnapshot(medicines);
  const restored = snapshot.medicines.filter(m => m && typeof m === "object").map(normalizeMedicine);
  try { localStorage.setItem(STORE, JSON.stringify(restored)); }
  catch (error) { $("status").textContent = "Yedek geri yüklenemedi: " + (error.message || error); return; }
  medicines = restored;
  try { localStorage.removeItem(ALERT_STORE); } catch {}
  selectedIds.clear(); currentPage = 1; showingArchive = false;
  render(); checkMedicineAlerts(); renderSnapshots(); syncNativeNotifications();
  $("status").textContent = restored.length + " ilaç kaydı " + fmtSnapshotWhen(snapshot.at) + " tarihli yedekten geri yüklendi.";
}
const uid=()=>crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random());
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function dayDiff(fromKey, toKey) {
  const from=parseDateValue(fromKey), to=parseDateValue(toKey);
  if(!from||!to) return 0;
  return Math.round((Date.UTC(to.getFullYear(),to.getMonth(),to.getDate())-Date.UTC(from.getFullYear(),from.getMonth(),from.getDate()))/DAY_MS);
}
function addDaysToKey(key, days) {
  const d=parseDateValue(key);
  if(!d) return key;
  d.setDate(d.getDate()+days);
  return dateKeyFrom(d);
}
// Stok düşümü günde en fazla bir kez uygulanır ve artık gün sonunu (23:59) beklemez:
// her ilacın kendi "düşüm saati" vardır. Varsayılan mod "dose" → ilacın ilk etkin
// hatırlatıcı saati; hatırlatıcı yoksa (veya mod "fixed" ise) ayarlardaki saat kullanılır.
// stockUpdatedAt "sayımın kaldığı günü" (sınır) tutar: saat geçtiyse sınır ertesi güne
// taşınır, böylece aynı gün içinde tekrar tetiklenen kontroller stoğu ikinci kez azaltmaz.
function stockThresholdMinutes(m) {
  const fallback = clockMinutes(settings.stockTime);
  if (settings.stockTimeMode === "fixed") return fallback;
  if (!m || !m.id) return fallback;
  let earliest = Infinity;
  for (const reminder of reminders) {
    if (!reminder.enabled || reminder.kind !== "medicine" || reminder.medicineId !== m.id) continue;
    const minutes = clockMinutes(reminder.time, NaN);
    if (Number.isFinite(minutes)) earliest = Math.min(earliest, minutes);
  }
  return Number.isFinite(earliest) ? earliest : fallback;
}
// Saat sınırı geçtiyse bugün sayılmış olur: sınır ertesi gün, geçmediyse bugündür.
function stockBoundaryKey(m, now = new Date()) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  return addDaysToKey(todayKey(), minutes >= stockThresholdMinutes(m) ? 1 : 0);
}
function reconcileStock() {
  const now=new Date(),minutesNow=now.getHours()*60+now.getMinutes();
  let changed=false;
  medicines=medicines.map(m=>{
    const daily=Number(m.dailyUse)||0,stock=Number(m.stock)||0;
    // Sayılacak doz yoksa ya da stok bittiyse işaret ileri taşınır: stok sonradan
    // eklendiğinde geçmiş günler topluca düşülmez.
    if(daily<=0||stock<=0){
      const boundary=addDaysToKey(todayKey(), minutesNow>=stockThresholdMinutes(m)?1:0);
      const parsedEmpty=parseDateValue(m.stockUpdatedAt);
      if(!parsedEmpty||dateKeyFrom(parsedEmpty)!==boundary){changed=true;return {...m,stockUpdatedAt:boundary};}
      return m;
    }
    const parsed=parseDateValue(m.stockUpdatedAt);
    const boundary=addDaysToKey(todayKey(),minutesNow>=stockThresholdMinutes(m)?1:0);
    if(!parsed) {
      // Tarihi olmayan kayıt bugünden itibaren sayılır (geçmiş için toplu düşüm yapılmaz).
      changed=true;
      return {...m,stockUpdatedAt:boundary};
    }
    const lastKey=dateKeyFrom(parsed);
    const elapsed=dayDiff(lastKey,boundary);
    // Negatif/sıfır fark: bu gün zaten sayılmış (işaret ileri taşınmış) — tekrar düşme.
    if(elapsed<=0)return m;
    // "Aldım" ile işaretlenen dozlar stoktan anında düşülür; günlük düşümde yalnızca
    // eksik kalan dozlar sayılır (çift düşüm olmaz).
    const marked = stockDosesFor(m);
    let deduct = 0;
    for (let offset = 0; offset < elapsed; offset += 1) {
      const dayKey = addDaysToKey(lastKey, offset);
      deduct += Math.max(0, daily - (Number(marked[dayKey]) || 0));
    }
    if (deduct <= 0) {
      // Düşülecek doz kalmadı (hepsi "Aldım" ile işaretli): yalnızca sayım işareti ilerler.
      const advanced = addDaysToKey(lastKey, elapsed);
      if (advanced === lastKey) return m;
      changed = true;
      return {...m, stockDoses: pruneStockDoses(marked), stockUpdatedAt: advanced};
    }
    changed=true;
    return {...m,stock:Math.max(0,Number((stock-deduct).toFixed(4))),stockDoses:pruneStockDoses(marked),stockUpdatedAt:addDaysToKey(lastKey,elapsed)};
  });
  if(changed){try{localStorage.setItem(STORE,JSON.stringify(medicines));}catch(error){console.warn("Stok güncellenemedi:",error);}}
}
// Bir sonraki stok kontrolü, ilaçların düşüm saatlerinden en yakın olanına kurulur.
function nextStockCheckDelay(now = new Date()) {
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const thresholds = medicines
    .filter(m => !m.archived && Number(m.dailyUse) > 0 && Number(m.stock) > 0)
    .map(stockThresholdMinutes);
  const list = thresholds.length ? thresholds : [clockMinutes(settings.stockTime)];
  let soonest = Infinity;
  for (const value of list) if (value > minutesNow) soonest = Math.min(soonest, value);
  if (!Number.isFinite(soonest)) soonest = Math.min(...list); // bugünkü saatler geçti → yarın
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(soonest / 60), soonest % 60, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  return Math.max(1000, target - now);
}
function scheduleStockDeduction() {
  window.setTimeout(()=>{reconcileStock();render();checkMedicineAlerts();scheduleStockDeduction();},nextStockCheckDelay());
}
// ---- Stok hareketleri ---------------------------------------------------
// stockDoses: {"YYYY-MM-DD": n} — o gün "Aldım" ile stoktan düşülen doz sayısı.
const STOCK_DOSE_KEEP_DAYS = 10;
function stockDosesFor(m) {
  const value = m && m.stockDoses;
  return value && typeof value === "object" && !Array.isArray(value) ? {...value} : {};
}
function pruneStockDoses(doses, now = new Date()) {
  const keepFrom = dateKeyFrom(addDays(startOfDay(now), -STOCK_DOSE_KEEP_DAYS));
  const out = {};
  for (const [key, count] of Object.entries(doses || {})) {
    if (key >= keepFrom) out[key] = count;
  }
  return out;
}
function stockAccountedKey(m) {
  const parsed = parseDateValue(m && m.stockUpdatedAt);
  return parsed ? dateKeyFrom(parsed) : "";
}
// "Aldım" işaretlenince stoktan bir doz düşer. O günün stoğu günlük düşümle zaten
// sayıldıysa (geçmiş gün) tekrar düşülmez, ama doz sayacı yine de kaydedilir.
function deductDoseFromStock(medicineId, at) {
  const index = medicines.findIndex(item => item.id === medicineId);
  if (index < 0) return 0;
  const m = medicines[index];
  const stock = Number(m.stock) || 0;
  const dayKey = dateKeyFrom(at);
  const doses = stockDosesFor(m);
  const counted = stockAccountedKey(m);
  const alreadyCounted = Boolean(counted) && dayKey < counted;
  if (!alreadyCounted) doses[dayKey] = (Number(doses[dayKey]) || 0) + 1;
  const nextStock = alreadyCounted || stock <= 0 ? stock : Math.max(0, Number((stock - 1).toFixed(4)));
  medicines[index] = {
    ...m,
    stock: nextStock,
    stockDoses: pruneStockDoses(doses),
    stockUpdatedAt: m.stockUpdatedAt || stockBoundaryKey(m)
  };
  try { localStorage.setItem(STORE, JSON.stringify(medicines)); }
  catch (error) { console.warn("Stok güncellenemedi:", error); }
  return nextStock;
}
// "Aldım" geri alınırsa (Atladım'a çevrilirse) düşülen doz stoğa geri eklenir.
function refundDoseToStock(medicineId, at) {
  const index = medicines.findIndex(item => item.id === medicineId);
  if (index < 0) return 0;
  const m = medicines[index];
  const doses = stockDosesFor(m);
  const dayKey = dateKeyFrom(at);
  if (!doses[dayKey]) return Number(m.stock) || 0;
  doses[dayKey] = doses[dayKey] - 1;
  if (doses[dayKey] <= 0) delete doses[dayKey];
  const nextStock = Number((((Number(m.stock) || 0) + 1)).toFixed(4));
  medicines[index] = {...m, stock: nextStock, stockDoses: pruneStockDoses(doses)};
  try { localStorage.setItem(STORE, JSON.stringify(medicines)); }
  catch (error) { console.warn("Stok güncellenemedi:", error); }
  return nextStock;
}
// Satırdan hızlı stok düzeltmesi (kutu ekleme / eksik doz düşme).
function adjustStock(medicineId, delta) {
  const index = medicines.findIndex(item => item.id === medicineId);
  if (index < 0) return null;
  const m = medicines[index];
  const stock = Math.max(0, Number(((Number(m.stock) || 0) + Number(delta || 0)).toFixed(4)));
  medicines[index] = {...m, stock, stockUpdatedAt: stockBoundaryKey(m), stockDoses: pruneStockDoses(stockDosesFor(m))};
  save();
  return stock;
}
function actualEnd(m) {
  const stock=Number(m.stock),daily=Number(m.dailyUse);
  if(!Number.isFinite(stock)||!Number.isFinite(daily)||daily<=0)return null;
  const start=parseDateValue(m.stockUpdatedAt)||parseDateValue(todayKey());
  const d=new Date(start.getFullYear(),start.getMonth(),start.getDate());
  const daysOfSupply=Math.ceil(Math.max(0,stock)/daily);
  d.setDate(d.getDate()+Math.max(0,daysOfSupply-1));
  return d;
}
function dateKey(date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
function daysUntil(date) {
  const today=new Date(); today.setHours(0,0,0,0);
  const target=new Date(date); target.setHours(0,0,0,0);
  return Math.round((target-today)/86400000);
}
// Stoğu biten (0) ilaçlar: listede rozet "Süresi geçti" görünür, burada da uyarı çıkar.
function outOfStockMedicines() {
  return medicines.filter(m => !m.archived && Number(m.dailyUse) > 0 && Number(m.stock) === 0);
}
function activeMedicineAlerts() {
  return medicines.filter(m=>!m.archived)
    .flatMap(m=>notificationTargets(m).map(target=>{
      const days=daysUntil(target.date);
      return days<=settings.daysBefore?{medicine:m,end:target.date,days,kind:target.kind}:null;
    }).filter(Boolean))
    .sort((a,b)=>a.days-b.days);
}
// ---- İlaç kutusu görseli -------------------------------------------------
// Satırda ilaç adının sağında ilacın kutusunun fotoğrafı gösterilir.
// Kaynak önceliği:
//   1) Cihazdan eklenen fotoğraf (IndexedDB) — her zaman önce gelir, internetsiz çalışır.
//   2) Wikipedia → Wikimedia Commons → Bing — marka eşleşmesi ve ilgisiz görsel filtresiyle.
const IMAGE_CACHE_STORE = "ilac-takip-image-cache-v2";
const LEGACY_IMAGE_CACHE_STORE = "ilac-takip-image-cache-v1";
const IMAGE_CACHE_LIMIT = 250;
const IMAGE_TTL = 30 * 86400000;
const IMAGE_MISS_TTL = 6 * 60 * 60 * 1000; // Olumsuz sonuçlar en fazla 6 saat tutulur.
const PHOTO_DB = "ilac-takip-foto-v1";
const PHOTO_STORE = "foto";
const PHOTO_LIMIT = 8 * 1024 * 1024;
// Kutu/ürün fotoğrafına işaret eden dosya adı parçaları ve elenen görsel türleri.
const PHOTO_HINTS = /(box|pack|package|packaging|packet|blister|carton|kutu|ambalaj|karton|tablet|kapsul|kapsül|capsule|pill|medicine|medicament|ilac|ilaç|drug|foto|photo|product)/i;
const STRUCTURE_HINTS = /(structure|formula|formül|skeletal|skeleton|molecul|molekül|ball|stick|spacefill|conformer|isomer|chemical|kimyasal|pharmacophore|synthesis|pathway|reaction|diagram|schema|chart|logo|icon|map|\.svg)/i;
// "Şğüöçı" gibi harfleri arama karşılaştırması için sadeleştirir.
function foldText(value) {
  return String(value || "")
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g")
    .replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
// "Parol 500 mg Film Kaplı Tablet" → "Parol" (marka adı)
function medicineBrand(name) {
  const raw = String(name || "").trim();
  const first = raw.split(/\s+/).filter(Boolean)[0] || "";
  const brand = first.replace(/[^\p{L}\p{N}]/gu, "");
  return brand.length >= 3 ? brand : raw;
}
// Kimyasal yapı/formül görselleri ile logoları eler; kutu fotoğrafı ise kabul eder.
function isBoxPhoto(url) {
  const text = String(url || "");
  if (!text) return false;
  if (STRUCTURE_HINTS.test(text)) return false;
  return PHOTO_HINTS.test(text);
}
let imageCache = null;
function readImageCache() {
  if (imageCache) return imageCache;
  try {
    const value = JSON.parse(localStorage.getItem(IMAGE_CACHE_STORE) || "{}");
    imageCache = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { imageCache = {}; }
  return imageCache;
}
function persistImageCache() {
  const cache = readImageCache();
  const keys = Object.keys(cache);
  if (keys.length > IMAGE_CACHE_LIMIT) {
    keys.sort((a, b) => Number(cache[a].at || 0) - Number(cache[b].at || 0));
    for (const key of keys.slice(0, keys.length - IMAGE_CACHE_LIMIT)) delete cache[key];
  }
  try { localStorage.setItem(IMAGE_CACHE_STORE, JSON.stringify(cache)); } catch (error) { console.warn("Görsel önbelleği yazılamadı:", error); }
}
// Eski sürüm etken madde sayfasının (kimyasal yapı) görselini önbelleğe almıştı; temizlenir.
function dropLegacyImageCache() {
  try { localStorage.removeItem(LEGACY_IMAGE_CACHE_STORE); } catch {}
}
async function fetchWikipediaBoxPhoto(lang, term, brand) {
  if (typeof fetch !== "function") return null;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = window.setTimeout(() => { if (controller) controller.abort(); }, 6000);
  try {
    const endpoint = "https://" + lang + ".wikipedia.org/w/api.php?action=query&format=json&origin=*"
      + "&generator=search&gsrsearch=" + encodeURIComponent(term) + "&gsrlimit=3"
      + "&prop=pageimages&piprop=thumbnail&pithumbsize=320";
    const response = await fetch(endpoint, {credentials:"omit", signal:controller ? controller.signal : undefined});
    if (!response || !response.ok) return null;
    const data = await response.json();
    const pages = data && data.query && data.query.pages;
    if (!pages) return null;
    const needle = foldText(brand);
    for (const page of Object.values(pages)) {
      const source = page && page.thumbnail && page.thumbnail.source;
      if (typeof source !== "string" || !source) continue;
      // Yalnızca ilaç adıyla ilgili sayfalar ve kutu fotoğrafına benzeyen görseller kabul edilir.
      if (needle && !foldText(page.title).includes(needle) && !foldText(source).includes(needle)) continue;
      if (!isBoxPhoto(source)) continue;
      return source;
    }
    return null;
  } catch (error) {
    console.warn("İlaç kutusu görseli alınamadı:", error);
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
// Wikimedia Commons'ta ilaç kutusu fotoğrafı arar (dosya adı marka adını içermelidir).
async function fetchCommonsBoxPhoto(brand) {
  if (typeof fetch !== "function") return null;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = window.setTimeout(() => { if (controller) controller.abort(); }, 6000);
  try {
    const endpoint = "https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*"
      + "&generator=search&gsrnamespace=6&gsrlimit=8"
      + "&gsrsearch=" + encodeURIComponent(brand + " medicine box photo")
      + "&prop=imageinfo&iiprop=url&iiurlwidth=320";
    const response = await fetch(endpoint, {credentials:"omit", signal:controller ? controller.signal : undefined});
    if (!response || !response.ok) return null;
    const data = await response.json();
    const pages = data && data.query && data.query.pages;
    if (!pages) return null;
    const needle = foldText(brand);
    for (const page of Object.values(pages)) {
      const info = page && Array.isArray(page.imageinfo) ? page.imageinfo[0] : null;
      const url = info && (info.thumburl || info.url);
      if (typeof url !== "string" || !url) continue;
      const label = String(page.title || url);
      if (needle && !foldText(label).includes(needle)) continue;
      if (!isBoxPhoto(label)) continue;
      return url;
    }
    return null;
  } catch (error) {
    console.warn("Commons'ta ilaç görseli alınamadı:", error);
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
async function requestMedicineImage(name) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  const brand = medicineBrand(name);
  if (!brand || typeof fetch !== "function") return null;

  // Otomatik arama, fotoğraf penceresindeki kaynak zincirini kullanır.
  // Sonuçlar marka adıyla eşleşmeli; kimyasal yapı ve ilgisiz görseller elenir.
  const queries = photoSearchQueries(name, brand);
  const tokens = photoBrandTokens(name, brand);
  const candidates = [];
  const seen = new Set();
  const add = items => {
    for (const item of Array.isArray(items) ? items : []) {
      const url = String(item && item.url || "");
      if (!/^https?:\/\//i.test(url) || seen.has(url.toLowerCase())) continue;
      seen.add(url.toLowerCase());
      const relevance = photoRelevance(item, tokens);
      if (!relevance.brand || relevance.junk || !relevance.box) continue;
      candidates.push({...item, score: relevance.score});
    }
  };
  const attempt = async (work, timeoutMs = 8000) => {
    let timer = 0;
    try {
      return await Promise.race([
        Promise.resolve().then(work),
        new Promise(resolve => { timer = window.setTimeout(() => resolve([]), timeoutMs); })
      ]);
    } catch (error) {
      console.warn("Otomatik ilaç fotoğrafı araması başarısız:", error);
      return [];
    } finally {
      if (timer) window.clearTimeout(timer);
    }
  };

  // 1) Wikipedia madde görseli: marka başlığıyla, kimyasal/ilgisiz sonuç filtresiyle.
  add(await attempt(() => searchWikipediaPhoto(brand)));
  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].url;
  }

  // 2) Commons: marka + ambalaj sorguları. Dosya adı zorunlu marka eşleşmesine tabi.
  for (const query of queries.slice(0, 3)) {
    add(await attempt(() => searchCommonsPhotos(query, 16)));
    if (candidates.length) break;
  }
  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].url;
  }

  // 3) Bing: Wikimedia'da bulunmayan yerel ilaç kutuları için yedek kaynak.
  const bingQuery = brand + " ilaç kutusu";
  add(await attempt(() => searchBingPhotos(bingQuery, 20), 12000));
  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].url;
  }

  // 4) DuckDuckGo: Bing köprüsü sonuç vermediğinde alternatif arama motoru.
  add(await attempt(() => searchDuckDuckGoPhotos(bingQuery, 20), 12000));
  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].url;
  }

  // 5) Openverse: son yedek; yalnızca marka ve ambalaj ipuçları eşleşirse kabul edilir.
  add(await attempt(() => searchOpenversePhotos(brand + " medicine box", 16)));
  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].url;
  }
  return null;
}
async function lookupMedicineImage(name) {
  if (!settings.webImages) return null;
  // Çevrimdışıyken oluşan "bulunamadı" sonucu önbelleğe yazılmaz.
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  const key = normalizeMedicineName(name);
  if (!key) return null;
  const cache = readImageCache();
  const cached = cache[key];
  if (cached && Date.now() - Number(cached.at || 0) < (cached.url ? IMAGE_TTL : IMAGE_MISS_TTL)) {
    return cached.url || null;
  }
  const url = await requestMedicineImage(name);
  cache[key] = {url: url || null, at: Date.now()};
  persistImageCache();
  return url || null;
}
// --- Cihazdaki kutu fotoğrafı (IndexedDB) ---
function openPhotoDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("Bu ortamda fotoğraf deposu yok.")); return; }
    const request = window.indexedDB.open(PHOTO_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE)) db.createObjectStore(PHOTO_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Fotoğraf deposu açılamadı."));
  });
}
async function putMedicinePhoto(id, file) {
  const db = await openPhotoDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, "readwrite");
    tx.objectStore(PHOTO_STORE).put({name:file.name, type:file.type, size:file.size, at:Date.now(), blob:file}, "foto:" + id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Fotoğraf kaydedilemedi."));
  });
  db.close();
}
async function getMedicinePhoto(id) {
  if (!id) return null;
  try {
    const db = await openPhotoDb();
    const value = await new Promise((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE, "readonly");
      const request = tx.objectStore(PHOTO_STORE).get("foto:" + id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Fotoğraf okunamadı."));
    });
    db.close();
    return value && value.blob ? value : null;
  } catch (error) {
    console.warn("Kayıtlı fotoğraf okunamadı:", error);
    return null;
  }
}
async function deleteMedicinePhoto(id) {
  const db = await openPhotoDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, "readwrite");
    tx.objectStore(PHOTO_STORE).delete("foto:" + id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Fotoğraf silinemedi."));
  });
  db.close();
}
// Boş görsel alanı: dokununca fotoğraf seçme penceresi açılır.
const THUMB_PLACEHOLDER = '<span class="thumb-plus" aria-hidden="true">＋</span>';
function resetThumb(holder) {
  if (!holder) return;
  holder.innerHTML = THUMB_PLACEHOLDER;
  holder.disabled = false;
  holder.classList.remove("has-image");
  holder.setAttribute("aria-label", "İlaç fotoğrafı ekle");
  holder.setAttribute("title", "İlaç fotoğrafı ekle");
}
const photoUrls = new Map();
// Her çizimde IndexedDB'yi yeniden açmamak için fotoğraflar bellekte tutulur.
const photoBlobs = new Map();
async function cachedMedicinePhoto(id) {
  if (!id) return null;
  if (photoBlobs.has(id)) return photoBlobs.get(id);
  const value = await getMedicinePhoto(id);
  photoBlobs.set(id, value);
  return value;
}
function clearPhotoUrl(id) {
  const url = photoUrls.get(id);
  if (!url) return;
  photoUrls.delete(id);
  try { URL.revokeObjectURL(url); } catch {}
}
// Yer tutucuya kutu fotoğrafını yerleştirir (blob → cihazdaki fotoğraf, url → webden gelen görsel).
function mountThumb(holder, id, {blob, url} = {}) {
  if (!holder) return;
  clearPhotoUrl(id);
  let src = url || "";
  if (blob) {
    if (typeof URL.createObjectURL !== "function") return;
    src = URL.createObjectURL(blob);
    photoUrls.set(id, src);
  }
  if (!src) return;
  holder.innerHTML = "";
  holder.classList.add("has-image");
  // Fotoğraf varken de dokunulabilir: aynı pencere açılır, fotoğraf değiştirilebilir.
  holder.disabled = false;
  holder.setAttribute("aria-label", "İlaç fotoğrafı (değiştirmek için dokunun)");
  holder.setAttribute("title", "İlaç fotoğrafını değiştir");
  const image = document.createElement("img");
  image.className = "medicine-image";
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  if (!blob) image.referrerPolicy = "no-referrer";
  image.src = src;
  image.addEventListener("error", () => { resetThumb(holder); });
  holder.append(image);
}
// Görünür satırlar için görseli arka planda yükler: önce cihazdaki fotoğraf, sonra web araması.
async function loadMedicineImages(entries) {
  await Promise.all(entries.map(async entry => {
    const holder = entry && entry.holder;
    if (!holder || !holder.isConnected) return;
    const stored = entry.id ? await cachedMedicinePhoto(entry.id) : null;
    if (!holder.isConnected) return;
    if (stored && stored.blob) {
      mountThumb(holder, entry.id, {blob: stored.blob});
      if (entry.removeButton) entry.removeButton.classList.remove("hidden");
      return;
    }
    const chosen = webPhotoFor(entry.id);
    if (chosen) {
      mountThumb(holder, entry.id, {url: chosen});
      if (entry.removeButton) entry.removeButton.classList.remove("hidden");
      return;
    }
    if (!settings.webImages) return;
    const url = await lookupMedicineImage(entry.name);
    if (!holder.isConnected) return;
    if (!url) return;
    mountThumb(holder, entry.id, {url});
  }));
}

// ---- Yerel bildirimler (Capacitor/Android) -------------------------------
// Tarayıcıda Web Notification kullanılır; APK içinde (Capacitor WebView) ise
// @capacitor/local-notifications ile cihazda zamanlanmış bildirim kurulur.
// Böylece uygulama kapalıyken de ilaç hatırlatması çalışır.
const NATIVE_SYNC_INTERVAL = 30000;
let nativeSyncAt = 0, nativeSyncRunning = false;
function nativeNotificationsPlugin() {
  const capacitor = window.Capacitor;
  if (!capacitor || typeof capacitor.isNativePlatform !== "function" || !capacitor.isNativePlatform()) return null;
  const plugin = capacitor.Plugins && capacitor.Plugins.LocalNotifications;
  return plugin && typeof plugin.schedule === "function" ? plugin : null;
}
// Bildirim gövdesi: geçen haftanın uyum özeti (veri yoksa nazik bir davet).
function weeklySummaryBody(now = new Date()) {
  const stats = typeof lastWeekSummary === "function" ? lastWeekSummary(now) : null;
  if (!stats || !stats.total) return "Geçen hafta işaretlenen doz yok. Bu hafta dozlarınızı işaretlemeyi unutmayın.";
  return "Geçen hafta " + stats.taken + "/" + stats.total + " doz alındı (%" + stats.percent + "). Ayrıntılar için dokunun.";
}
function notificationIdFor(key) {
  let hash = 7;
  for (let index = 0; index < key.length; index++) hash = (hash * 31 + key.charCodeAt(index)) % 2147483647;
  return hash || 1;
}
async function syncNativeNotifications(force = false) {
  // Tam ekran alarmlar ayrı bir köprüyle planlanır; her senkronda tazelenir.
  syncFullScreenAlarms(force);
  const plugin = nativeNotificationsPlugin();
  if (!plugin) return 0;
  if (!force && (nativeSyncRunning || Date.now() - nativeSyncAt < NATIVE_SYNC_INTERVAL)) return 0;
  nativeSyncRunning = true;
  await registerDoseActionTypes(plugin);
  try {
    let permission = typeof plugin.checkPermissions === "function" ? await plugin.checkPermissions() : {display:"granted"};
    let granted = permission && permission.display === "granted";
    if (!granted && typeof plugin.requestPermissions === "function") {
      permission = await plugin.requestPermissions();
      granted = permission && permission.display === "granted";
    }
    if (!granted) return 0;
    // Önce eski zamanlamaları temizle, sonra güncel listeye göre yeniden kur.
    const pending = typeof plugin.getPending === "function" ? await plugin.getPending() : {notifications:[]};
    const stale = (pending && pending.notifications ? pending.notifications : []).map(item => ({id:item.id}));
    if (stale.length && typeof plugin.cancel === "function") await plugin.cancel({notifications:stale});
    const notifications = [];
    if (settings.notificationsEnabled) {
      for (const m of medicines) {
        if (m.archived) continue;
        for (const target of notificationTargets(m)) {
          // Seçilen tarihten "daysBefore" gün önce, sabah 09:00
          const at = new Date(target.date.getFullYear(), target.date.getMonth(), target.date.getDate() - settings.daysBefore, 9, 0, 0, 0);
          if (at.getTime() <= Date.now()) continue;
          notifications.push({
            id: notificationIdFor(m.id + "|" + target.kind + "|" + dateKey(at)),
            title: "İlaç hatırlatması",
            body: m.name + " ilacınızın " + dateSourceLabel(target.kind) + " " + fmt(target.date) + ". Eczaneden temin etmeyi planlayın.",
            schedule: {at, allowWhileIdle: true},
            silent: !settings.sound,
            extra: {medicineId: m.id, kind: target.kind}
          });
        }
      }
    }
    // Haftalık özet: her pazartesi 09:00'da geçen haftanın uyum özeti hatırlatılır.
    if (settings.notificationsEnabled && settings.weeklySummary !== false) {
      notifications.push({
        id: notificationIdFor("weekly-summary"),
        title: "Haftalık uyum özeti",
        body: weeklySummaryBody(),
        // Capacitor'de haftanın günleri 1 = pazar … 7 = cumartesi; pazartesi = 2.
        schedule: {on: {weekday: 2, hour: 9, minute: 0}, repeats: true, allowWhileIdle: true},
        silent: !settings.sound,
        extra: {kind: "weekly-summary"}
      });
    }
    // Kilit ekranı alarmı varsa hatırlatıcılar orada çalar; burada ikinci kez planlanmaz.
    if (settings.notificationsEnabled && !fullScreenAlarmPlugin()) {
      notifications.push(...reminderNotificationsForNative(new Date(), new Date(Date.now() + 7 * 86400000)));
    }
    if (notifications.length) await plugin.schedule({notifications});
    nativeSyncAt = Date.now();
    return notifications.length;
  } catch (error) {
    console.warn("Yerel bildirimler güncellenemedi:", error);
    return 0;
  } finally {
    nativeSyncRunning = false;
  }
}
const NOTIFICATION_PROMPT_KEY = "ilac-notification-permission-asked-v1";
const markNotificationPromptSeen = () => { try { localStorage.setItem(NOTIFICATION_PROMPT_KEY,"1"); } catch {} };
function setupNotificationPermissionPrompt() {
  // APK içinde izin, işletim sisteminin kendi diyaloğuyla istenir.
  if(nativeNotificationsPlugin()) { syncNativeNotifications(); return; }
  if(!settings.notificationsEnabled) return;
  const dialog=$("notificationPermissionDialog");
  if(!dialog||dialog.open)return;
  if(!medicines.some(m=>!m.archived&&actualEnd(m)))return;
  if(!("Notification" in window)) { markNotificationPromptSeen(); return; }
  if(Notification.permission!=="default") { markNotificationPromptSeen(); return; }
  try { if(localStorage.getItem(NOTIFICATION_PROMPT_KEY)==="1")return; }
  catch { return; }
  if(typeof dialog.showModal!=="function")return;
  dialog.showModal();
}
// Diyalog düğmeleri bir kez bağlanır: ESC ile kapatma da "bir kez soruldu" sayılır,
// böylece diyalog her kayıtta yeniden açılmaz ve dinleyiciler çoğalmaz.
function initNotificationDialog() {
  const dialog=$("notificationPermissionDialog");
  const allow=$("allowNotificationPermission");
  const skip=$("skipNotificationPermission");
  if(!dialog||!allow||!skip)return;
  dialog.addEventListener("cancel",markNotificationPromptSeen);
  skip.addEventListener("click",()=>{ markNotificationPromptSeen(); dialog.close(); });
  allow.addEventListener("click",async()=>{
    // Store the attempt first: even if the native prompt is dismissed,
    // the app will not ask again on the next launch on this browser.
    markNotificationPromptSeen();
    dialog.close();
    try {
      const permission=await Notification.requestPermission();
      if(permission==="granted") {
        if("serviceWorker" in navigator)notificationRegistration=await navigator.serviceWorker.ready;
        $("status").textContent="Bildirim izni verildi. İlaç bitiş uyarıları etkinleştirildi.";
        checkMedicineAlerts();
      } else {
        $("status").textContent="Bildirim izni verilmedi. İlaç uyarılarını uygulama içinde görebilirsiniz.";
      }
    } catch(error) {
      console.warn("Bildirim izni alınamadı:",error);
      $("status").textContent="Bildirim izni alınamadı. Uyarıları uygulama içinde görebilirsiniz.";
    }
  });
}
async function sendMedicineNotification(alert) {
  if(!settings.notificationsEnabled)return false;
  if(!("Notification" in window)||Notification.permission!=="granted")return false;
  const basis=alert.kind==="prescribed"?"doz bitiş tarihi":"tahmini stok bitişi";
  const title=alert.days<0?(alert.kind==="prescribed"?"Reçete doz bitişi geçti":"İlaç stok tahmini sona erdi"):alert.days===0?"İlaç bugün bitiyor":alert.days===1?"İlaç 1 gün içinde bitiyor":"İlaç bitişi yaklaşıyor";
  const timing=alert.days<0?Math.abs(alert.days)+" gün önce":alert.days===0?"bugün":alert.days+" gün içinde";
  const body=alert.medicine.name+" ilacınızın "+basis+" "+timing+" ("+fmt(alert.end)+"). Eczaneden temin etmeyi planlayın.";
  const options={body,tag:"ilac-"+alert.medicine.id+"-"+alert.kind+"-"+dateKey(alert.end),data:{url:"./"},silent:!settings.sound};
  if(settings.vibrate)options.vibrate=[200,100,200];
  try {
    if("serviceWorker" in navigator) {
      const registration=notificationRegistration||await navigator.serviceWorker.ready;
      notificationRegistration=registration;
      await registration.showNotification(title,options);
    } else new Notification(title,options);
    return true;
  } catch(error) {console.warn("İlaç bildirimi gösterilemedi:",error);return false;}
}
let alertCheckRunning=false;
async function checkMedicineAlerts() {
  if(alertCheckRunning)return;alertCheckRunning=true;
  try {
    const alerts=activeMedicineAlerts(),panel=$("medicineAlerts"),empty=outOfStockMedicines();
    if(panel) {
      panel.innerHTML="";panel.classList.toggle("hidden",alerts.length===0&&empty.length===0);
      empty.forEach(m=>{
        const item=document.createElement("div");item.className="medicine-alert stock-out";
        item.textContent=m.name+" bitti (stok 0). Eczaneden temin edip satırdan “＋ Stok ekle” ile ekleyin.";
        panel.append(item);
      });
      alerts.forEach(alert=>{
        const item=document.createElement("div");item.className="medicine-alert";
        const basis=alert.kind==="prescribed"?"doz bitiş tarihi":"tahmini stok bitişi";
        const message=alert.days<0?basis+" "+Math.abs(alert.days)+" gün önce geçti.":alert.days===0?basis+" bugün.":alert.days===1?basis+"ne 1 gün kaldı.":basis+"ne "+alert.days+" gün kaldı.";
        item.textContent=alert.medicine.name+" ilacınızın "+message+" Eczaneden temin etmeyi unutmayın.";panel.append(item);
      });
    }
    let sent={};
    try {const v=JSON.parse(localStorage.getItem(ALERT_STORE)||"{}");if(v&&typeof v==="object"&&!Array.isArray(v))sent=v;}catch{sent={};}
    for(const alert of alerts) {
      const key=dateKey(alert.end)+"|"+alert.kind+"|"+settings.daysBefore;if(sent[alert.medicine.id]===key)continue;
      if(await sendMedicineNotification(alert)){sent[alert.medicine.id]=key;try{localStorage.setItem(ALERT_STORE,JSON.stringify(sent));}catch{}}
    }
  } finally {alertCheckRunning=false;}
}
// ---- Hatırlatıcılar ve alarmlar -----------------------------------------
// Saatlik / günlük / haftalık / aylık tekrar eden iki tür hatırlatıcı:
//   medicine    → ilaç kullanma zamanı (alarm çalar, 5 dk erteleme, en fazla 4 erteleme)
//   appointment → randevu hatırlatıcısı
// Alarm uygulama açıkken pencere + ses/titreşimle, kapalıyken yerel bildirimle gelir.
const REMINDER_STORE = "ilac-takip-reminders-v1";
const REMINDER_LOG_STORE = "ilac-takip-reminder-log-v1";
const REMINDER_LOG_LIMIT = 400;
const SNOOZE_MINUTES = 5;
// Bildirim üzerindeki hızlı eylemler (yalnız APK/Android): Aldım · Ertele
const DOSE_ACTION_TYPE = "DOSE_ACTIONS";
const SNOOZE_ACTION_MINUTES = 15;
let doseActionTypesRegistered = false;
async function registerDoseActionTypes(plugin) {
  if (!plugin || doseActionTypesRegistered || typeof plugin.registerActionTypes !== "function") return;
  doseActionTypesRegistered = true;
  try {
    await plugin.registerActionTypes({types: [{
      id: DOSE_ACTION_TYPE,
      actions: [
        {id: "take", title: "Aldım"},
        {id: "snooze", title: SNOOZE_ACTION_MINUTES + " dk ertele"}
      ]
    }]});
  } catch (error) { console.warn("Bildirim eylemleri kaydedilemedi:", error); }
}
const SNOOZE_LIMIT = 4;
const ALARM_MAX_AGE = 6 * 3600000;        // bu kadar eski kaçırılan alarmlar tekrar çalmaz
const REMINDER_BANNER_DELAY = 15 * 60000; // "kullanılmadı" uyarısı için gecikme
const REMINDER_CHECK_INTERVAL = 20000;
const WEB_PHOTO_STORE = "ilac-takip-foto-web-v1";
const WEEKDAY_LABELS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const REPEAT_LABELS = {hourly:"Saatlik", daily:"Günlük", weekly:"Haftalık", monthly:"Aylık"};
const pad2 = value => String(value).padStart(2, "0");
const isoWeekday = date => ((date.getDay() + 6) % 7) + 1;
const daysInMonth = date => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const timeLabel = date => pad2(date.getHours()) + ":" + pad2(date.getMinutes());
const occurrenceKey = date => dateKey(date) + "T" + timeLabel(date);
function parseOccurrenceKey(key) {
  const match = String(key || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;
  return new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], 0, 0);
}
let reminders = [];
function readReminders() {
  try {
    const value = JSON.parse(localStorage.getItem(REMINDER_STORE) || "[]");
    return Array.isArray(value) ? value.filter(item => item && typeof item === "object").map(normalizeReminder) : [];
  } catch { return []; }
}
function writeReminders(list) {
  reminders = list.map(normalizeReminder);
  try { localStorage.setItem(REMINDER_STORE, JSON.stringify(reminders)); }
  catch (error) { $("status").textContent = "Hatırlatıcılar kaydedilemedi: " + (error.message || error); }
}
function normalizeReminder(value) {
  const raw = value && typeof value === "object" ? value : {};
  const kind = raw.kind === "appointment" ? "appointment" : "medicine";
  const repeat = Object.prototype.hasOwnProperty.call(REPEAT_LABELS, raw.repeat) ? raw.repeat : "daily";
  const timeMatch = String(raw.time || "").match(/^(\d{1,2}):(\d{2})$/);
  const hour = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 9;
  const minute = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
  const weekday = Math.min(7, Math.max(1, Math.round(Number(raw.weekday) || 1)));
  const dayOfMonth = Math.min(31, Math.max(1, Math.round(Number(raw.dayOfMonth) || 1)));
  return {
    id: String(raw.id || uid()),
    kind,
    title: String(raw.title || "").trim(),
    medicineId: raw.medicineId ? String(raw.medicineId) : "",
    repeat,
    time: pad2(hour) + ":" + pad2(minute),
    weekday,
    dayOfMonth,
    startDate: parseDateValue(raw.startDate) ? dateKeyFrom(parseDateValue(raw.startDate)) : todayKey(),
    endDate: parseDateValue(raw.endDate) ? dateKeyFrom(parseDateValue(raw.endDate)) : "",
    enabled: raw.enabled === undefined ? true : Boolean(raw.enabled),
    createdAt: Number(raw.createdAt) || Date.now()
  };
}
function readReminderLog() {
  try {
    const value = JSON.parse(localStorage.getItem(REMINDER_LOG_STORE) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function writeReminderLog(log) {
  const keys = Object.keys(log);
  if (keys.length > REMINDER_LOG_LIMIT) {
    keys.sort((a, b) => Number(log[a].at || 0) - Number(log[b].at || 0));
    for (const stale of keys.slice(0, keys.length - REMINDER_LOG_LIMIT)) delete log[stale];
  }
  try { localStorage.setItem(REMINDER_LOG_STORE, JSON.stringify(log)); } catch {}
}
const reminderLogKey = (reminderId, at) => reminderId + "|" + occurrenceKey(at);
// "skipped" = alarm kapatıldı ama ilaç kullanılmadı (uyarı görünür), "dismissed" = uyarı gizlendi.
const TERMINAL_STATES = ["taken", "skipped", "missed", "dismissed"];
function reminderStartDay(reminder) {
  return startOfDay(parseDateValue(reminder.startDate) || parseDateValue(todayKey()));
}
function reminderEndDay(reminder) {
  const value = parseDateValue(reminder.endDate);
  return value ? startOfDay(value) : null;
}
// Bir günün bu hatırlatıcıya uyup uymadığı (haftalık/aylık kuralı).
function reminderMatchesDay(reminder, day) {
  if (reminder.repeat === "weekly" && isoWeekday(day) !== reminder.weekday) return false;
  if (reminder.repeat === "monthly" && day.getDate() !== Math.min(reminder.dayOfMonth, daysInMonth(day))) return false;
  return true;
}
// [from, to] aralığındaki tüm alarm zamanları (saatlik olanda saat başı).
function occurrencesBetween(reminder, from, to) {
  const out = [];
  if (!reminder || !reminder.enabled) return out;
  const [hour, minute] = reminder.time.split(":").map(Number);
  const startDay = reminderStartDay(reminder);
  const endDay = reminderEndDay(reminder);
  const fromTime = from.getTime(), toTime = to.getTime();
  let day = startOfDay(from) > startDay ? startOfDay(from) : startDay;
  for (let guard = 0; guard < 800; guard++) {
    const dayTime = day.getTime();
    if (dayTime > toTime) break;
    if (endDay && dayTime > endDay.getTime()) break;
    if (reminderMatchesDay(reminder, day)) {
      if (reminder.repeat === "hourly") {
        for (let h = 0; h < 24; h++) {
          const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, minute, 0, 0);
          if (at.getTime() >= fromTime && at.getTime() <= toTime) out.push(at);
        }
      } else {
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0);
        if (at.getTime() >= fromTime && at.getTime() <= toTime) out.push(at);
      }
    }
    day = addDays(day, 1);
  }
  return out;
}
function nextOccurrence(reminder, from = new Date()) {
  const list = occurrencesBetween(reminder, from, addDays(startOfDay(from), 400));
  return list.length ? list[0] : null;
}
function reminderLabel(reminder) {
  const name = reminderMedicineName(reminder);
  const repeat = REPEAT_LABELS[reminder.repeat];
  const when = reminder.repeat === "weekly" ? WEEKDAY_LABELS[reminder.weekday - 1] + " " + reminder.time
    : reminder.repeat === "monthly" ? "Her ayın " + reminder.dayOfMonth + ". günü " + reminder.time
    : reminder.repeat === "hourly" ? "Her saat " + reminder.time.split(":")[1] + ". dakika"
    : "Her gün " + reminder.time;
  return {name, detail: repeat + " · " + when};
}
function reminderMedicineName(reminder) {
  const medicine = reminder.medicineId ? medicines.find(m => m.id === reminder.medicineId) : null;
  if (medicine) return medicine.name;
  return reminder.title || "İlaç";
}
function reminderAlarmTitle(reminder) {
  return reminder.kind === "appointment" ? "Randevu zamanı" : "İlaç zamanı";
}
function reminderDisplayName(reminder) {
  return reminder.kind === "appointment" ? (reminder.title || "Randevu") : reminderMedicineName(reminder);
}
// Gün içinde işlenmemiş en son alarm (ertelemeler dahil).
function pendingOccurrence(reminder, now, log) {
  const from = new Date(now.getTime() - ALARM_MAX_AGE);
  const list = occurrencesBetween(reminder, from, now);
  for (let index = list.length - 1; index >= 0; index--) {
    const at = list[index];
    const entry = log[reminderLogKey(reminder.id, at)];
    if (entry && TERMINAL_STATES.includes(entry.state)) continue;
    const due = entry && entry.state === "snoozed" && entry.nextAt ? new Date(Number(entry.nextAt)) : at;
    return {at, due, entry: entry || null};
  }
  return null;
}
// Ekranın üstündeki "kullanılmadı" uyarısı: son 24 saatte kullanılmayan ilaç dozları.
function missedMedicineDoses(now = new Date()) {
  const log = readReminderLog();
  const from = new Date(now.getTime() - 24 * 3600000);
  const missed = [];
  for (const reminder of reminders) {
    if (!reminder.enabled || reminder.kind !== "medicine") continue;
    // Hatırlatıcı oluşturulmadan önceki dozlar "kullanılmadı" sayılmaz.
    const created = Number(reminder.createdAt || 0);
    const list = occurrencesBetween(reminder, from, now).filter(at => at.getTime() >= created);
    if (!list.length) continue;
    const at = list[list.length - 1];
    const entry = log[reminderLogKey(reminder.id, at)];
    if (entry) {
      if (entry.state === "skipped" || entry.state === "missed") missed.push({reminder, at});
      else if (entry.state === "snoozed") {
        const due = entry.nextAt ? new Date(Number(entry.nextAt)) : at;
        if (now.getTime() - due.getTime() >= 0) missed.push({reminder, at});
      }
      continue;
    }
    if (now.getTime() - at.getTime() >= REMINDER_BANNER_DELAY) missed.push({reminder, at});
  }
  return missed;
}
function renderReminderBanner() {
  const banner = $("reminderBanner");
  if (!banner) return;
  const missed = missedMedicineDoses();
  banner.innerHTML = "";
  if (!missed.length) { banner.classList.add("hidden"); return; }
  banner.classList.remove("hidden");
  const text = document.createElement("span");
  text.className = "reminder-banner-text";
  text.textContent = "Kullanılmadı: " + missed.map(item => reminderMedicineName(item.reminder) + " (" + timeLabel(item.at) + ")").join(", ");
  const open = document.createElement("button");
  open.type = "button";
  open.className = "secondary";
  open.textContent = "Aç";
  open.addEventListener("click", () => {
    const first = missed[0];
    openAlarm(first.reminder, first.at, readReminderLog()[reminderLogKey(first.reminder.id, first.at)] || null);
  });
  const hide = document.createElement("button");
  hide.type = "button";
  hide.className = "secondary";
  hide.textContent = "Gizle";
  hide.addEventListener("click", () => {
    const log = readReminderLog();
    for (const item of missed) {
      const key = reminderLogKey(item.reminder.id, item.at);
      const entry = log[key] || {};
      if (entry.state !== "taken") log[key] = {...entry, state:"dismissed", due:item.at.toISOString(), at:Date.now()};
    }
    writeReminderLog(log);
    renderReminderBanner();
  });
  banner.append(text, open, hide);
}
function renderReminderList() {
  const root = $("reminderList");
  if (!root) return;
  root.innerHTML = "";
  if (!reminders.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Henüz hatırlatıcı yok. “Yeni hatırlatıcı” ile ilaç kullanımı veya randevu alarmı ekleyin.";
    root.append(empty);
    return;
  }
  const sorted = [...reminders].sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.time.localeCompare(b.time));
  for (const reminder of sorted) {
    const info = reminderLabel(reminder);
    const next = reminder.enabled ? nextOccurrence(reminder) : null;
    const row = document.createElement("article");
    row.className = "reminder-row" + (reminder.enabled ? "" : " disabled");
    row.dataset.id = reminder.id;
    row.innerHTML = '<div class="reminder-main"><strong></strong><span class="reminder-detail"></span><span class="reminder-next hint"></span></div>'
      + '<div class="reminder-actions"><button type="button" class="reminder-toggle secondary"></button><button type="button" class="reminder-edit secondary">Düzenle</button><button type="button" class="reminder-delete danger">Sil</button></div>';
    row.querySelector("strong").textContent = (reminder.kind === "appointment" ? "Randevu · " : "İlaç · ") + reminderDisplayName(reminder);
    row.querySelector(".reminder-detail").textContent = info.detail;
    row.querySelector(".reminder-next").textContent = next
      ? "Sıradaki: " + fmt(next) + " " + timeLabel(next)
      : (reminder.enabled ? "Bu aralıkta alarm yok (bitiş tarihi geçmiş olabilir)." : "Kapalı");
    const toggle = row.querySelector(".reminder-toggle");
    toggle.textContent = reminder.enabled ? "Kapat" : "Aç";
    toggle.addEventListener("click", () => {
      writeReminders(reminders.map(item => item.id === reminder.id ? {...item, enabled: !item.enabled} : item));
      renderReminderList();
      syncNativeNotifications(true);
      checkReminders();
    });
    row.querySelector(".reminder-edit").addEventListener("click", () => openReminderForm(reminder.id));
    row.querySelector(".reminder-delete").addEventListener("click", () => {
      if (!window.confirm(reminderDisplayName(reminder) + " hatırlatıcısı silinsin mi?")) return;
      writeReminders(reminders.filter(item => item.id !== reminder.id));
      renderReminderList();
      syncNativeNotifications(true);
      renderReminderBanner();
      $("status").textContent = "Hatırlatıcı silindi.";
    });
    root.append(row);
  }
}
function openReminderForm(id = null) {
  const editing = id ? reminders.find(item => item.id === id) : null;
  const reminder = editing || normalizeReminder({kind:"medicine", repeat:"daily", time:"09:00", startDate:todayKey()});
  const form = $("reminderForm");
  if (!form) return;
  form.dataset.id = editing ? editing.id : "";
  form.elements.kind.value = reminder.kind;
  form.elements.repeat.value = reminder.repeat;
  form.elements.time.value = reminder.time;
  form.elements.weekday.value = String(reminder.weekday);
  form.elements.dayOfMonth.value = String(reminder.dayOfMonth);
  form.elements.startDate.value = reminder.startDate;
  form.elements.endDate.value = reminder.endDate || "";
  form.elements.title.value = reminder.title || "";
  form.elements.enabled.checked = reminder.enabled;
  const select = form.elements.medicineId;
  select.innerHTML = "";
  for (const medicine of medicines.filter(m => !m.archived)) {
    const option = document.createElement("option");
    option.value = medicine.id;
    option.textContent = medicine.name;
    select.append(option);
  }
  if (reminder.medicineId && medicines.some(m => m.id === reminder.medicineId)) select.value = reminder.medicineId;
  $("reminderFormTitle").textContent = editing ? "Hatırlatıcıyı düzenle" : "Yeni hatırlatıcı";
  syncReminderFormFields();
  const dialog = $("reminderFormDialog");
  if (dialog && typeof dialog.showModal === "function") dialog.showModal();
}
// Tür/tekrar seçimine göre hangi alanların görüneceğini ayarlar.
function syncReminderFormFields() {
  const form = $("reminderForm");
  if (!form) return;
  const kind = form.elements.kind.value;
  const repeat = form.elements.repeat.value;
  $("reminderMedicineWrap").classList.toggle("hidden", kind !== "medicine");
  $("reminderTitleWrap").classList.toggle("hidden", kind !== "appointment");
  $("reminderWeekdayWrap").classList.toggle("hidden", repeat !== "weekly");
  $("reminderMonthWrap").classList.toggle("hidden", repeat !== "monthly");
  updateReminderSummary();
}
// Canlı özet: seçimlerin sonucunu tek cümlede gösterir (kaydetmeden önce ne olacağı görünür).
function reminderFormSummaryText(form) {
  const kind = form.elements.kind.value;
  const repeat = form.elements.repeat.value;
  const time = form.elements.time.value || "09:00";
  const enabled = form.elements.enabled.checked;
  const shortDate = key => /^\d{4}-\d{2}-\d{2}$/.test(key || "")
    ? key.slice(8, 10) + "." + key.slice(5, 7) + "." + key.slice(0, 4) : "";
  const selected = medicines.find(m => m.id === form.elements.medicineId.value);
  const target = kind === "appointment"
    ? (form.elements.title.value.trim() || "Başlık ekleyin")
    : (selected ? selected.name : "İlaç seçilmedi");
  let when;
  if (repeat === "weekly") when = WEEKDAY_LABELS[Number(form.elements.weekday.value) - 1] + " günleri " + time;
  else if (repeat === "monthly") when = "Her ayın " + (form.elements.dayOfMonth.value || "1") + ". günü " + time;
  else if (repeat === "hourly") when = "Her saat başı :" + String(time.split(":")[1] || "00").padStart(2, "0");
  else when = "Her gün " + time;
  const start = shortDate(form.elements.startDate.value);
  const end = shortDate(form.elements.endDate.value);
  const range = start ? (end ? start + " – " + end : start + "’dan itibaren") : (end ? end + "’e kadar" : "süresiz");
  return [when, target, range].concat(enabled ? [] : ["kapalı"]).join(" · ");
}
function updateReminderSummary() {
  const form = $("reminderForm");
  if (!form) return;
  const box = $("reminderSummary"), out = $("reminderSummaryText");
  if (!box || !out) return;
  out.textContent = reminderFormSummaryText(form);
  box.dataset.state = form.elements.enabled.checked ? "on" : "off";
}
function saveReminderFromForm(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const kind = form.elements.kind.value === "appointment" ? "appointment" : "medicine";
  const medicineId = form.elements.medicineId.value;
  const title = form.elements.title.value.trim();
  if (kind === "medicine" && !medicineId) {
    $("status").textContent = "İlaç hatırlatıcısı için listeden bir ilaç seçin.";
    return;
  }
  if (kind === "appointment" && !title) {
    $("status").textContent = "Randevu hatırlatıcısı için bir başlık girin.";
    form.elements.title.focus();
    return;
  }
  const medicine = medicines.find(m => m.id === medicineId);
  const record = normalizeReminder({
    id: form.dataset.id || undefined,
    kind,
    title: kind === "appointment" ? title : "",
    medicineId: kind === "medicine" ? medicineId : "",
    repeat: form.elements.repeat.value,
    time: form.elements.time.value || "09:00",
    weekday: form.elements.weekday.value,
    dayOfMonth: form.elements.dayOfMonth.value,
    startDate: form.elements.startDate.value || todayKey(),
    endDate: form.elements.endDate.value,
    enabled: form.elements.enabled.checked,
    createdAt: (reminders.find(item => item.id === form.dataset.id) || {}).createdAt
  });
  if (record.endDate && record.endDate < record.startDate) {
    $("status").textContent = "Bitiş tarihi başlangıçtan önce olamaz.";
    return;
  }
  const exists = reminders.some(item => item.id === record.id);
  writeReminders(exists ? reminders.map(item => item.id === record.id ? record : item) : [...reminders, record]);
  $("reminderFormDialog").close();
  form.reset();
  renderReminderList();
  syncNativeNotifications(true);
  checkReminders();
  $("status").textContent = (kind === "appointment" ? "Randevu hatırlatıcısı" : "İlaç hatırlatıcısı")
    + " kaydedildi (" + REPEAT_LABELS[record.repeat] + " · " + record.time + ")" + (medicine && kind === "appointment" ? "" : "") + ".";
}
// --- Alarm penceresi ---
let alarmCurrent = null, alarmToneTimer = null, alarmAudioContext = null;
function startAlarmTone() {
  stopAlarmTone();
  if (!settings.sound) return;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const context = new AudioCtor();
    if (typeof context.resume === "function" && context.state === "suspended") {
      // Tarayıcı/WebView ses bağlamını askıya almışsa devam ettir.
      context.resume().catch(() => {});
    }
    const beep = () => {
      try {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = 880;
        gain.gain.setValueAtTime(0.001, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.55);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start();
        oscillator.stop(context.currentTime + 0.6);
      } catch {}
    };
    beep();
    alarmAudioContext = context;
    alarmToneTimer = window.setInterval(beep, 1500);
  } catch (error) { console.warn("Alarm sesi çalınamadı:", error); }
}
function stopAlarmTone() {
  if (alarmToneTimer) window.clearInterval(alarmToneTimer);
  alarmToneTimer = null;
  try { if (alarmAudioContext && alarmAudioContext.close) alarmAudioContext.close(); } catch {}
  alarmAudioContext = null;
  try { if (navigator.vibrate) navigator.vibrate(0); } catch {}
}
function openAlarm(reminder, at, entry) {
  if (!reminder || !at) return;
  alarmCurrent = {reminder, at, entry: entry || null};
  const dialog = $("alarmDialog");
  if (!dialog) return;
  const snoozes = Math.min(SNOOZE_LIMIT, Number(entry && entry.snooze || 0));
  $("alarmTitle").textContent = reminderAlarmTitle(reminder);
  $("alarmName").textContent = reminderDisplayName(reminder);
  $("alarmWhen").textContent = fmt(at) + " " + timeLabel(at) + " · " + REPEAT_LABELS[reminder.repeat] + " hatırlatıcı";
  $("alarmSnoozeInfo").textContent = snoozes >= SNOOZE_LIMIT
    ? "Erteleme hakkı doldu (" + SNOOZE_LIMIT + "/" + SNOOZE_LIMIT + "). Kullandıysanız işaretleyin."
    : "Erteleme: " + snoozes + "/" + SNOOZE_LIMIT + " · her erteleme " + SNOOZE_MINUTES + " dakika";
  $("alarmSnooze").disabled = snoozes >= SNOOZE_LIMIT;
  $("alarmDone").textContent = reminder.kind === "appointment" ? "Tamam" : "Kullandım";
  if (typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
  startAlarmTone();
  try { if (settings.vibrate && navigator.vibrate) navigator.vibrate([500, 250, 500]); } catch {}
}
function closeAlarm(message) {
  stopAlarmTone();
  alarmCurrent = null;
  const dialog = $("alarmDialog");
  if (dialog && dialog.open) dialog.close();
  if (message) $("status").textContent = message;
  renderReminderBanner();
  renderReminderList();
  // Sırada başka bir alarm varsa kısa bir aradan sonra göster.
  window.setTimeout(checkReminders, 400);
}
function recordAlarmState(state, extra = {}) {
  if (!alarmCurrent) return;
  const {reminder, at, entry} = alarmCurrent;
  const log = readReminderLog();
  log[reminderLogKey(reminder.id, at)] = {
    state,
    snooze: Number(entry && entry.snooze || 0),
    due: at.toISOString(),
    at: Date.now(),
    ...extra
  };
  writeReminderLog(log);
}
function completeAlarm() {
  if (!alarmCurrent) return;
  recordAlarmState("taken");
  closeAlarm(reminderDisplayName(alarmCurrent.reminder) + " için alarm kapatıldı.");
  syncNativeNotifications(true);
}
function snoozeAlarm() {
  if (!alarmCurrent) return;
  const snoozes = Math.min(SNOOZE_LIMIT, Number(alarmCurrent.entry && alarmCurrent.entry.snooze || 0) + 1);
  recordAlarmState("snoozed", {snooze: snoozes, nextAt: Date.now() + SNOOZE_MINUTES * 60000});
  closeAlarm("Alarm " + SNOOZE_MINUTES + " dakika ertelendi (" + snoozes + "/" + SNOOZE_LIMIT + ").");
}
function dismissAlarm() {
  if (!alarmCurrent) return;
  recordAlarmState("skipped");
  closeAlarm("Alarm kapatıldı; ilaç kullanılmadı olarak işaretlendi (uyarı ekranın üstünde kalır).");
}
// Zamanı gelen alarmı açar; 4 erteleme bittiyse hatırlatıcıyı tamamen kapatır.
function checkReminders() {
  // APK'da tam ekran alarm penceresi (Kotlin) çalar; uygulama içi pencere açılmaz.
  if (fullScreenAlarmPlugin()) { renderReminderBanner(); return; }
  if (alarmCurrent) return;
  const dialog = $("alarmDialog");
  if (dialog && dialog.open) return;
  const now = new Date();
  const log = readReminderLog();
  let candidate = null;
  for (const reminder of reminders) {
    if (!reminder.enabled) continue;
    const pending = pendingOccurrence(reminder, now, log);
    if (!pending) continue;
    if (pending.due.getTime() > now.getTime()) continue;
    if (!candidate || pending.due.getTime() < candidate.due.getTime()) candidate = {...pending, reminder};
  }
  renderReminderBanner();
  if (!candidate) return;
  const snoozes = Number(candidate.entry && candidate.entry.snooze || 0);
  if (snoozes >= SNOOZE_LIMIT) {
    // "En fazla 4 erteleme" doldu: alarm bir daha çalmaz.
    const key = reminderLogKey(candidate.reminder.id, candidate.at);
    log[key] = {...(log[key] || {}), state:"missed", snooze: snoozes, due: candidate.at.toISOString(), at: Date.now()};
    writeReminderLog(log);
    renderReminderBanner();
    return;
  }
  openAlarm(candidate.reminder, candidate.at, candidate.entry);
}
// Yakın dönemde çalması gereken alarmlar (planlı zamanlar + sürmekte olan ertelemeler).
function reminderAlarmSchedule(from, to) {
  const log = readReminderLog();
  const out = [];
  const seen = new Set();
  const push = (reminder, ringAt, occurrence, snooze) => {
    if (ringAt.getTime() <= Date.now()) return;
    const key = reminder.id + "|" + occurrenceKey(occurrence) + "@" + ringAt.getTime();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({reminder, at: ringAt, occurrence, snooze: Number(snooze || 0)});
  };
  for (const reminder of reminders) {
    if (!reminder.enabled) continue;
    for (const at of occurrencesBetween(reminder, from, to)) {
      const entry = log[reminderLogKey(reminder.id, at)];
      if (entry && TERMINAL_STATES.includes(entry.state)) continue;
      // Ertelenen doz aşağıdaki döngüde kendi zamanıyla eklenir.
      if (entry && entry.state === "snoozed" && entry.nextAt) continue;
      push(reminder, at, at, 0);
    }
  }
  for (const [key, entry] of Object.entries(log)) {
    if (!entry || entry.state !== "snoozed" || !entry.nextAt) continue;
    const next = new Date(Number(entry.nextAt));
    if (next < from || next > to) continue;
    const [reminderId, occurrence] = String(key).split("|");
    const reminder = reminders.find(item => item.id === reminderId);
    const occurrenceAt = parseOccurrenceKey(occurrence);
    if (!reminder || !reminder.enabled || !occurrenceAt) continue;
    push(reminder, next, occurrenceAt, entry.snooze);
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 48);
}
// Yerel bildirimler (tam ekran alarm eklentisi olmayan ortamlar için).
function reminderNotificationsForNative(from, to) {
  return reminderAlarmSchedule(from, to).map(item => ({
    id: notificationIdFor("reminder|" + item.reminder.id + "|" + occurrenceKey(item.occurrence)),
    title: reminderAlarmTitle(item.reminder),
    body: reminderDisplayName(item.reminder) + " · " + timeLabel(item.occurrence) + ". Uygulamayı açıp " + SNOOZE_MINUTES + " dakika erteleyebilirsiniz.",
    schedule: {at: item.at, allowWhileIdle: true},
    actionTypeId: DOSE_ACTION_TYPE,
    silent: !settings.sound,
    extra: {reminderId: item.reminder.id, occurrenceKey: occurrenceKey(item.occurrence)}
  }));
}
// ---- Tam ekran alarm (özel Android Kotlin servisi) ----------------------
// APK'da kilit ekranı üzerinde açılan alarm penceresi; uygulama kapalıyken de çalar.
function fullScreenAlarmPlugin() {
  const capacitor = window.Capacitor;
  if (!capacitor || typeof capacitor.isNativePlatform !== "function" || !capacitor.isNativePlatform()) return null;
  const plugin = capacitor.Plugins && capacitor.Plugins.FullScreenAlarm;
  return plugin && typeof plugin.schedule === "function" ? plugin : null;
}
let fullAlarmSyncAt = 0, fullAlarmSyncRunning = false;
async function syncFullScreenAlarms(force = false) {
  const plugin = fullScreenAlarmPlugin();
  if (!plugin) return 0;
  if (!force && (fullAlarmSyncRunning || Date.now() - fullAlarmSyncAt < NATIVE_SYNC_INTERVAL)) return 0;
  fullAlarmSyncRunning = true;
  try {
    const schedule = settings.notificationsEnabled ? reminderAlarmSchedule(new Date(), new Date(Date.now() + 7 * 86400000)) : [];
    const alarms = schedule.map(item => ({
      // Aynı dozun ertelemeleri aynı kimliği kullanır; zamanı "at" belirler.
      id: item.reminder.id + "|" + occurrenceKey(item.occurrence),
      at: item.at.getTime(),
      title: reminderAlarmTitle(item.reminder),
      body: reminderDisplayName(item.reminder) + " · " + timeLabel(item.occurrence),
      sound: settings.sound,
      vibrate: settings.vibrate,
      snooze: item.snooze,
      doneLabel: item.reminder.kind === "appointment" ? "Tamam" : "Kullandım"
    }));
    try { await plugin.cancelAll(); } catch (error) { console.warn("Eski tam ekran alarmlar temizlenemedi:", error); }
    if (!alarms.length) { fullAlarmSyncAt = Date.now(); return 0; }
    const result = await plugin.schedule({alarms});
    fullAlarmSyncAt = Date.now();
    return result && Number.isFinite(Number(result.count)) ? Number(result.count) : alarms.length;
  } catch (error) {
    console.warn("Tam ekran alarmlar planlanamadı:", error);
    return 0;
  } finally {
    fullAlarmSyncRunning = false;
  }
}
// Alarm penceresinde verilen kararları (Kullandım / 5 dk ertele / Kapat) kayda işler.
let consumingAlarmActions = false;
async function consumeNativeAlarmActions() {
  const plugin = fullScreenAlarmPlugin();
  if (!plugin || typeof plugin.consumeActions !== "function" || consumingAlarmActions) return 0;
  consumingAlarmActions = true;
  try {
    const result = await plugin.consumeActions();
    const actions = result && Array.isArray(result.actions) ? result.actions : [];
    if (!actions.length) return 0;
    const log = readReminderLog();
    let changed = 0;
    for (const action of actions) {
      const [reminderId, occurrence] = String(action && action.id || "").split("|");
      const at = parseOccurrenceKey(occurrence);
      if (!reminderId || !at) continue;
      const key = reminderLogKey(reminderId, at);
      const previous = log[key] || {};
      const snooze = Number(previous.snooze || 0);
      const base = {due: at.toISOString(), at: Date.now()};
      if (action.action === "taken") log[key] = {state:"taken", snooze, ...base};
      else if (action.action === "missed") log[key] = {state:"missed", snooze: Math.max(SNOOZE_LIMIT, snooze), ...base};
      else if (action.action === "snoozed") log[key] = {state:"snoozed", snooze: Math.min(SNOOZE_LIMIT, snooze + 1), nextAt: Date.now() + SNOOZE_MINUTES * 60000, ...base};
      else log[key] = {state:"skipped", snooze, ...base};
      changed++;
    }
    if (!changed) return 0;
    writeReminderLog(log);
    renderReminderBanner();
    renderReminderList();
    syncFullScreenAlarms(true);
    $("status").textContent = "Alarm yanıtı kaydedildi.";
    return changed;
  } catch (error) {
    console.warn("Alarm yanıtları okunamadı:", error);
    return 0;
  } finally {
    consumingAlarmActions = false;
  }
}
// Webdeki (Commons) sonuçlar arasından seçilen fotoğraf, ilaç kimliğine bağlanır.
function readWebPhotos() {
  try {
    const value = JSON.parse(localStorage.getItem(WEB_PHOTO_STORE) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function writeWebPhoto(id, url) {
  const store = readWebPhotos();
  if (url) store[id] = url; else delete store[id];
  try { localStorage.setItem(WEB_PHOTO_STORE, JSON.stringify(store)); } catch {}
}
function webPhotoFor(id) {
  return id ? readWebPhotos()[id] || "" : "";
}
// --- İlaç Fotoğrafı penceresi (webde arama + kameradan/galeriden/dosyalardan ekleme) ---
let photoDialogMedicineId = "";
const rowThumbHolder = id => document.querySelector('.medicine-row[data-medicine-id="' + id + '"] .medicine-thumb');
function revealRowPhoto(id, holder, source) {
  if (holder) mountThumb(holder, id, source);
}
// Pencere başlığı ve mesajları için ortak ad.
const PHOTO_LABEL = "İlaç fotoğrafı";
function hasPhoto(id) {
  return Boolean(id && (webPhotoFor(id) || photoBlobs.get(id)));
}
function openPhotoDialog(id) {
  const medicine = medicines.find(m => m.id === id);
  if (!medicine) return;
  photoDialogMedicineId = id;
  const dialog = $("photoDialog");
  if (!dialog) return;
  hideAddMenu();
  $("photoMedicine").textContent = medicine.name;
  // Arama metni marka adıyla dolar; dozaj/form ekleri Commons'ta sonucu düşürdüğü için eklenmez.
  $("photoQuery").value = medicineBrand(medicine.name) || medicine.name;
  $("photoResults").innerHTML = "";
  $("photoStatus").textContent = hasPhoto(id)
    ? "Bu ilacın fotoğrafı kayıtlı. Yeni bir fotoğraf seçebilir veya kaldırabilirsiniz."
    : "Webde arayın ya da \u201cEkle\u201d ile kameradan, galeriden, dosyalardan fotoğraf ekleyin.";
  $("photoRemove").classList.toggle("hidden", !hasPhoto(id));
  offerFilterSkip(0);
  photoRejected = [];
  updatePhotoSearchLink($("photoQuery").value);
  const urlInput = $("photoUrl");
  if (urlInput) urlInput.value = "";
  if (typeof dialog.showModal === "function") dialog.showModal();
}
// Dozaj/form/ölçü sözcükleri arama metninden atılır: "PROGRAF 1 MG 50 KAPSUL" → "PROGRAF".
const PHOTO_NOISE_WORDS = /^(mg|mcg|gr|g|ml|iu|tablet|tableti|kapsul|kapsulu|surup|suruplu|susu|damla|ampul|flakon|krem|merhem|jel|sprey|solusyon|film|kapli|kaplı|iceren|ve|ile)$/;
function photoSearchQueries(name, typed) {
  const queries = [];
  const push = value => {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    if (text.length < 3) return;
    if (queries.some(item => foldText(item) === foldText(text))) return;
    queries.push(text);
  };
  push(typed);
  const brand = medicineBrand(name);
  push(brand);
  const words = foldText(name).split(" ")
    .filter(word => word && !PHOTO_NOISE_WORDS.test(word) && !/^\d+([.,]\d+)?$/.test(word));
  push(words.slice(0, 3).join(" "));
  push(brand + " ilaç kutusu");
  push(brand + " kutu");
  push(brand + " medicine box");
  return queries.slice(0, 6);
}
// Arama sonuçlarında ilaç kutusu yerine çıkan ilgisiz görselleri (eski gazete/kitap
// sayfaları, gravürler, haritalar, logolar…) elemek için kullanılan kalıplar.
const PHOTO_JUNK_WORDS = /(zeitung|newspaper|book|kitap|manuscript|handschrift|engraving|gravur|etching|woodcut|postcard|kartpostal|letter|mektup|map|harita|painting|drawing|cizim|stamp|pul|diagram|chart|grafik|poster|magazine|dergi|journal|archive|arsiv|document|belge|seite|blatt|illustration|portrait|portre|anatom|skeleton|structure|formula|molekul|molecule)/;
// Kutu/ambalaj ipuçları: marka adı geçen sonuçlar arasında kutu fotoğrafını öne çıkarır.
const PHOTO_BOX_WORDS = /(kutu|box|karton|ambalaj|package|packaging|tablet|kapsul|blister|ampul|flakon|prospektus|ilac|medicin|pharma)/;
// Marka/ürün adından arama anahtarı üretir ("PANTPAS 40 MG ENTERIK KAPLI TABLET" → pantpas).
function photoBrandTokens(name, typed) {
  const words = [medicineBrand(name), typed].map(foldText).join(" ").split(" ")
    .filter(word => word.length >= 4 && !PHOTO_NOISE_WORDS.test(word) && !/\d/.test(word));
  return [...new Set(words)].slice(0, 4);
}
// Sonucun markayla ilgisi var mı, kutu fotoğrafına mı benziyor, ilgisiz mi?
function photoRelevance(item, tokens) {
  const hay = foldText(item.title) + " " + foldText(item.url);
  const brand = tokens.some(token => token && hay.includes(token));
  const junk = PHOTO_JUNK_WORDS.test(hay);
  const box = PHOTO_BOX_WORDS.test(hay);
  return {brand, junk, box, score: (brand ? 4 : 0) + (box ? 2 : 0) - (junk ? 8 : 0)};
}
// Wikipedia maddesinin baş görseli: bilinen markalarda çoğu zaman kutu fotoğrafıdır.
async function searchWikipediaPhoto(query) {
  const endpoint = "https://tr.wikipedia.org/w/api.php?action=query&format=json&origin=*"
    + "&prop=pageimages&piprop=thumbnail&pithumbsize=400&redirects=1&titles=" + encodeURIComponent(query);
  const response = await fetch(endpoint, {credentials:"omit"});
  if (!response || !response.ok) return [];
  const data = await response.json();
  const pages = data && data.query && data.query.pages ? Object.values(data.query.pages) : [];
  const items = [];
  for (const page of pages) {
    const url = page && page.thumbnail && page.thumbnail.source;
    if (!url || !/^https?:/i.test(String(url))) continue;
    if (/\.(svg|pdf|ogv|webm|ogg|tif|tiff|djvu)(\?|$)/i.test(String(url))) continue;
    items.push({url:String(url), title:String(page.title || ""), source:"Wikipedia"});
  }
  return items;
}
// Son çare: CORS köprüsü üzerinden DuckDuckGo görselleri. Türkçe ilaç kutuları
// Commons'ta bulunmadığı için bu kaynak, arama motorundaki kutu fotoğraflarına erişir.
// CORS köprüleri: sırayla denenir, biri çökerse diğeri devralır.
const PHOTO_PROXIES = [
  url => "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(url),
  url => "https://api.allorigins.win/raw?url=" + encodeURIComponent(url),
  url => "https://api.cors.lol/?url=" + encodeURIComponent(url),
  url => "https://corsproxy.io/?url=" + encodeURIComponent(url)
];
const PHOTO_PROXY_TIMEOUT = 9000;
async function fetchTextViaProxy(target) {
  for (const build of PHOTO_PROXIES) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), PHOTO_PROXY_TIMEOUT) : 0;
    try {
      const response = await fetch(build(target), {credentials:"omit", signal: controller ? controller.signal : undefined});
      if (!response || !response.ok || typeof response.text !== "function") continue;
      const text = await response.text();
      if (text && text.length > 40) return text;
    } catch (error) { /* sıradaki köprü denenir */ }
    finally { if (timer) window.clearTimeout(timer); }
  }
  return "";
}
// Bing görsel arama sonuç sayfası (sunucuda üretilen HTML, CORS köprüsüyle okunur).
// Kartlardaki m="{...}" alanında murl (tam boy) ve turl (Bing küçük görseli) bulunur.
async function searchBingPhotos(query, limit = 24) {
  const html = await fetchTextViaProxy("https://www.bing.com/images/search?q=" + encodeURIComponent(query)
    + "&first=1&count=35&adlt=off&qft=+filterui:photo-photo");
  if (!html) return [];
  const decode = value => String(value)
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const items = [], seen = new Set();
  // Bing kartları m="..." (bazen m='...') içinde JSON taşır; iki biçim de denenir.
  const pattern = /\bm=(?:"([^"]+)"|'([^']+)')/g;
  let match;
  while ((match = pattern.exec(html)) && items.length < limit) {
    let data = null;
    try { data = JSON.parse(decode(match[1] || match[2] || "")); } catch (error) { continue; }
    const full = String(data && (data.murl || data.turl) || "");
    const thumb = String(data && (data.turl || data.murl) || "");
    if (!/^https?:/i.test(full) || !/^https?:/i.test(thumb)) continue;
    if (seen.has(full)) continue;
    seen.add(full);
    items.push({url: thumb, full, title: String(data.t || ""), source: "Bing"});
  }
  return items;
}
async function searchDuckDuckGoPhotos(query, limit = 30) {
  const page = await fetchTextViaProxy("https://duckduckgo.com/?q=" + encodeURIComponent(query) + "&iax=images&ia=images");
  const token = (page.match(/vqd=["']?([\d-]+)["']?/) || [])[1];
  if (!token) return [];
  const body = await fetchTextViaProxy("https://duckduckgo.com/i.js?l=wt-wt&o=json&q=" + encodeURIComponent(query)
    + "&vqd=" + token + "&f=,,,&p=1");
  let data = null;
  try { data = JSON.parse(body); } catch (error) { return []; }
  const list = data && Array.isArray(data.results) ? data.results : [];
  const items = [];
  for (const item of list.slice(0, limit)) {
    const url = item && (item.thumbnail || item.image);
    if (!url || !/^https?:/i.test(String(url))) continue;
    items.push({url:String(url), title:String(item.title || ""), source:"DuckDuckGo"});
  }
  return items;
}
// Wikimedia Commons (dosya ad alanı) araması.
async function searchCommonsPhotos(query, limit = 16) {
  const endpoint = "https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*"
    + "&generator=search&gsrnamespace=6&gsrlimit=" + limit
    + "&gsrsearch=" + encodeURIComponent(query)
    + "&prop=imageinfo&iiprop=url&iiurlwidth=320";
  const response = await fetch(endpoint, {credentials:"omit"});
  if (!response || !response.ok) throw new Error("Arama başarısız (" + (response && response.status) + ").");
  const data = await response.json();
  const pages = data && data.query && data.query.pages ? Object.values(data.query.pages) : [];
  const items = [];
  for (const page of pages) {
    const info = page && Array.isArray(page.imageinfo) ? page.imageinfo[0] : null;
    const url = info && (info.thumburl || info.url);
    if (!url) continue;
    if (!/^https?:/i.test(String(url))) continue;
    if (/\.(svg|pdf|ogv|webm|ogg|tif|tiff|djvu)(\?|$)/i.test(String(url))) continue;
    items.push({url:String(url), title:String(page.title || "").replace(/^File:/, ""), source:"Commons"});
  }
  return items;
}
// Commons yetersiz kaldığında açık lisanslı görsel dizini Openverse denenir.
async function searchOpenversePhotos(query, limit = 16) {
  const endpoint = "https://api.openverse.org/v1/images/?q=" + encodeURIComponent(query)
    + "&page_size=" + limit + "&mature=false";
  const response = await fetch(endpoint, {credentials:"omit"});
  if (!response || !response.ok) return [];
  const data = await response.json();
  const list = data && Array.isArray(data.results) ? data.results : [];
  const items = [];
  for (const item of list) {
    const url = item && (item.thumbnail || item.url);
    if (!url || !/^https?:/i.test(String(url))) continue;
    items.push({url:String(url), title:String(item.title || item.creator || "").slice(0, 120), source:"Openverse"});
  }
  return items;
}
// Sonuç kartlarını çizer (hem süzgeçli hem "süzgeci atla" listesi için).
function renderPhotoGrid(items) {
  const results = $("photoResults");
  if (!results) return;
  results.innerHTML = "";
  for (const item of items.slice(0, 16)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "photo-result";
    button.title = item.title + (item.source ? " (" + item.source + ")" : "");
    const image = document.createElement("img");
    image.src = item.url;
    image.alt = item.title;
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    // Görsel açılmazsa (site sıcak bağlantıya izin vermiyor) kart sessizce boş kalmasın.
    image.addEventListener("error", () => {
      button.classList.add("broken");
      button.textContent = "Görsel açılamadı";
      button.disabled = false;
    }, {once: true});
    button.append(image);
    button.addEventListener("click", () => {
      const id = photoDialogMedicineId;
      writeWebPhoto(id, item.url);
      revealRowPhoto(id, rowThumbHolder(id), {url: item.url});
      $("photoDialog").close();
      $("status").textContent = PHOTO_LABEL + " webden seçildi ve kaydedildi.";
    });
    results.append(button);
  }
}
// Süzgeç hiçbir sonucu beğenmediyse kullanıcı yine de ham listeyi görebilsin.
let photoRejected = [];
function offerFilterSkip(count) {
  const button = $("photoForce");
  if (!button) return;
  button.classList.toggle("hidden", count <= 0);
  button.textContent = count ? "Süzgeci atla · " + count + " sonucu göster" : "";
}
function updatePhotoSearchLink(query) {
  const link = $("photoOpenSearch");
  if (!link) return;
  link.href = "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(query || "");
}
async function searchPhotos() {
  const typed = String($("photoQuery").value || "").trim();
  const results = $("photoResults");
  if (!typed) { $("photoStatus").textContent = "Aramak için bir ilaç adı yazın."; return; }
  results.innerHTML = "";
  offerFilterSkip(0);
  photoRejected = [];
  updatePhotoSearchLink(typed);
  $("photoStatus").textContent = "Aranıyor…";
  const medicine = medicines.find(m => m.id === photoDialogMedicineId);
  const queries = photoSearchQueries(medicine ? medicine.name : "", typed);
  const tokens = photoBrandTokens(medicine ? medicine.name : "", typed);
  const found = [];
  const seen = new Set();
  const sources = new Set();
  let usedQuery = "", filtered = 0;
  // Yalnızca marka adı geçen ve ilgisiz sayılmayan görseller kabul edilir;
  // böylece "PANTPAS" aramasında eski kitap/gazete sayfaları listelenmez.
  const add = (items, query) => {
    for (const item of items) {
      const key = String(item.url).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const relevance = photoRelevance(item, tokens);
      if (!relevance.brand || relevance.junk) {
        filtered += 1;
        if (photoRejected.length < 24) photoRejected.push({...item, score: relevance.score});
        continue;
      }
      found.push({...item, score: relevance.score});
      if (item.source) sources.add(item.source);
      if (!usedQuery) usedQuery = query;
    }
  };
  const attempt = async (label, work) => {
    try { return await work(); }
    catch (error) { console.warn(label + " araması başarısız:", error); return []; }
  };
  try {
    if (typeof fetch !== "function") throw new Error("Bu ortamda ağ yok.");
    // 1) Wikipedia madde görseli (marka adıyla).
    for (const query of queries.slice(0, 1)) {
      add(await attempt("Wikipedia", () => searchWikipediaPhoto(query)), query);
    }
    // 2) Wikimedia Commons dosya aramaları.
    if (found.length < 8) {
      for (const query of queries) {
        add(await attempt("Commons", () => searchCommonsPhotos(query, 24)), query);
        if (found.length >= 8) break;
      }
    }
    // 3) Bing görselleri (CORS köprüsü): Türkçe ilaç kutuları için en geniş kaynak.
    if (found.length < 4) {
      for (const query of queries) {
        add(await attempt("Bing", () => searchBingPhotos(query)), query);
        if (found.length >= 8) break;
      }
    }
    // 4) Arama motoru yedeği (DuckDuckGo, CORS köprüsü).
    if (!found.length) {
      for (const query of queries.slice(0, 3)) {
        add(await attempt("DuckDuckGo", () => searchDuckDuckGoPhotos(query)), query);
        if (found.length) break;
      }
    }
    // 5) Açık lisanslı görsel dizini (Openverse).
    if (!found.length) {
      for (const query of queries.slice(0, 2)) {
        add(await attempt("Openverse", () => searchOpenversePhotos(query, 24)), query);
        if (found.length) break;
      }
    }
    if (!found.length) {
      offerFilterSkip(photoRejected.length);
      $("photoStatus").textContent = photoRejected.length
        ? "Marka/kutu süzgecine uyan görsel bulunamadı (" + filtered + " sonuç elendi). Yine de bakmak için aşağıdaki düğmeyi kullanın ya da bağlantıdan ekleyin."
        : "Webde sonuç bulunamadı. Farklı bir ad deneyin, bilinen bir görsel bağlantısı yapıştırın ya da \u201cEkle\u201d ile kameradan, galeriden, dosyalardan fotoğraf ekleyin.";
      return;
    }
    found.sort((a, b) => b.score - a.score);
    const shown = found.slice(0, 16);
    offerFilterSkip(0);
    $("photoStatus").textContent = shown.length + " kutu fotoğrafı"
      + (usedQuery ? " \u00ab" + usedQuery + "\u00bb" : "")
      + (sources.size ? " · " + [...sources].join(", ") : "")
      + (filtered ? " (" + filtered + " ilgisiz sonuç elendi)" : "")
      + " \u2014 kullanmak istediğiniz fotoğrafa dokunun.";
    renderPhotoGrid(shown);
  } catch (error) {
    console.warn("Fotoğraf araması başarısız:", error);
    $("photoStatus").textContent = "Arama yapılamadı: " + (error.message || error);
  }
}
// Bağlantıdan fotoğraf ekleme: kullanıcı kendi bulduğu görselin adresini yapıştırır.
function addPhotoFromUrl() {
  const input = $("photoUrl");
  const value = String(input && input.value || "").trim();
  if (!/^https?:\/\//i.test(value)) {
    $("photoStatus").textContent = "Görsel bağlantısı http:// veya https:// ile başlamalı.";
    return;
  }
  const id = photoDialogMedicineId;
  writeWebPhoto(id, value);
  revealRowPhoto(id, rowThumbHolder(id), {url: value});
  if (input) input.value = "";
  $("photoDialog").close();
  $("status").textContent = PHOTO_LABEL + " bağlantıdan eklendi.";
}
async function addPhotoFromFile(file) {
  if (!file || !photoDialogMedicineId) return;
  if (!/^image\//.test(file.type || "")) {
    $("photoStatus").textContent = "Yalnızca resim dosyası seçebilirsiniz.";
    return;
  }
  if (file.size > PHOTO_LIMIT) {
    $("photoStatus").textContent = "Fotoğraf " + Math.round(PHOTO_LIMIT / 1048576) + " MB sınırını aşıyor.";
    return;
  }
  try {
    const id = photoDialogMedicineId;
    await putMedicinePhoto(id, file);
    photoBlobs.set(id, {name:file.name, type:file.type, size:file.size, at:Date.now(), blob:file});
    revealRowPhoto(id, rowThumbHolder(id), {blob: file});
    $("photoDialog").close();
    $("status").textContent = PHOTO_LABEL + " bu cihaza kaydedildi.";
  } catch (error) {
    console.warn("Fotoğraf kaydedilemedi:", error);
    $("photoStatus").textContent = "Fotoğraf kaydedilemedi: " + (error.message || error);
  }
}
function openRemindersDialog() {
  hideAddMenu();
  renderReminderList();
  const dialog = $("reminderDialog");
  if (dialog && typeof dialog.showModal === "function") dialog.showModal();
}
$("openReminders").addEventListener("click", openRemindersDialog);
$("addReminder").addEventListener("click", openRemindersDialog);
$("closeReminders").addEventListener("click", () => $("reminderDialog").close());
$("reminderDialog").addEventListener("click", event => {
  if (event.target === $("reminderDialog")) $("reminderDialog").close();
});
$("newReminder").addEventListener("click", () => openReminderForm());
$("cancelReminder").addEventListener("click", () => { $("reminderFormDialog").close(); $("reminderForm").reset(); });
$("reminderFormDialog").addEventListener("click", event => {
  if (event.target === $("reminderFormDialog")) $("reminderFormDialog").close();
});
$("reminderForm").addEventListener("submit", saveReminderFromForm);
$("reminderForm").elements.kind.addEventListener("change", syncReminderFormFields);
$("reminderForm").elements.repeat.addEventListener("change", syncReminderFormFields);
// Her değişiklikte özet tazelenir (yazarken de: randevu başlığı, tarih, ilaç).
$("reminderForm").addEventListener("input", updateReminderSummary);
$("reminderForm").addEventListener("change", updateReminderSummary);
// Hızlı saat düğmeleri: tek dokunuşla saati doldurur.
$("reminderForm").querySelectorAll(".rf-chip").forEach(button => {
  button.addEventListener("click", () => {
    $("reminderForm").elements.time.value = button.dataset.time;
    updateReminderSummary();
    $("reminderForm").elements.time.focus();
  });
});
$("alarmDone").addEventListener("click", completeAlarm);
$("alarmSnooze").addEventListener("click", snoozeAlarm);
$("alarmClose").addEventListener("click", dismissAlarm);
$("alarmDialog").addEventListener("cancel", event => { event.preventDefault(); dismissAlarm(); });
$("closePhoto").addEventListener("click", () => $("photoDialog").close());
$("photoDialog").addEventListener("click", event => {
  if (event.target === $("photoDialog")) $("photoDialog").close();
});
$("photoSearch").addEventListener("click", searchPhotos);
$("photoQuery").addEventListener("keydown", event => {
  if (event.key === "Enter") { event.preventDefault(); searchPhotos(); }
});
$("photoQuery").addEventListener("input", () => updatePhotoSearchLink($("photoQuery").value));
// Süzgeç hiçbir sonucu beğenmediyse ham liste gösterilir (kullanıcı karar verir).
$("photoForce").addEventListener("click", () => {
  if (!photoRejected.length) return;
  const items = [...photoRejected].sort((a, b) => b.score - a.score);
  renderPhotoGrid(items);
  $("photoStatus").textContent = items.length + " süzgeçsiz sonuç gösteriliyor — ilaç kutusuna uygun olanı seçin.";
  offerFilterSkip(0);
});
// Bağlantıdan ekleme: yapıştırılan görsel adresi doğrudan kaydedilir.
$("photoUrlAdd").addEventListener("click", addPhotoFromUrl);
$("photoUrl").addEventListener("keydown", event => {
  if (event.key === "Enter") { event.preventDefault(); addPhotoFromUrl(); }
});
// "Ekle" menüsü: kameradan / galeriden / dosyalardan
for (const [inputId, menuButtonId] of [["photoCamera","photoFromCamera"],["photoFile","photoFromGallery"],["photoFiles","photoFromFiles"]]) {
  $(menuButtonId).addEventListener("click", () => {
    hideAddMenu();
    $(inputId).click();
  });
  $(inputId).addEventListener("change", event => {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    addPhotoFromFile(file);
  });
}
$("photoRemove").addEventListener("click", async () => {
  if (!photoDialogMedicineId) return;
  const id = photoDialogMedicineId;
  try { await deleteMedicinePhoto(id); }
  catch (error) { console.warn("Fotoğraf silinemedi:", error); }
  writeWebPhoto(id, "");
  photoBlobs.set(id, null);
  clearPhotoUrl(id);
  resetThumb(rowThumbHolder(id));
  $("photoRemove").classList.add("hidden");
  $("status").textContent = PHOTO_LABEL + " kaldırıldı.";
});
function bindReminderNotificationAction() {
  const plugin = nativeNotificationsPlugin();
  if (!plugin || typeof plugin.addListener !== "function") return;
  try {
    plugin.addListener("localNotificationActionPerformed", event => {
      const extra = event && event.notification && event.notification.extra;
      if (!extra || !extra.reminderId) return;
      const reminder = reminders.find(item => item.id === extra.reminderId);
      const at = parseOccurrenceKey(extra.occurrenceKey);
      if (!reminder || !at) return;
      // "Aldım" / "Ertele" düğmelerine basıldıysa uygulamayı açmadan kaydet.
      if (event.actionId === "take") { markDose(reminder, at, "taken"); return; }
      if (event.actionId === "snooze") { snoozeDose(reminder, at, SNOOZE_ACTION_MINUTES); return; }
      openAlarm(reminder, at, readReminderLog()[reminderLogKey(reminder.id, at)] || null);
    });
  } catch (error) { console.warn("Bildirim tıklaması dinlenemedi:", error); }
}

// Durum filtresi çipleri: tümü / acil (≤3 gün) / yakın (≤7 gün) / süresi geçen.
let statusFilter = readStoredChoice(FILTER_STORE, FILTER_KEYS, "all");
// Çiplerin etkin durumunu (aria-pressed dahil) seçili filtreye göre günceller.
function applyStatusFilterChips() {
  for (const chip of document.querySelectorAll("#filterChips .filter-chip")) {
    const active = (chip.dataset.filter || "all") === statusFilter;
    chip.classList.toggle("active", active);
    chip.setAttribute("aria-pressed", active ? "true" : "false");
  }
}
function matchesStatusFilter(m, filter = statusFilter) {
  if (filter === "all") return true;
  const status = medicineStatus(m);
  if (!status) return false;
  if (filter === "urgent") return status.days <= 3;
  if (filter === "soon") return status.days >= 0 && status.days <= 7;
  if (filter === "expired") return status.days < 0;
  return true;
}
function matchesSearch(m) {
  const query = foldText(searchQuery);
  return !query || foldText(m.name).includes(query);
}
// Satırdaki durum rozeti: ilacın bitişine kalan gün (aciliyete göre renk).
// daysUntil() yukarıda tanımlı (alarm paneliyle aynı hesap).
function medicineStatus(m) {
  const end = actualEnd(m) || parseDateValue(m.prescribedEndDate);
  const days = daysUntil(end);
  if (days === null) return null;
  const label = days < 0 ? "Süresi geçti" : days === 0 ? "Bugün bitiyor" : days + " gün kaldı";
  const tone = days <= 3 ? "urgent" : days <= 7 ? "warn" : days <= 14 ? "soon" : "ok";
  return {label, tone, days};
}
function renderMenuSummary() {
  const node = $("menuSummary");
  if (!node) return;
  const active = medicines.filter(m => !m.archived);
  const urgent = active.filter(m => {
    const status = medicineStatus(m);
    return status && status.tone === "urgent";
  }).length;
  node.textContent = active.length
    ? active.length + " ilaç takipte · " + (urgent ? urgent + " acil" : "acil yok")
    : "Henüz ilaç eklenmedi";
  node.dataset.tone = urgent ? "urgent" : (active.length ? "ok" : "empty");
}
function render() {
  renderTodaySummary();
  renderMenuSummary();
  const root = $("medicineList"); root.innerHTML = "";
  const sortSelect = $("sortMedicines");
  if (sortSelect && sortSelect.value !== sortKey) sortSelect.value = sortKey;
  const inView = medicines.filter(m => Boolean(m.archived) === showingArchive);
  const visible = sortForDisplay(inView.filter(m => matchesSearch(m) && matchesStatusFilter(m)));
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, currentPage), pageCount);
  const pageItems = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  selectedIds = new Set([...selectedIds].filter(id => inView.some(m => m.id === id)));
  const archivedCount = medicines.filter(m => m.archived).length;
  const archiveLabel = $("archiveViewLabel"), archiveCount = $("archiveCount");
  if (archiveLabel) archiveLabel.textContent = showingArchive ? "Aktif ilaçlar" : "Arşiv";
  if (archiveCount) {
    archiveCount.textContent = showingArchive || !archivedCount ? "" : String(archivedCount);
    archiveCount.classList.toggle("hidden", showingArchive || archivedCount === 0);
  }
  $("archiveView").title = showingArchive ? "Aktif ilaçlara dön" : "Arşivlenmiş ilaçları göster";
  $("archiveView").setAttribute("aria-label", showingArchive
    ? "Aktif ilaçlara dön"
    : (archivedCount ? "Arşivlenmiş ilaçları göster (" + archivedCount + ")" : "Arşivlenmiş ilaçları göster"));
  $("bulkArchive").textContent = showingArchive ? "Geri al" : "Arşivle";
  $("bulkArchive").title = showingArchive ? "Seçili ilaçları arşivden çıkar" : "Seçili ilaçları arşive kaldır";
  $("bulkArchive").setAttribute("aria-label", showingArchive ? "Seçili ilaçları arşivden çıkar" : "Seçili ilaçları arşive kaldır");
  $("bulkDelete").disabled = selectedIds.size === 0;
  $("bulkArchive").disabled = selectedIds.size === 0;
  $("menuArchive").disabled = selectedIds.size === 0;
  $("menuArchiveLabel").textContent = showingArchive ? "Geri al" : "Arşivle";
  $("menuArchiveHint").textContent = showingArchive
    ? "Seçili ilaçları arşivden çıkar"
    : (selectedIds.size ? selectedIds.size + " ilaç seçili" : "Önce satırlardan ilaç seçin");
  renderSelectionBar();
  $("selectAll").checked = pageItems.length > 0 && pageItems.every(m => selectedIds.has(m.id));
  $("selectAll").indeterminate = pageItems.some(m => selectedIds.has(m.id)) && !$("selectAll").checked;
  const pager = $("pagination");
  pager.innerHTML = "";
  pager.classList.toggle("hidden", visible.length <= PAGE_SIZE);
  if (visible.length > PAGE_SIZE) {
    const addPageButton = (label, page, disabled = false, active = false) => {
      const button = document.createElement("button");
      button.type = "button"; button.textContent = label; button.disabled = disabled;
      if (active) button.setAttribute("aria-current", "page");
      button.addEventListener("click", () => { currentPage = page; render(); });
      pager.append(button);
    };
    addPageButton("Önceki", currentPage - 1, currentPage === 1);
    const pages = [...new Set([1, pageCount, currentPage - 1, currentPage, currentPage + 1])]
      .filter(page => page >= 1 && page <= pageCount).sort((x, y) => x - y);
    let previous = 0;
    for (const page of pages) {
      if (previous && page - previous > 1) {
        const dots = document.createElement("span"); dots.className = "page-ellipsis"; dots.textContent = "…"; pager.append(dots);
      }
      addPageButton(String(page), page, false, page === currentPage);
      previous = page;
    }
    addPageButton("Sonraki", currentPage + 1, currentPage === pageCount);
  }
  if (!visible.length) {
    const narrowed = Boolean(searchQuery) || statusFilter !== "all";
    const message = searchQuery
      ? "“" + searchQuery + "” ile eşleşen ilaç yok."
      : statusFilter !== "all" ? "Bu filtreye uyan ilaç yok."
      : showingArchive ? 'Arşivde ilaç bulunmuyor.' : 'Henüz ilaç kaydı yok.';
    // Arama/filtre yokken boş liste bir çağrıya dönüşür: tek dokunuşla ilk ilaç eklenir.
    const withAction = !narrowed && !showingArchive;
    root.innerHTML = '<div class="empty-state">'
      + '<span class="empty-icon" aria-hidden="true">' + (narrowed ? "🔍" : "💊") + '</span>'
      + '<p class="empty-title">' + esc(message) + '</p>'
      + (withAction
        ? '<p class="empty-hint">İlk ilacını ekleyerek stok ve doz takibine başla.</p>'
          + '<button type="button" class="empty-add primary">İlk ilacını ekle</button>'
        : '<p class="empty-hint">Arama veya filtreyi temizleyip yeniden dene.</p>')
      + '</div>';
    if (withAction) root.querySelector(".empty-add").addEventListener("click", () => openMedicine(null));
    return;
  }
  const thumbs = [];
  pageItems.forEach(m => {
    const row = document.createElement("article"); row.className = "medicine-row"; row.dataset.medicineId = m.id;
    const actual = actualEnd(m),isExpanded=expandedMedicineId===m.id;
    // Kartın sol şeridi ve stok çubuğu durum tonuna göre renklenir.
    const rowStatus = medicineStatus(m);
    row.dataset.tone = rowStatus ? rowStatus.tone : "none";
    const dailyUse = Number(m.dailyUse) || 0;
    const stockLeft = Number(m.stock) || 0;
    const stockDays = dailyUse > 0 ? stockLeft / dailyUse : null;
    const meterWidth = stockDays === null ? 100 : Math.max(4, Math.min(100, Math.round(stockDays / 30 * 100)));
    // Kompakt görünümde kalan gün halkası (kart görünümünde gizli).
    const ringDays = rowStatus ? rowStatus.days : null;
    const ringPct = ringDays === null ? 0 : Math.max(6, Math.min(100, Math.round(Math.abs(ringDays) / 30 * 100)));
    row.innerHTML = '<div class="row-head"><label class="medicine-select"><input type="checkbox" class="medicine-check" '+(selectedIds.has(m.id)?'checked':'')+' aria-label="'+esc(m.name)+' seç"></label><div style="min-width:0;flex:1"><div class="medicine-title-line"><button type="button" class="medicine-title medicine-title-toggle" aria-expanded="'+isExpanded+'" aria-label="'+esc(m.name)+' ayrıntıları">'+esc(m.name)+'</button>'+(medicineStatus(m)?'<span class="medicine-badge '+medicineStatus(m).tone+'">'+esc(medicineStatus(m).label)+'</span>':'')
      +(rowStatus?'<span class="days-ring" data-tone="'+rowStatus.tone+'" style="--pct:'+ringPct+'" aria-hidden="true"><span class="days-ring-inner"><b>'+(ringDays<0?'!':ringDays)+'</b><small>'+(ringDays<0?'geçti':'gün')+'</small></span></span>':'')+'<button type="button" class="medicine-thumb" aria-label="İlaç fotoğrafı ekle" title="İlaç fotoğrafı ekle"><span class="thumb-plus" aria-hidden="true">＋</span></button></div><div class="stock-meter" aria-hidden="true"><span style="width:'+meterWidth+'%"></span></div><div class="medicine-metas"><div class="medicine-meta"><span class="medicine-meta-label">Reçete Tarihi</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+esc(m.prescriptionDate||"—")+'</span></div><div class="medicine-meta end"><span class="medicine-meta-label">Doz Bitiş Tarihi</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+esc(m.prescribedEndDate||"—")+'</span></div><div class="medicine-meta actual"><span class="medicine-meta-label">Mevcut Doz Bitiş Tarihi</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+fmt(actual)+'</span></div><div class="medicine-meta stock-line"><span class="medicine-meta-label">Mevcut İlaç Miktarı</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+esc(m.stock??0)+'</span></div><div class="medicine-meta use-line"><span class="medicine-meta-label">Günlük Kullanım Miktarı</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+esc(m.dailyUse??0)+'</span></div></div></div><button type="button" class="expand" aria-label="İlaç işlemleri" aria-expanded="'+isExpanded+'">⌄</button></div><div class="details '+(isExpanded?'':'hidden')+'"><div class="medicine-actions"><button type="button" class="edit secondary">Düzenle</button><button type="button" class="stock-add secondary">＋ Stok ekle</button><button type="button" class="stock-minus secondary">−1 doz</button>'+(showingArchive?'<button type="button" class="restore secondary">Arşivden çıkar</button>':'<button type="button" class="delete danger">Sil</button>')+'</div></div>';
    const details = row.querySelector(".details");
    const toggleDetails=()=>{
      const opening=details.classList.contains("hidden");
      document.querySelectorAll(".medicine-row .details").forEach(el=>el.classList.add("hidden"));
      document.querySelectorAll(".medicine-row .expand,.medicine-title-toggle").forEach(el=>el.setAttribute("aria-expanded","false"));
      if(opening){details.classList.remove("hidden");expandedMedicineId=m.id;row.querySelector(".expand").setAttribute("aria-expanded","true");row.querySelector(".medicine-title-toggle").setAttribute("aria-expanded","true");}
      else expandedMedicineId=null;
    };
    row.querySelector(".row-head").addEventListener("click",event=>{
      if(event.target.closest(".medicine-select")) return;
      if(swipeIgnoreClick()) return;
      toggleDetails();
    });
    row.querySelector(".medicine-check").addEventListener("change", event => {
      if (event.target.checked) selectedIds.add(m.id); else selectedIds.delete(m.id);
      render();
    });
    row.querySelector(".edit").addEventListener("click", () => openMedicine(m.id));
    row.querySelector(".stock-add").addEventListener("click", event => {
      event.stopPropagation();
      const daily = Number(m.dailyUse) || 0;
      const suggested = daily > 0 ? Math.round(daily * 30) : 30;
      const input = typeof window.prompt === "function" ? window.prompt("Eklenecek miktar (doz/adet):", String(suggested)) : null;
      const amount = Number(String(input || "").replace(",", "."));
      if (!Number.isFinite(amount) || amount <= 0) return;
      const stock = adjustStock(m.id, amount);
      $("status").textContent = m.name + " stoğuna " + amount + " eklendi. Güncel: " + stock + ".";
    });
    row.querySelector(".stock-minus").addEventListener("click", event => {
      event.stopPropagation();
      const stock = adjustStock(m.id, -1);
      $("status").textContent = m.name + " stoğundan 1 doz düşüldü. Güncel: " + stock + ".";
    });
    if (showingArchive) {
      row.querySelector(".restore").addEventListener("click", () => {
        medicines = medicines.map(item => item.id === m.id ? {...item, archived:false} : item);
        selectedIds.delete(m.id); save();
      });
    } else {
      row.querySelector(".delete").addEventListener("click", () => {
        if (!window.confirm(m.name + " adlı ilacı kalıcı olarak silmek istediğinize emin misiniz?")) return;
        medicines = medicines.filter(item => item.id !== m.id);
        selectedIds.delete(m.id); save();
        $("status").textContent = m.name + " listeden silindi.";
      });
    }
    root.append(row);
    const holder = row.querySelector(".medicine-thumb");
    if (holder) {
      // Görsel alanına dokunmak her zaman "İlaç Fotoğrafı" penceresini açar; satır genişlemez.
      holder.addEventListener("click", event => {
        event.stopPropagation();
        openPhotoDialog(m.id);
      });
      thumbs.push({id:m.id, name:m.name, holder});
    }
  });
  if (thumbs.length) loadMedicineImages(thumbs);
}
// ---- Tur 20: tümünü seç kutusu gerçek bir aç/kapa düğmesi ---------------
// Karar, kutunun anlık checked değerine değil SEÇİMİN kendisine bakar: hepsi
// seçiliyse temizler, değilse tümünü seçer. Böylece etiket (label) üzerinden
// gelen dokunuş kutuyu ikinci kez çevirse bile davranış şaşmaz; aynı dokunuşta
// iki olay (click + change) gelirse 80 ms içinde ikincisi yok sayılır.
function toggleSelectAll() {
  const visible = medicines.filter(m => Boolean(m.archived) === showingArchive);
  const pageItems = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const allSelected = pageItems.length > 0 && pageItems.every(m => selectedIds.has(m.id));
  if (allSelected) pageItems.forEach(m => selectedIds.delete(m.id));
  else pageItems.forEach(m => selectedIds.add(m.id));
  render();
  $("status").textContent = allSelected
    ? "Seçim kaldırıldı."
    : pageItems.length + " ilaç seçildi.";
}
// Tıklamada tarayıcı kutuyu zaten çevirir; biz yalnızca SEÇİME bakıp listeyi
// güncelliyoruz. render() kutunun son hâlini seçime göre yeniden yazar.
let selectAllClickedAt = 0;
$("selectAll").addEventListener("click", () => {
  selectAllClickedAt = Date.now();
  toggleSelectAll();
});
// Yalnızca change gönderen yardımcı teknolojiler için (aynı dokunuşta ikinci kez
// tetiklenmesin diye 300 ms koruması var).
$("selectAll").addEventListener("change", () => {
  if (Date.now() - selectAllClickedAt < 300) return;
  toggleSelectAll();
});
// Listeyi ekrandaki sıralama anahtarına göre dizer (PDF çıktısı da aynı sırayı kullanır).
function sortForDisplay(list) {
  if (!sortKey) return [...list];
  const dateForSort = m => sortKey === "actualEnd" ? actualEnd(m) : parseDateValue(m[sortKey]);
  return [...list].sort((a, b) => {
    const da = dateForSort(a), db = dateForSort(b);
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return da.getTime() - db.getTime();
  });
}
$("searchInput").addEventListener("input", event => {
  searchQuery = String(event.target.value || "");
  currentPage = 1;
  render();
});
$("searchInput").addEventListener("search", event => {
  if (String(event.target.value || "") === "") { searchQuery = ""; currentPage = 1; render(); }
});
// Filtre çipleri: tıklanan çip etkin olur, diğerleri pasifleşir.
for (const chip of document.querySelectorAll("#filterChips .filter-chip")) {
  chip.addEventListener("click", () => {
    statusFilter = chip.dataset.filter || "all";
    writeStoredChoice(FILTER_STORE, statusFilter);
    applyStatusFilterChips();
    currentPage = 1;
    render();
  });
}
// Açılışta son seçilen filtre çiplere yansır.
applyStatusFilterChips();
// ---- Tur 19: ana ekran düğmesi -----------------------------------------
// ☰ düğmesinin sağındaki ev simgesi: arama, filtre, sıralama ve arşiv görünümünü
// sıfırlar; seçimleri temizler, menüleri kapatır ve listeyi başa alır.
function goHomeScreen() {
  searchQuery = "";
  if ($("searchInput")) $("searchInput").value = "";
  statusFilter = "all";
  writeStoredChoice(FILTER_STORE, statusFilter);
  applyStatusFilterChips();
  sortKey = "actualEnd";
  writeStoredChoice(SORT_STORE, sortKey);
  if ($("sortMedicines")) $("sortMedicines").value = sortKey;
  showingArchive = false;
  selectedIds.clear();
  if ($("selectAll")) $("selectAll").checked = false;
  currentPage = 1;
  setMenuOpen(false);
  hideAddMenu();
  render();
  checkMedicineAlerts();
  try { window.scrollTo({top: 0, behavior: "smooth"}); } catch (error) { window.scrollTo(0, 0); }
  $("status").textContent = "Ana ekran: arama ve filtreler sıfırlandı.";
}
$("homeButton").addEventListener("click", goHomeScreen);
$("todaySummaryOpen").addEventListener("click", openHistory);
$("undoButton").addEventListener("click", () => {
  const action = undoAction;
  hideUndo();
  if (action) action();
});
bindSwipeToDelete();
$("sortMedicines").addEventListener("change", event => {
  sortKey = SORT_KEYS.includes(event.target.value) ? event.target.value : "actualEnd";
  writeStoredChoice(SORT_STORE, sortKey);
  currentPage = 1;
  render();
});
$("archiveView").addEventListener("click", () => {
  showingArchive = !showingArchive;
  currentPage = 1;
  selectedIds.clear();
  $("selectAll").checked = false;render();
});
$("bulkDelete").addEventListener("click", () => {
  const chosen = medicines.filter(m => selectedIds.has(m.id));
  if(!chosen.length) return;
  const message = showingArchive ? chosen.length+" arşivlenmiş ilaç kalıcı olarak silinsin mi?" : chosen.length+" ilaç kalıcı olarak silinsin mi?";
  if(!window.confirm(message)) return;
  const removed = medicines.filter(m => selectedIds.has(m.id));
  medicines = medicines.filter(m => !selectedIds.has(m.id));
  currentPage = Math.min(currentPage, Math.max(1, Math.ceil(medicines.filter(m => Boolean(m.archived) === showingArchive).length / PAGE_SIZE)));
  selectedIds.clear(); save();
  $("status").textContent = chosen.length+" ilaç silindi.";
  // Toplu silme de geri alınabilir.
  showUndo(chosen.length + " ilaç silindi.", () => {
    medicines = [...medicines, ...removed];
    save();
    $("status").textContent = chosen.length + " ilaç geri getirildi.";
  });
});
function archiveSelected() {
  const chosen = medicines.filter(m => selectedIds.has(m.id));
  if (!chosen.length) { $("status").textContent = "Önce ilaç seçin."; return; }
  const nextArchived = !showingArchive;
  currentPage = 1;
  medicines = medicines.map(m => selectedIds.has(m.id) ? {...m,archived:nextArchived} : m);
  selectedIds.clear(); save();
  $("status").textContent = chosen.length+(nextArchived?" ilaç arşive kaldırıldı.":" ilaç arşivden çıkarıldı.");
}
$("bulkArchive").addEventListener("click", archiveSelected);
$("menuArchive").addEventListener("click", archiveSelected);
function openMedicine(id = null) {
  editingId=id;
  const m=medicines.find(x=>x.id===id)||{name:"",prescriptionDate:"",prescribedEndDate:"",stock:0,dailyUse:0};
  const form=$("medicineForm");
  form.elements.name.value=m.name;form.elements.prescriptionDate.value=m.prescriptionDate;
  form.elements.prescribedEndDate.value=m.prescribedEndDate;form.elements.stock.value=m.stock;form.elements.dailyUse.value=m.dailyUse;
  $("dialogTitle").textContent=id?"İlaç bilgilerini düzenle":"İlaç ekle";$("medicineDialog").showModal();
}
// Açılır menüler: sağ alttaki "+" düğmesi (yukarı açılır) ve fotoğraf penceresindeki "Ekle".
const TOOLBAR_MENUS = [
  {trigger: "addMedicine", menu: "addMenu", place: "arc"},
  {trigger: "photoAdd", menu: "photoAddMenu", place: "below"}
];
// "+" menüsü düğmenin soluna doğru açılır: tüm seçeneklerin SOL kenarı en üstteki
// seçenekle (Hatırlatıcı) aynı hizada durur, aralarındaki boşluk eşittir.
// Böylece seçenekler Hatırlatıcı'nın altına sola dayalı bir sütun gibi yayılır.
const MENU_BASE_OFFSET = 26;   // ilk seçeneğin alt kenarı FAB merkezinin bu kadar üstünde
const MENU_GAP = 12;           // iki seçenek arasındaki dikey boşluk
const MENU_TOP_LIMIT = 96;     // üst çubuk + durum çubuğu için ayrılan yer
const MENU_RIGHT_OFFSET = 38;  // seçeneklerin sağ kenarı FAB merkezine bu kadar uzak
function layoutAddMenu(menu, trigger) {
  const items = [...menu.querySelectorAll("button")];
  if (!items.length) return;
  const rect = trigger.getBoundingClientRect();
  const viewWidth = window.innerWidth || 360;
  const viewHeight = window.innerHeight || 640;
  const centerX = rect.left + rect.width / 2 || viewWidth - 45;
  const centerY = rect.top + rect.height / 2 || viewHeight - 47;
  // Ölçülemeyen ortamlarda (jsdom) etiket uzunluğundan genişlik tahmin edilir.
  const sizes = items.map(item => ({
    width: item.offsetWidth || (String(item.textContent || "").trim().length * 9 + 32),
    height: item.offsetHeight || 44
  }));
  const pillHeight = Math.max(...sizes.map(size => size.height));
  const pillWidth = Math.max(...sizes.map(size => size.width));
  const room = centerY - MENU_TOP_LIMIT - MENU_BASE_OFFSET - pillHeight;
  const step = Math.max(pillHeight + 4,
    Math.min(pillHeight + MENU_GAP, items.length > 1 ? room / (items.length - 1) : pillHeight + MENU_GAP));
  // Dar ekranda sağ kenar, en geniş seçenek ekran dışına taşmayacak kadar içeri alınır.
  const rightOffset = Math.max(14, Math.min(MENU_RIGHT_OFFSET, centerX - pillWidth - 12));
  items.forEach((item, index) => {
    // Yatay: sol kenarlar aynı hizada; en geniş seçenek (Hatırlatıcı) düğmeye en yakın.
    const dx = -(rightOffset + pillWidth - sizes[index].width);
    item.style.setProperty("--dx", Math.round(dx) + "px");
    // Dikey: her seçenek bir öncekinin tam üstünde, arada sabit boşluk.
    item.style.setProperty("--dy", -Math.round(MENU_BASE_OFFSET + index * step) + "px");
    item.style.setProperty("--delay", (index * 45) + "ms");
  });
}
function positionMenu(menu, trigger, place) {
  if (!menu || !trigger || menu.classList.contains("hidden")) return;
  if (place === "arc") { layoutAddMenu(menu, trigger); return; }
  const rect = trigger.getBoundingClientRect();
  const margin = 12;
  const width = Math.min(270, Math.max(180, window.innerWidth - margin * 2));
  menu.style.width = width + "px";
  menu.style.maxHeight = Math.max(140, Math.min(window.innerHeight * 0.7, 420)) + "px";
  const menuHeight = menu.offsetHeight;
  const left = Math.max(margin, Math.min(rect.right - width, window.innerWidth - width - margin));
  let top;
  if (place === "above") {
    top = rect.top - menuHeight - 8;
    if (top < margin) top = Math.max(margin, Math.min(rect.bottom + 8, window.innerHeight - menuHeight - margin));
    if (!menuHeight) top = Math.max(margin, rect.top - 8 - 200);
  } else {
    top = rect.bottom + 8;
    if (top + menuHeight > window.innerHeight - margin) top = Math.max(margin, rect.top - menuHeight - 8);
  }
  menu.style.left = left + "px";
  menu.style.top = top + "px";
}
function positionAddMenu() {
  TOOLBAR_MENUS.forEach(item => positionMenu($(item.menu), $(item.trigger), item.place));
}
function hideToolbarMenu(triggerId, menuId) {
  const menu = $(menuId), trigger = $(triggerId);
  if (!menu || !trigger) return;
  menu.classList.add("hidden");
  menu.removeAttribute("data-open");
  trigger.setAttribute("aria-expanded","false");
}
function hideAddMenu() {
  TOOLBAR_MENUS.forEach(item => hideToolbarMenu(item.trigger, item.menu));
}
TOOLBAR_MENUS.forEach(item => {
  const menu = $(item.menu), trigger = $(item.trigger);
  if (!menu || !trigger) return;
  trigger.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    const willOpen = menu.classList.contains("hidden");
    hideAddMenu();
    if (willOpen) {
      menu.classList.remove("hidden");
      trigger.setAttribute("aria-expanded","true");
      positionMenu(menu, trigger, item.place);
      if (item.place === "arc") {
        // Önce kapalı durumu boyanır, sonra açık duruma geçilir: yay animasyonu görünür.
        menu.removeAttribute("data-open");
        void menu.offsetWidth;
        menu.setAttribute("data-open", "true");
      }
    }
  });
  // Menüdeki bir işlem seçilince menü kapanır.
  menu.addEventListener("click", event => {
    event.stopPropagation();
    if (event.target.closest("button")) hideAddMenu();
  });
});
window.addEventListener("resize", positionAddMenu);
window.addEventListener("scroll", positionAddMenu, true);
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  hideAddMenu();
  const menu = $("sideMenu");
  if (menu && !menu.classList.contains("hidden")) setMenuOpen(false);
});
document.addEventListener("click", event => {
  if (!event.target.closest(".add-menu-wrap") && !event.target.closest(".fab-wrap")) hideAddMenu();
});
// ---- Üst çubuk, menü çekmecesi ve seçim çubuğu --------------------------
// Sürüm bilgisi index.html'deki manifest bağlantısındaki ?v= parametresinden okunur
// (tek kaynak: version.json, node tools/set-version.mjs ile güncellenir).
function appVersion() {
  const link = document.querySelector('link[rel="manifest"]');
  const match = link && /[?&]v=([^&]+)/.exec(link.getAttribute("href") || "");
  return match ? match[1] : "";
}
const APP_VERSION = appVersion();
function applyVersionLabels() {
  const label = APP_VERSION ? "v" + APP_VERSION : "";
  for (const id of ["appVersion", "menuVersion", "contactVersion"]) {
    const node = $(id);
    if (node) node.textContent = label || "sürüm bilinmiyor";
  }
}
function menuIsOpen() {
  const menu = $("sideMenu");
  return Boolean(menu && !menu.classList.contains("hidden"));
}
function setMenuOpen(open) {
  const menu = $("sideMenu"), backdrop = $("menuBackdrop"), trigger = $("openMenu");
  if (!menu || !backdrop) return;
  menu.classList.toggle("hidden", !open);
  backdrop.classList.toggle("hidden", !open);
  menu.setAttribute("aria-hidden", open ? "false" : "true");
  if (trigger) trigger.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) hideAddMenu();
}
$("openMenu").addEventListener("click", event => {
  event.preventDefault();
  event.stopPropagation();
  setMenuOpen(!menuIsOpen());
});
$("menuBackdrop").addEventListener("click", () => setMenuOpen(false));
$("sideMenu").addEventListener("click", event => {
  if (event.target.closest("button")) setMenuOpen(false);
});
// Seçim yapılınca görünen çubuk: N seçili · Arşivle · Sil · Vazgeç
function renderSelectionBar() {
  const bar = $("selectionBar"), count = $("selectionCount");
  if (!bar) return;
  bar.classList.toggle("hidden", selectedIds.size === 0);
  if (count) count.textContent = selectedIds.size + " seçili";
}
$("clearSelection").addEventListener("click", () => {
  selectedIds.clear();
  $("selectAll").checked = false;
  render();
});
// "+" menüsü: PDF ve Görsel aynı dosya girişini kullanır (kabul edilen tür değişir).
function importFile(accept) {
  hideAddMenu();
  const input = $("fileInput");
  if (!input) return;
  input.accept = accept;
  input.click();
}
$("importDocument").addEventListener("click", () => importFile(
  ".pdf,application/pdf,.xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
));
$("importImage").addEventListener("click", () => importFile("image/*"));
// ---- Karekod / barkod okuma ---------------------------------------------
// Tarayıcının (Android WebView / Chrome) BarcodeDetector API'si kullanılır; yoksa uyarı verilir.
let scanStream = null, scanTimer = 0, scanDetector = null;
function scanSupported() {
  return typeof window.BarcodeDetector === "function"
    && Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function");
}
function stopScanner() {
  if (scanTimer) { window.clearInterval(scanTimer); scanTimer = 0; }
  if (scanStream) {
    try { scanStream.getTracks().forEach(track => track.stop()); } catch (error) { /* yok sayılır */ }
    scanStream = null;
  }
  const video = $("scanVideo");
  if (video && video.srcObject) {
    try { video.pause(); } catch (error) { /* yok sayılır */ }
    video.srcObject = null;
  }
}
function finishScan(value) {
  stopScanner();
  $("scanDialog").close();
  $("status").textContent = "Karekod okundu: " + value;
  openMedicine();
  const form = $("medicineForm");
  if (form && !String(form.elements.name.value || "").trim()) form.elements.name.value = value;
}
async function openScanner() {
  hideAddMenu();
  const dialog = $("scanDialog");
  if (!dialog) return;
  $("scanStatus").textContent = "";
  if (typeof dialog.showModal === "function") dialog.showModal();
  if (!scanSupported()) {
    $("scanStatus").textContent = "Bu cihaz/tarayıcı karekod okumayı desteklemiyor. \u201cManuel ekle\u201d ile devam edebilirsiniz.";
    return;
  }
  try {
    const formats = ["ean_13", "ean_8", "code_128", "upc_a", "upc_e", "itf", "qr_code"];
    try { scanDetector = new window.BarcodeDetector({formats}); }
    catch (error) { scanDetector = new window.BarcodeDetector(); }
  } catch (error) {
    scanDetector = null;
  }
  if (!scanDetector) {
    $("scanStatus").textContent = "Karekod okuyucu başlatılamadı. \u201cManuel ekle\u201d ile devam edebilirsiniz.";
    return;
  }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({video: {facingMode: "environment"}});
  } catch (error) {
    $("scanStatus").textContent = "Kamera açılamadı: " + (error.message || error) + " \u00b7 \u201cManuel ekle\u201d ile devam edebilirsiniz.";
    return;
  }
  const video = $("scanVideo");
  if (!video) { stopScanner(); return; }
  video.srcObject = scanStream;
  try { await video.play(); } catch (error) { /* otomatik oynatma engellenirse yoksayılır */ }
  $("scanStatus").textContent = "Barkod/karekod aranıyor…";
  scanTimer = window.setInterval(async () => {
    if (!scanDetector || !video.videoWidth) return;
    try {
      const codes = await scanDetector.detect(video);
      const first = Array.isArray(codes) ? codes.find(item => item && String(item.rawValue || "").trim()) : null;
      if (first) finishScan(String(first.rawValue).trim());
    } catch (error) { /* tek kare hatası yok sayılır */ }
  }, 400);
}
$("scanBarcode").addEventListener("click", openScanner);
$("scanClose").addEventListener("click", () => { stopScanner(); $("scanDialog").close(); });
$("scanManual").addEventListener("click", () => { stopScanner(); $("scanDialog").close(); openMedicine(); });
$("scanDialog").addEventListener("close", stopScanner);
// ---- İletişim -----------------------------------------------------------
// E-posta yerine GitHub sorun sayfası kullanılır: kayıt, sürüm ve cihaz bilgisi
// kullanıcı tarafından eklenir; uygulama hiçbir veri göndermez.
const CONTACT_ISSUES_URL = "https://github.com/ozzkkk/ilachatirlatici/issues/new";
if ($("contactIssues")) $("contactIssues").setAttribute("href", CONTACT_ISSUES_URL);
$("contactSupport").addEventListener("click", () => {
  hideAddMenu();
  applyVersionLabels();
  const dialog = $("contactDialog");
  if (dialog && typeof dialog.showModal === "function") dialog.showModal();
});
$("contactClose").addEventListener("click", () => $("contactDialog").close());
$("manualAdd").addEventListener("click", () => { hideAddMenu(); openMedicine(); });
$("cancelMedicine").addEventListener("click", () => {
  $("medicineDialog").close(); $("medicineForm").reset(); editingId = null;
});
$("medicineDialog").addEventListener("click", event => {
  if (event.target === $("medicineDialog")) $("medicineDialog").close();
});
$("medicineForm").addEventListener("submit",event=>{
  if(event.submitter&&event.submitter.value!=="save")return;
  event.preventDefault();
  const form=event.currentTarget,data={
    name:form.elements.name.value.trim(),prescriptionDate:form.elements.prescriptionDate.value.trim(),
    prescribedEndDate:form.elements.prescribedEndDate.value.trim(),
    stock:Number(form.elements.stock.value),dailyUse:Number(form.elements.dailyUse.value)
  };
  if(!data.name){form.elements.name.focus();return;}
  for(const [label,value] of [["Reçete tarihi",data.prescriptionDate],["Doz bitiş tarihi",data.prescribedEndDate]]) {
    if(value&&!parseDateValue(value)){$("status").textContent=label+" geçerli değil. GG.AA.YYYY biçiminde girin.";return;}
  }
  if(!Number.isFinite(data.stock)||data.stock<0||!Number.isFinite(data.dailyUse)||data.dailyUse<0){
    $("status").textContent="Mevcut miktar ve günlük kullanım sıfır veya daha büyük olmalıdır.";return;
  }
  const normalizedName=normalizeMedicineName(data.name);
  const duplicate=medicines.find(m=>m.id!==editingId&&normalizeMedicineName(m.name)===normalizedName);
  if(duplicate){
    $("status").textContent="Bu ilaç zaten listede"+(duplicate.archived?" (arşivde)":"")+" bulunuyor. Mevcut kaydı düzenleyebilir veya arşivden çıkarabilirsiniz.";
    form.elements.name.focus();return;
  }
  const old=medicines.find(m=>m.id===editingId);
  if(old){
    const changed=Number(old.stock)!==data.stock||Number(old.dailyUse)!==data.dailyUse;
    medicines=medicines.map(m=>m.id===editingId?{...m,...data,stockUpdatedAt:changed?stockBoundaryKey(m):(m.stockUpdatedAt||stockBoundaryKey(m))}:m);
  } else {
    medicines.push({id:uid(),...data,stockUpdatedAt:stockBoundaryKey(null),archived:false});
    showingArchive=false;currentPage=Math.max(1,Math.ceil(medicines.filter(m=>!m.archived).length/PAGE_SIZE));
  }
  save();$("medicineDialog").close();form.reset();editingId=null;
});
function normalizeOcrText(value) {
  return String(value||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i").toUpperCase().replace(/[^A-Z0-9./-]+/g," ").trim();
}
// DİKKAT: data.lines / data.words alanları Tesseract.js v5 API'sidir. v6+ yalnızca
// data.blocks döndürdüğü için index.html'deki sürüm 5.1.1 olarak sabitlenmiştir;
// yükseltme yapılacaksa bu fonksiyon blocks yapısına göre yeniden yazılmalıdır.
function findMedicineAnchors(data, imageWidth) {
  const anchors=[];
  const addAnchor=(y)=>{if(Number.isFinite(y)&&y>=0)anchors.push(Math.max(0,Math.round(y-10)));};
  // Prefer Tesseract's line-level boxes: "İlaç Adı" may be one OCR word or two.
  for(const line of (data.lines||[])) {
    const text=normalizeOcrText(line.text);
    if(/\bILAC\s*ADI\b/.test(text) && (line.bbox?.x0??0)<imageWidth*0.45) addAnchor(line.bbox?.y0??0);
  }
  // Fallback: combine words that share approximately the same baseline.
  if(!anchors.length) {
    const words=(data.words||[]).filter(w=>w?.bbox).sort((a,b)=>a.bbox.y0-b.bbox.y0||a.bbox.x0-b.bbox.x0);
    const rows=[];
    for(const word of words) {
      let row=rows.find(r=>Math.abs(r.y-word.bbox.y0)<Math.max(14,(word.bbox.y1-word.bbox.y0)*0.65));
      if(!row){row={y:word.bbox.y0,x:word.bbox.x0,words:[]};rows.push(row);}
      row.words.push(word);
    }
    for(const row of rows) {
      row.words.sort((a,b)=>a.bbox.x0-b.bbox.x0);
      const text=normalizeOcrText(row.words.map(w=>w.text).join(" "));
      if(/\bILAC\s*ADI\b/.test(text)&&row.x<imageWidth*0.45)addAnchor(row.y);
    }
  }
  return anchors.sort((a,b)=>a-b).filter((y,i,list)=>i===0||y-list[i-1]>12);
}
function parseMedicineCrop(text) {
  const lines=String(text||"").split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  let name="",prescriptionDate="",prescribedEndDate="",expectName=false,expectPrescription=false,expectEnd=false;
  const datePattern=/\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/;
  for(const line of lines) {
    const normalized=normalizeOcrText(line);
    const date=line.match(datePattern)?.[0]?.replace(/[/-]/g,".")||"";
    if(/\bILAC\s*ADI\b/.test(normalized)) {
      const match=line.match(/(?:İlaç|Ilac|ILAC)\s*(?:Adı|Adi|ADI)\s*/i);
      name=(match?line.slice(match.index+match[0].length):"").trim();
      expectName=!name;
    } else if(expectName && !date && !/RECETE|TARIHI|DOZ|BITIS/.test(normalized)) {
      name=line;expectName=false;
    }
    if(normalized.includes("RECETE")&&normalized.includes("TARIHI")) {
      if(date)prescriptionDate=date;else expectPrescription=true;
    } else if(normalized.includes("DOZ")&&normalized.includes("BITIS")&&normalized.includes("TARIHI")) {
      if(date)prescribedEndDate=date;else expectEnd=true;
    } else if(date) {
      if(expectPrescription&&!prescriptionDate){prescriptionDate=date;expectPrescription=false;}
      else if(expectEnd&&!prescribedEndDate){prescribedEndDate=date;expectEnd=false;}
    }
  }
  if(!name&&!prescriptionDate&&!prescribedEndDate)return null;
  return {name:name.replace(/\s+/g," ").trim(),prescriptionDate,prescribedEndDate};
}
function showReview() {
  $("review").classList.remove("hidden");$("ocrCount").textContent=pending.length+" kayıt";$("reviewRows").innerHTML="";
  pending.forEach((m,i)=>{
    const item=document.createElement("div");item.className="ocr-row";const missing=[];
    if(!m.name)missing.push("ilaç adı");if(!m.prescriptionDate)missing.push("reçete tarihi");if(!m.prescribedEndDate)missing.push("doz bitiş tarihi");
    item.innerHTML='<label>İlaç adı<input data-i="'+i+'" data-k="name" value="'+esc(m.name)+'"></label><label>Reçete tarihi<input data-i="'+i+'" data-k="prescriptionDate" value="'+esc(m.prescriptionDate)+'" placeholder="GG.AA.YYYY"></label><label>Doz bitiş tarihi<input data-i="'+i+'" data-k="prescribedEndDate" value="'+esc(m.prescribedEndDate)+'" placeholder="GG.AA.YYYY"></label><label>Mevcut miktar<input type="number" min="0" step="0.5" data-i="'+i+'" data-k="stock" value="'+esc(m.stock??0)+'"></label><label>Günlük kullanım<input type="number" min="0" step="0.5" data-i="'+i+'" data-k="dailyUse" value="'+esc(m.dailyUse??0)+'"></label>'+(missing.length?'<p class="hint ocr-warning">Kontrol gerekli: '+esc(missing.join(", "))+' okunamadı. Bu satırı kaydetmeden önce doğrulayın.</p>':"");
    $("reviewRows").append(item);
  });
}
$("reviewRows").addEventListener("input",event=>{
  const el=event.target;if(el.dataset.i!==undefined){const i=Number(el.dataset.i),k=el.dataset.k;pending[i][k]=["stock","dailyUse"].includes(k)?Number(el.value):el.value;}
});
$("cancelReview").addEventListener("click",()=>{$("review").classList.add("hidden");pending=[];});
$("saveReview").addEventListener("click",()=>{
  const finalFilter=filterNewMedicines(pending);
  const valid=finalFilter.unique;
  const duplicateCount=finalFilter.skipped;
  if(duplicateCount)pendingSkippedDuplicates+=duplicateCount;
  if(!valid.length){
    $("review").classList.add("hidden");pending=[];
    $("status").textContent=duplicateCount
      ? "Yeni ilaç kaydedilmedi. "+duplicateCount+" tekrar kayıt atlandı."
      : "Kaydetmek için en az bir ilaç adı gerekli.";
    return;
  }
  for(const m of valid){
    for(const [label,value] of [["Reçete tarihi",m.prescriptionDate],["Doz bitiş tarihi",m.prescribedEndDate]])if(value&&!parseDateValue(value)){$("status").textContent=label+" geçerli değil. OCR satırlarını kontrol edin.";return;}
    if(!Number.isFinite(Number(m.stock))||Number(m.stock)<0||!Number.isFinite(Number(m.dailyUse))||Number(m.dailyUse)<0){$("status").textContent="Miktar alanlarında geçersiz değer var.";return;}
  }
  valid.forEach(m=>medicines.push({id:uid(),name:String(m.name).trim(),prescriptionDate:String(m.prescriptionDate||"").trim(),prescribedEndDate:String(m.prescribedEndDate||"").trim(),stock:Number(m.stock)||0,dailyUse:Number(m.dailyUse)||0,stockUpdatedAt:stockBoundaryKey(null),archived:false}));
  showingArchive=false;currentPage=Math.max(1,Math.ceil(medicines.filter(m=>!m.archived).length/PAGE_SIZE));
  save();pending=[];$("review").classList.add("hidden");$("status").textContent=valid.length+" yeni ilaç kaydedildi."+(pendingSkippedDuplicates? " "+pendingSkippedDuplicates+" tekrar kayıt atlandı.":"");
});
async function createOcrWorker() {
  const worker=await Tesseract.createWorker("tur+eng",1,{logger:m=>{
    if(m.status==="recognizing text")$("status").textContent="Görsel taranıyor: %"+Math.round((m.progress||0)*100);
  }});
  await worker.setParameters({tessedit_pageseg_mode:"6"});
  return worker;
}
async function extractMedicinesFromCanvas(canvas,worker) {
  const full=await worker.recognize(canvas),anchors=findMedicineAnchors(full.data,canvas.width),found=[];
  for(let i=0;i<anchors.length;i++){
    const top=Math.max(0,anchors[i]),bottom=i+1<anchors.length?Math.max(top+40,anchors[i+1]-8):canvas.height;
    const crop=document.createElement("canvas");crop.width=canvas.width*2;crop.height=Math.max(1,(bottom-top)*2);
    const ctx=crop.getContext("2d");if(!ctx)throw new Error("Satır kırpma alanı oluşturulamadı.");
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    ctx.drawImage(canvas,0,top,canvas.width,bottom-top,0,0,crop.width,crop.height);
    const result=await worker.recognize(crop),parsed=parseMedicineCrop(result.data.text);
    if(parsed)found.push({...parsed,stock:0,dailyUse:0});
    $("status").textContent="İlaç satırları okunuyor: "+(i+1)+"/"+anchors.length;
  }
  return {anchors:anchors.length,medicines:found};
}
function resizeCanvasFromImage(image,maxDimension=2600) {
  const scale=Math.min(1,maxDimension/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw new Error("Görsel işleme alanı oluşturulamadı.");
  ctx.drawImage(image,0,0,canvas.width,canvas.height);return canvas;
}
function normalizeMedicineName(value) {
  return String(value||"")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g,"")
    .toLowerCase()
    .replace(/ı/g,"i")
    .replace(/[^a-z0-9]+/g," ")
    .trim()
    .replace(/\s+/g," ");
}
function filterNewMedicines(records) {
  const known=new Set(medicines.map(m=>normalizeMedicineName(m.name)).filter(Boolean));
  const unique=[],seen=new Set();let skipped=0;
  for(const record of records) {
    const key=normalizeMedicineName(record.name);
    if(!key)continue;
    if(known.has(key)||seen.has(key)){skipped++;continue;}
    seen.add(key);unique.push(record);
  }
  return {unique,skipped};
}
async function finishImport(found,label) {
  const filtered=filterNewMedicines(found);
  pending=filtered.unique;
  pendingSkippedDuplicates=filtered.skipped;
  if(!pending.length){
    $("review").classList.add("hidden");
    $("status").textContent=filtered.skipped
      ? "Yeni ilaç bulunamadı. "+filtered.skipped+" kayıt daha önce eklenmiş olduğu için atlandı."
      : label+" içinde ilaç kayıtları bulunamadı. Tam ekran ve net görüntü veya başlık satırlı Excel dosyası deneyin.";
    return;
  }
  showReview();
  const incomplete=pending.filter(m=>!m.name||!m.prescriptionDate||!m.prescribedEndDate).length;
  $("status").textContent=pending.length+" yeni ilaç bulundu"+(filtered.skipped?"; "+filtered.skipped+" tekrar kayıt atlandı":"")+(incomplete?"; "+incomplete+" kayıtta eksik alan var, lütfen kontrol edin.":"; kaydetmeden önce bilgileri doğrulayın.");
}
async function recognizeImage(file) {
  $("status").textContent="Görsel hazırlanıyor; ilaç satırları ayrı ayrı incelenecek…";
  if(!window.Tesseract){$("status").textContent="OCR motoru yüklenemedi. İnternet bağlantısını kontrol edin.";return;}
  let worker,objectUrl;pending=[];$("review").classList.add("hidden");
  try{
    objectUrl=URL.createObjectURL(file);const image=new Image();image.decoding="async";
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error("Görsel açılamadı. PNG veya JPG olarak tekrar deneyin."));image.src=objectUrl;});
    worker=await createOcrWorker();const result=await extractMedicinesFromCanvas(resizeCanvasFromImage(image),worker);
    if(!result.anchors){$("status").textContent="Görselde 'İlaç Adı' satır başlıkları bulunamadı. Daha net ve tam ekran görüntüsü deneyin.";return;}
    await finishImport(result.medicines,"Görsel");
  }catch(error){console.error("Image OCR failed:",error);$("status").textContent="OCR hatası: "+(error.message||error);}
  finally{if(worker)try{await worker.terminate();}catch{}if(objectUrl)URL.revokeObjectURL(objectUrl);}
}
async function recognizePdf(file) {
  if(!window.pdfjsLib){$("status").textContent="PDF okuyucu yüklenemedi. İnternet bağlantısını kontrol edin.";return;}
  if(!window.Tesseract){$("status").textContent="OCR motoru yüklenemedi. İnternet bağlantısını kontrol edin.";return;}
  let worker,pdf;pending=[];$("review").classList.add("hidden");$("status").textContent="PDF açılıyor…";
  try{
    pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
    if(pdf.numPages>30)throw new Error("PDF en fazla 30 sayfa olabilir. İlaç listesinin bulunduğu sayfaları ayrı yükleyin.");
    worker=await createOcrWorker();const all=[];
    for(let n=1;n<=pdf.numPages;n++){
      $("status").textContent="PDF sayfası okunuyor: "+n+"/"+pdf.numPages;
      const page=await pdf.getPage(n),base=page.getViewport({scale:1});
      const viewport=page.getViewport({scale:Math.min(2.6,Math.max(1.8,2200/base.height))});
      const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      const ctx=canvas.getContext("2d",{willReadFrequently:true});await page.render({canvasContext:ctx,viewport}).promise;
      const result=await extractMedicinesFromCanvas(canvas,worker);all.push(...result.medicines);
    }
    await finishImport(all,"PDF");
  }catch(error){console.error("PDF import failed:",error);$("status").textContent="PDF aktarma hatası: "+(error.message||error);}
  finally{if(worker)try{await worker.terminate();}catch{}if(pdf)try{await pdf.destroy();}catch{}}
}
function spreadsheetCellDate(value) {
  if(value instanceof Date)return fmt(value);
  if(typeof value==="number"&&window.XLSX){const d=XLSX.SSF.parse_date_code(value);if(d)return [String(d.d).padStart(2,"0"),String(d.m).padStart(2,"0"),d.y].join(".");}
  return String(value??"").trim();
}
async function importSpreadsheet(file) {
  if(!window.XLSX){$("status").textContent="Excel okuyucu yüklenemedi. İnternet bağlantısını kontrol edin.";return;}
  pending=[];$("review").classList.add("hidden");$("status").textContent="Excel tablosu okunuyor…";
  try{
    const workbook=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true}),sheet=workbook.Sheets[workbook.SheetNames[0]];
    if(!sheet)throw new Error("Dosyada çalışma sayfası bulunamadı.");
    const rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",raw:true});
    const headerIndex=rows.findIndex(row=>row.some(cell=>/ILAC\s*(ADI|ISMI)/.test(normalizeOcrText(cell))));
    const headers=(rows[headerIndex>=0?headerIndex:0]||[]).map(normalizeOcrText);
    const findHeader=re=>headers.findIndex(h=>re.test(h));
    let nameCol=findHeader(/ILAC\s*(ADI|ISMI)|^ILAC$/),prescriptionCol=findHeader(/RECETE.*TARIHI/),endCol=findHeader(/DOZ.*BITIS.*TARIHI|DOZ.*BITIS/),stockCol=findHeader(/MEVCUT.*MIKTAR|STOK/),dailyCol=findHeader(/GUNLUK.*KULLANIM|GUNLUK.*DOZ/);
    if(nameCol<0){if(headerIndex>=0)throw new Error("'İlaç Adı' sütunu bulunamadı.");nameCol=0;prescriptionCol=1;endCol=2;stockCol=3;dailyCol=4;}
    const first=headerIndex>=0?headerIndex+1:0,imported=[];
    for(const row of rows.slice(first)){
      const name=String(row[nameCol]??"").trim();if(!name)continue;
      imported.push({name,prescriptionDate:prescriptionCol>=0?spreadsheetCellDate(row[prescriptionCol]):"",prescribedEndDate:endCol>=0?spreadsheetCellDate(row[endCol]):"",stock:stockCol>=0?Number(row[stockCol])||0:0,dailyUse:dailyCol>=0?Number(row[dailyCol])||0:0});
    }
    await finishImport(imported,"Excel dosyası");
  }catch(error){console.error("Spreadsheet import failed:",error);$("status").textContent="Excel aktarma hatası: "+(error.message||error);}
}
$("fileInput").addEventListener("change",async event=>{
  hideAddMenu();const file=event.target.files[0];if(!file)return;
  const name=file.name.toLowerCase();
  if(file.type==="application/pdf"||name.endsWith(".pdf"))await recognizePdf(file);
  else if(/\.(xlsx|xls|csv)$/.test(name)||/spreadsheet|excel|csv/.test(file.type))await importSpreadsheet(file);
  else if(file.type.startsWith("image/")||/\.(png|jpe?g|webp|bmp)$/.test(name))await recognizeImage(file);
  else $("status").textContent="Desteklenen dosyalar: PNG, JPG, WEBP, PDF, XLSX, XLS ve CSV.";
  event.target.value="";
});
// ---- PDF dışa aktarma ---------------------------------------------------
// Liste ve tarihler, A4 sayfalara çizilip JPEG olarak gömülen gerçek bir PDF'e yazılır.
// Böylece Türkçe karakterler tarayıcının kendi fontuyla eksiksiz görünür ve
// uygulama harici bir PDF kütüphanesine ihtiyaç duymaz.
const PDF_COLUMNS = [
  {width: 207, title: "İlaç Adı"},
  {width: 61, title: "Reçete"},
  {width: 61, title: "Doz Bitişi"},
  {width: 87, title: "Mevcut Bitiş"},
  {width: 50, title: "Miktar"},
  {width: 57, title: "Günlük"}
];
// A4 (pt) — PDF sayfaları artık metin tabanlı: harici kütüphane yok, gömülü TTF var.
const PDF_A4 = {width: 595.28, height: 841.89, margin: 36};
const PDF_ROW_HEIGHT = 18;
const PDF_ROWS_PER_PAGE = 30;
const PDF_FONT_URL = "./assets/fonts/DejaVuSans-TR.ttf";
function pdfListRows() {
  return sortForDisplay(medicines.filter(m => Boolean(m.archived) === showingArchive && matchesSearch(m) && matchesStatusFilter(m))).map(m => [
    String(m.name || ""),
    String(m.prescriptionDate || "—"),
    String(m.prescribedEndDate || "—"),
    fmt(actualEnd(m)),
    String(m.stock ?? 0),
    String(m.dailyUse ?? 0)
  ]);
}
function pdfSplitRows(rows, perPage = PDF_ROWS_PER_PAGE) {
  const pages = [];
  for (let index = 0; index < rows.length; index += perPage) pages.push(rows.slice(index, index + perPage));
  return pages.length ? pages : [[]];
}
function pdfDateLabel() {
  const now = new Date();
  return String(now.getDate()).padStart(2, "0") + "." + String(now.getMonth() + 1).padStart(2, "0") + "." + now.getFullYear();
}

// ---- TTF ayrıştırma (gömülü yazı tipi) ---------------------------------
// Yalnızca ihtiyacımız olan tablolar okunur: head, hhea, maxp, hmtx, cmap(4).
function ttfTag(bytes, offset) {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}
function parseTtfFont(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== 0x00010000 && ttfTag(bytes, 0) !== "true" && ttfTag(bytes, 0) !== "OTTO") {
    throw new Error("PDF yazı tipi desteklenmiyor.");
  }
  const numTables = view.getUint16(4);
  const tables = {};
  for (let index = 0; index < numTables; index += 1) {
    const record = 12 + index * 16;
    tables[ttfTag(bytes, record)] = {offset: view.getUint32(record + 8), length: view.getUint32(record + 12)};
  }
  for (const required of ["head", "hhea", "hmtx", "maxp", "cmap"]) {
    if (!tables[required]) throw new Error("PDF yazı tipinde " + required + " tablosu yok.");
  }
  const head = tables.head.offset, hhea = tables.hhea.offset, hmtx = tables.hmtx.offset, maxp = tables.maxp.offset;
  const unitsPerEm = view.getUint16(head + 18) || 2048;
  const bbox = [view.getInt16(head + 36), view.getInt16(head + 38), view.getInt16(head + 40), view.getInt16(head + 42)];
  const ascent = view.getInt16(hhea + 4);
  const descent = view.getInt16(hhea + 6);
  const numberOfHMetrics = view.getUint16(hhea + 34);
  const numGlyphs = view.getUint16(maxp + 4);
  const advance = glyph => {
    const index = Math.min(Math.max(glyph, 0), Math.max(0, numberOfHMetrics - 1));
    return view.getUint16(hmtx + index * 4);
  };
  // cmap: Unicode (platform 3/1 ya da platform 0) format 4 alt tablosu.
  const cmapBase = tables.cmap.offset;
  const cmapCount = view.getUint16(cmapBase + 2);
  let format4 = -1;
  for (let index = 0; index < cmapCount; index += 1) {
    const record = cmapBase + 4 + index * 8;
    const platform = view.getUint16(record), encoding = view.getUint16(record + 2);
    const subtable = cmapBase + view.getUint32(record + 4);
    if (view.getUint16(subtable) !== 4) continue;
    if (platform === 3 && encoding === 1) { format4 = subtable; break; }
    if (platform === 0 && format4 < 0) format4 = subtable;
  }
  if (format4 < 0) throw new Error("PDF yazı tipinde Unicode eşlemesi bulunamadı.");
  const segCountX2 = view.getUint16(format4 + 6);
  const segCount = segCountX2 / 2;
  const endCodes = format4 + 14;
  const startCodes = endCodes + segCountX2 + 2;
  const idDeltas = startCodes + segCountX2;
  const idRangeOffsets = idDeltas + segCountX2;
  const glyphFor = codePoint => {
    if (codePoint > 0xffff) return 0;
    for (let segment = 0; segment < segCount; segment += 1) {
      const end = view.getUint16(endCodes + segment * 2);
      if (codePoint > end) continue;
      const start = view.getUint16(startCodes + segment * 2);
      if (codePoint < start) return 0;
      const delta = view.getInt16(idDeltas + segment * 2);
      const rangeOffset = view.getUint16(idRangeOffsets + segment * 2);
      if (!rangeOffset) return (codePoint + delta) & 0xffff;
      const address = idRangeOffsets + segment * 2 + rangeOffset + (codePoint - start) * 2;
      const glyph = view.getUint16(address);
      return glyph ? (glyph + delta) & 0xffff : 0;
    }
    return 0;
  };
  return {bytes, unitsPerEm, bbox, ascent, descent, numGlyphs, advance, glyphFor};
}
let pdfFontCache = null;
async function loadPdfFont() {
  if (pdfFontCache) return pdfFontCache;
  const response = await fetch(PDF_FONT_URL);
  if (!response || !response.ok) throw new Error("PDF yazı tipi yüklenemedi.");
  const buffer = await response.arrayBuffer();
  pdfFontCache = parseTtfFont(new Uint8Array(buffer));
  return pdfFontCache;
}

// ---- Sayfa çizimi (pt) --------------------------------------------------
function pdfTextWidth(font, text, size) {
  let units = 0;
  for (const char of String(text)) units += font.advance(font.glyphFor(char.codePointAt(0)));
  return (units / font.unitsPerEm) * size;
}
function pdfFitFont(font, text, size, maxWidth) {
  const value = String(text);
  if (pdfTextWidth(font, value, size) <= maxWidth) return value;
  let cut = value;
  while (cut.length > 1 && pdfTextWidth(font, cut + "…", size) > maxWidth) cut = cut.slice(0, -1);
  return cut + "…";
}
function pdfNumber(value) {
  return (Math.round(value * 100) / 100).toString();
}
function pdfGray(value) {
  const tone = pdfNumber(Math.min(1, Math.max(0, value)));
  return tone + " " + tone + " " + tone;
}
function pdfText(ops, x, y, size, text, gray = 0.1) {
  ops.push({type: "text", x, y, size, text: String(text), gray});
}
function pdfRect(ops, x, y, width, height, gray) {
  ops.push({type: "rect", x, y, width, height, gray});
}
function pdfLine(ops, x1, y1, x2, y2, gray = 0.75) {
  ops.push({type: "line", x1, y1, x2, y2, gray});
}
// ---- Uyum raporu verisi ------------------------------------------------
const PDF_ADHERENCE_COLUMNS = [
  {width: 240, title: "İlaç Adı"},
  {width: 70, title: "Beklenen"},
  {width: 60, title: "Alınan"},
  {width: 75, title: "Kaçırılan"},
  {width: 75, title: "Uyum"}
];
const ADHERENCE_REPORT_DAYS = 30;
function adherenceByMedicine(days = ADHERENCE_REPORT_DAYS, now = new Date()) {
  const log = readReminderLog();
  const from = addDays(startOfDay(now), -(days - 1));
  const rows = [];
  for (const reminder of reminders) {
    if (reminder.kind !== "medicine") continue;
    let expected = 0, taken = 0, missed = 0;
    for (const at of occurrencesBetween(reminder, from, now)) {
      expected += 1;
      const entry = log[reminderLogKey(reminder.id, at)];
      if (!entry) continue;
      if (entry.state === "taken") taken += 1;
      else if (entry.state === "skipped" || entry.state === "missed") missed += 1;
    }
    if (!expected) continue;
    const total = taken + missed;
    rows.push({
      id: reminder.id,
      name: reminderDisplayName(reminder),
      expected, taken, missed, total,
      percent: total ? Math.round(taken * 100 / total) : null
    });
  }
  return rows.sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.name.localeCompare(b.name, "tr"));
}
function adherenceDateRange(days, now = new Date()) {
  return fmt(addDays(startOfDay(now), -(days - 1))) + " – " + fmt(now);
}
function adherenceSummaryText(stats) {
  return stats.total ? "alınan " + stats.taken + " / " + stats.total + " · %" + stats.percent : "kayıt yok";
}
function adherenceSummaryLines(now = new Date()) {
  return [
    ["Son 30 gün (" + adherenceDateRange(30, now) + ")", adherenceSummaryText(adherenceFor(30, now))],
    ["Son 7 gün (" + adherenceDateRange(7, now) + ")", adherenceSummaryText(adherenceFor(7, now))]
  ];
}
function pdfAdherenceReport(now = new Date()) {
  return adherenceByMedicine(ADHERENCE_REPORT_DAYS, now).some(row => row.total > 0);
}
function pdfAdherenceRows(now = new Date()) {
  return adherenceByMedicine(ADHERENCE_REPORT_DAYS, now).map(row => [
    row.name,
    String(row.expected),
    String(row.taken),
    String(row.missed),
    row.percent === null ? "kayıt yok" : "%" + row.percent
  ]);
}
function pdfAdherencePages(now = new Date()) {
  const rows = pdfAdherenceRows(now);
  const pages = [];
  for (let index = 0; index < rows.length; index += PDF_ADHERENCE_ROWS_PER_PAGE) {
    pages.push(rows.slice(index, index + PDF_ADHERENCE_ROWS_PER_PAGE));
  }
  return pages.length ? pages : [[]];
}
const PDF_ADHERENCE_ROWS_PER_PAGE = 22;
function pdfTable(ops, font, columns, rows, startY, options = {}) {
  const left = PDF_A4.margin;
  const rowHeight = options.rowHeight || PDF_ROW_HEIGHT;
  const headerSize = options.headerSize || 8.4;
  pdfRect(ops, left, startY, columns.reduce((sum, column) => sum + column.width, 0), rowHeight, 0.92);
  let x = left + 5;
  for (const column of columns) {
    pdfText(ops, x, startY + rowHeight - 5.5, headerSize, pdfFitFont(font, column.title, headerSize, column.width - 8), 0.15);
    x += column.width;
  }
  let y = startY + rowHeight;
  rows.forEach((row, index) => {
    if (index % 2 === 1) pdfRect(ops, left, y, columns.reduce((sum, column) => sum + column.width, 0), rowHeight, 0.965);
    let cellX = left + 5;
    row.forEach((cell, cellIndex) => {
      const column = columns[cellIndex];
      if (!column) return;
      pdfText(ops, cellX, y + rowHeight - 5.5, options.cellSize || 8.2, pdfFitFont(font, cell, options.cellSize || 8.2, column.width - 8), 0.15);
      cellX += column.width;
    });
    y += rowHeight;
  });
  pdfLine(ops, left, y, left + columns.reduce((sum, column) => sum + column.width, 0), y);
  return y;
}
function pdfFooter(ops, font, page, pages) {
  pdfText(ops, PDF_A4.margin, PDF_A4.height - 26, 8, "İlaç Takip " + (APP_VERSION ? "v" + APP_VERSION : "") + " · " + pdfDateLabel(), 0.55);
  const label = "Sayfa " + page + " / " + pages;
  const width = pdfTextWidth(font, label, 8);
  pdfText(ops, PDF_A4.width - PDF_A4.margin - width, PDF_A4.height - 26, 8, label, 0.55);
}
function pdfListPageOps(font, rows, meta) {
  const ops = [];
  pdfText(ops, PDF_A4.margin, 62, 18, meta.title, 0.05);
  pdfText(ops, PDF_A4.margin, 80, 9.5, meta.subtitle, 0.4);
  pdfTable(ops, font, PDF_COLUMNS, rows, 96);
  pdfFooter(ops, font, meta.page, meta.pages);
  return ops;
}
function pdfAdherencePageOps(font, rows, meta) {
  const ops = [];
  pdfText(ops, PDF_A4.margin, 62, 18, "Uyum Raporu", 0.05);
  pdfText(ops, PDF_A4.margin, 80, 9.5, meta.subtitle, 0.4);
  let y = 100;
  for (const [label, value] of meta.summary) {
    pdfText(ops, PDF_A4.margin, y, 9.5, label, 0.15);
    const offset = pdfTextWidth(font, label, 9.5) + 8;
    pdfText(ops, PDF_A4.margin + offset, y, 9.5, pdfFitFont(font, value, 9.5, PDF_A4.width - PDF_A4.margin * 2 - offset), 0.3);
    y += 15;
  }
  y += 10;
  const bottom = pdfTable(ops, font, PDF_ADHERENCE_COLUMNS, rows, y, {cellSize: 8.4, headerSize: 8.6});
  pdfText(ops, PDF_A4.margin, bottom + 16, 8,
    "Uyum yüzdesi = alınan doz ÷ (alınan + kaçırılan doz). Yalnızca uygulamada işaretlenen dozlar sayılır.", 0.45);
  pdfFooter(ops, font, meta.page, meta.pages);
  return ops;
}

// ---- PDF dosyası (metin akışları) --------------------------------------
function pdfHexText(font, text, used) {
  let hex = "";
  for (const char of String(text)) {
    const glyph = font.glyphFor(char.codePointAt(0));
    used.set(glyph, char.codePointAt(0));
    hex += glyph.toString(16).toUpperCase().padStart(4, "0");
  }
  return "<" + hex + ">";
}
function pdfContentStream(ops, font, used) {
  const out = [];
  for (const op of ops) {
    if (op.type === "rect") {
      out.push(pdfGray(op.gray) + " rg");
      out.push(pdfNumber(op.x) + " " + pdfNumber(PDF_A4.height - op.y - op.height) + " "
        + pdfNumber(op.width) + " " + pdfNumber(op.height) + " re f");
    } else if (op.type === "line") {
      out.push(pdfGray(op.gray) + " RG 0.6 w");
      out.push(pdfNumber(op.x1) + " " + pdfNumber(PDF_A4.height - op.y1) + " m "
        + pdfNumber(op.x2) + " " + pdfNumber(PDF_A4.height - op.y2) + " l S");
    } else if (op.type === "text") {
      out.push("BT /F1 " + pdfNumber(op.size) + " Tf " + pdfGray(op.gray) + " rg "
        + pdfNumber(op.x) + " " + pdfNumber(PDF_A4.height - op.y) + " Td " + pdfHexText(font, op.text, used) + " Tj ET");
    }
  }
  return out.join("\n") + "\n";
}
function pdfToUnicodeCMap(used) {
  const entries = [...used.entries()].sort((a, b) => a[0] - b[0])
    .map(([glyph, codePoint]) => "<" + glyph.toString(16).toUpperCase().padStart(4, "0") + "> <"
      + codePoint.toString(16).toUpperCase().padStart(4, "0") + ">")
    .join("\n");
  return "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n"
    + "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n"
    + "/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n"
    + "1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n"
    + (entries ? entries.split("\n").length : 0) + " beginbfchar\n" + entries + "\nendbfchar\n"
    + "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
}
// PDF yapısı tamamen ASCII'dir (metin akışları hex glif kodlarıyla yazılır).
function pdfAsciiBytes(text) {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index) & 0xff;
  return bytes;
}
function buildTextPdf(pageOpsList, font, used) {
  const chunks = [];
  let size = 0;
  const offsets = [];
  const push = data => {
    const bytes = typeof data === "string" ? pdfAsciiBytes(data) : data;
    chunks.push(bytes);
    size += bytes.length;
  };
  const pushObject = (number, body) => { offsets[number] = size; push(number + " 0 obj\n" + body + "\nendobj\n"); };
  const streamObject = (number, dictionary, content) => {
    offsets[number] = size;
    const body = typeof content === "string" ? pdfAsciiBytes(content) : content;
    push(number + " 0 obj\n<< " + dictionary + " /Length " + body.length + " >>\nstream\n");
    push(body);
    push("\nendstream\nendobj\n");
  };
  push("%PDF-1.4\n");
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const pageCount = pageOpsList.length;
  const firstPageObject = 8;
  const kids = pageOpsList.map((_, index) => (firstPageObject + index * 2) + " 0 R").join(" ");
  pushObject(1, "<< /Type /Catalog /Pages 2 0 R >>");
  pushObject(2, "<< /Type /Pages /Kids [" + kids + "] /Count " + pageCount + " >>");
  pushObject(3, "<< /Type /Font /Subtype /Type0 /BaseFont /DejaVuSans-TR /Encoding /Identity-H"
    + " /DescendantFonts [4 0 R] /ToUnicode 6 0 R >>");
  const usedGlyphs = [...used.keys()].sort((a, b) => a - b);
  const widths = usedGlyphs.map(glyph => "[" + glyph + " [" + Math.round(font.advance(glyph) * 1000 / font.unitsPerEm) + "]]").join(" ");
  pushObject(4, "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /DejaVuSans-TR"
    + " /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>"
    + " /FontDescriptor 5 0 R /DW 1000 /W [" + widths + "] >>");
  pushObject(5, "<< /Type /FontDescriptor /FontName /DejaVuSans-TR /Flags 4"
    + " /FontBBox [" + font.bbox.map(value => Math.round(value * 1000 / font.unitsPerEm)).join(" ") + "]"
    + " /ItalicAngle 0 /Ascent " + Math.round(font.ascent * 1000 / font.unitsPerEm)
    + " /Descent " + Math.round(font.descent * 1000 / font.unitsPerEm)
    + " /CapHeight " + Math.round(font.ascent * 0.7 * 1000 / font.unitsPerEm)
    + " /StemV 80 /FontFile2 7 0 R >>");
  streamObject(6, "", pdfToUnicodeCMap(used));
  offsets[7] = size;
  push("7 0 obj\n<< /Length " + font.bytes.length + " /Length1 " + font.bytes.length + " >>\nstream\n");
  push(font.bytes);
  push("\nendstream\nendobj\n");
  pageOpsList.forEach((ops, index) => {
    const pageObject = firstPageObject + index * 2;
    const contentObject = pageObject + 1;
    pushObject(pageObject, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "
      + pdfNumber(PDF_A4.width) + " " + pdfNumber(PDF_A4.height) + "]"
      + " /Resources << /Font << /F1 3 0 R >> >> /Contents " + contentObject + " 0 R >>");
    streamObject(contentObject, "", pdfContentStream(ops, font, used));
  });
  const total = 7 + pageCount * 2;
  const xrefStart = size;
  let xref = "xref\n0 " + (total + 1) + "\n0000000000 65535 f \n";
  for (let number = 1; number <= total; number += 1) {
    xref += String(offsets[number] || 0).padStart(10, "0") + " 00000 n \n";
  }
  push(xref);
  push("trailer\n<< /Size " + (total + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefStart + "\n%%EOF\n");
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
  return bytes;
}
async function exportMedicinePdf() {
  hideAddMenu();
  const rows = pdfListRows();
  const now = new Date();
  const withReport = pdfAdherenceReport(now);
  if (!rows.length && !withReport) {
    $("status").textContent = showingArchive ? "Arşivde PDF oluşturmak için ilaç yok." : "PDF oluşturmak için listede ilaç yok.";
    return;
  }
  $("status").textContent = "PDF hazırlanıyor…";
  try {
    const font = await loadPdfFont();
    const listPages = rows.length ? pdfSplitRows(rows) : [];
    const reportPages = withReport ? pdfAdherencePages(now) : [];
    const total = listPages.length + reportPages.length;
    const allOps = [];
    listPages.forEach((pageRows, index) => {
      allOps.push(pdfListPageOps(font, pageRows, {
        title: "İlaç Listesi" + (showingArchive ? " (Arşiv)" : ""),
        subtitle: pdfDateLabel() + " · " + rows.length + " ilaç · " + sortLabel() + " sırasına göre",
        page: index + 1,
        pages: total
      }));
    });
    const summary = adherenceSummaryLines(now);
    const reasons = doseReasonSummaryText(ADHERENCE_REPORT_DAYS, now);
    if (reasons) summary.push(["Atlanan doz sebepleri (son " + ADHERENCE_REPORT_DAYS + " gün)", reasons]);
    reportPages.forEach((pageRows, index) => {
      allOps.push(pdfAdherencePageOps(font, pageRows, {
        subtitle: pdfDateLabel() + " · son " + ADHERENCE_REPORT_DAYS + " gün · doktor için doz uyumu özeti",
        summary: index === 0 ? summary : [],
        page: listPages.length + index + 1,
        pages: total
      }));
    });
    // Önce kullanılan glifler toplanır (ToUnicode ve genişlik tablosu için), sonra dosya paketlenir.
    const used = new Map();
    for (const ops of allOps) {
      for (const op of ops) {
        if (op.type !== "text") continue;
        for (const char of String(op.text)) used.set(font.glyphFor(char.codePointAt(0)), char.codePointAt(0));
      }
    }
    const bytes = buildTextPdf(allOps, font, used);
    const blob = new Blob([bytes], {type: "application/pdf"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = (withReport ? "ilac-raporu-" : "ilac-listesi-") + todayKey() + ".pdf";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    $("status").textContent = (rows.length ? rows.length + " ilaç" : "Uyum raporu")
      + (withReport && rows.length ? " ve uyum raporu" : "") + " PDF olarak dışa aktarıldı (metin tabanlı, "
      + Math.round(bytes.length / 1024) + " KB).";
  } catch (error) {
    console.warn("PDF oluşturulamadı:", error);
    $("status").textContent = "PDF oluşturulamadı: " + (error.message || error);
  }
}
// PDF alt bilgisinde hangi sıralamanın kullanıldığını yazar.
function sortLabel() {
  const select = $("sortMedicines");
  const option = select && select.options ? [...select.options].find(item => item.value === sortKey) : null;
  return option ? option.textContent : "Varsayılan";
}
$("exportPdf").addEventListener("click", exportMedicinePdf);
// ---- CSV dışa aktarma ---------------------------------------------------
function csvCell(value) {
  const text = String(value ?? "");
  return /[";\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
function downloadCsv(filename, rows) {
  try {
    const content = "\uFEFF" + rows.map(row => row.map(csvCell).join(";")).join("\r\n");
    const blob = new Blob([content], {type:"text/csv;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch (error) {
    console.warn("CSV oluşturulamadı:", error);
    $("status").textContent = "CSV oluşturulamadı: " + (error.message || error);
    return false;
  }
}
const CSV_LIST_HEADER = ["İlaç Adı", "Reçete Tarihi", "Doz Bitiş Tarihi", "Mevcut Doz Bitişi", "Miktar", "Günlük Kullanım"];
function exportListCsv() {
  hideAddMenu();
  const rows = pdfListRows();
  if (!rows.length) {
    $("status").textContent = showingArchive ? "Arşivde CSV için ilaç yok." : "CSV oluşturmak için listede ilaç yok.";
    return;
  }
  if (downloadCsv("ilac-listesi-" + todayKey() + ".csv", [CSV_LIST_HEADER, ...rows])) {
    $("status").textContent = rows.length + " ilaç CSV olarak dışa aktarıldı.";
  }
}

// ---- Kullanım geçmişi ve uyum -------------------------------------------
const HISTORY_STATE_LABELS = {taken:"Alındı", skipped:"Atlandı", missed:"Kaçırıldı", dismissed:"Kapatıldı", snoozed:"Ertelendi"};
const DOSE_REASON_LABELS = {unuttum:"Unuttum", yanetki:"Yan etki", ac:"Tok/aç değildim", bitti:"İlaç bitti", doktor:"Doktor durdurdu", diger:"Diğer"};
// Elle eklenen (planlanmamış) doz kayıtlarının anahtarı: manual|medicineId|ISO
const MANUAL_LOG_PREFIX = "manual";
// Anahtar, hatırlatıcı kayıtlarıyla aynı biçimde yerel saatle yazılır (parseOccurrenceKey okur).
function manualLogKey(medicineId, at) { return MANUAL_LOG_PREFIX + "|" + medicineId + "|" + occurrenceKey(at); }
const DOSE_NOTE_STORE = "ilac-takip-dose-notes-v1";
function readDoseNotes() {
  try {
    const value = JSON.parse(localStorage.getItem(DOSE_NOTE_STORE) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function writeDoseNotes(notes) {
  try { localStorage.setItem(DOSE_NOTE_STORE, JSON.stringify(notes)); }
  catch (error) { console.warn("Doz notları yazılamadı:", error); }
}
// Bir dozun notu/sebebi: notlar ayrı depoda tutulur, günlük durumu değiştirmez.
function doseNoteFor(reminderId, at) {
  const value = readDoseNotes()[reminderLogKey(reminderId, at)];
  return value && typeof value === "object" ? value : {};
}
// Sebep dağılımı (doktor raporu ve CSV için).
function doseReasonCounts(days = 30, now = new Date()) {
  const from = addDays(startOfDay(now), -(days - 1));
  const counts = {};
  const bump = reason => { if (reason && DOSE_REASON_LABELS[reason]) counts[reason] = (counts[reason] || 0) + 1; };
  for (const [key, value] of Object.entries(readDoseNotes())) {
    if (!value || !value.reason) continue;
    const at = parseOccurrenceKey(String(key).split("|")[1] || "");
    if (!at || at.getTime() < from.getTime()) continue;
    bump(value.reason);
  }
  for (const [key, entry] of Object.entries(readReminderLog())) {
    if (!entry || !entry.reason) continue;
    const parts = String(key).split("|");
    const at = parseOccurrenceKey(parts.length > 2 ? parts[2] : parts[1]);
    if (!at || at.getTime() < from.getTime()) continue;
    bump(entry.reason);
  }
  return counts;
}
function doseReasonSummaryText(days = 30, now = new Date()) {
  const counts = doseReasonCounts(days, now);
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => (DOSE_REASON_LABELS[reason] || reason) + " " + count)
    .join(" · ");
}
const HISTORY_CALENDAR_WEEKS = 5;
const HISTORY_LOG_LIMIT = 60;
// Uyum: kayıtlı dozlardan alınanların oranı (kaçırılan/atlanan kayıtlar payda).
function adherenceFor(days, now = new Date()) {
  const log = readReminderLog();
  const from = addDays(startOfDay(now), -(days - 1));
  let taken = 0, missed = 0;
  for (const reminder of reminders) {
    if (reminder.kind !== "medicine") continue;
    for (const at of occurrencesBetween(reminder, from, now)) {
      const entry = log[reminderLogKey(reminder.id, at)];
      if (!entry) continue;
      if (entry.state === "taken") taken += 1;
      else if (entry.state === "skipped" || entry.state === "missed") missed += 1;
    }
  }
  const total = taken + missed;
  return {taken, missed, total, percent: total ? Math.round(taken * 100 / total) : null};
}
// Verilen aralıkta kayıtlı dozların uyumu (geçen hafta özeti gibi sabit pencereler için).
function adherenceInRange(from, to) {
  const log = readReminderLog();
  let taken = 0, missed = 0;
  for (const reminder of reminders) {
    if (reminder.kind !== "medicine") continue;
    for (const at of occurrencesBetween(reminder, from, to)) {
      const entry = log[reminderLogKey(reminder.id, at)];
      if (!entry) continue;
      if (entry.state === "taken") taken += 1;
      else if (entry.state === "skipped" || entry.state === "missed") missed += 1;
    }
  }
  const total = taken + missed;
  return {taken, missed, total, percent: total ? Math.round(taken * 100 / total) : null};
}
// Geçen hafta (pazartesi–pazar) özeti.
function lastWeekSummary(now = new Date()) {
  const today = startOfDay(now);
  const mondayThisWeek = addDays(today, -(isoWeekday(today) - 1));
  const from = addDays(mondayThisWeek, -7);
  const to = addDays(mondayThisWeek, -1);
  const stats = adherenceInRange(from, to);
  const perMedicine = adherenceByMedicineInRange(from, to);
  const best = perMedicine.filter(row => row.total > 0).sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1))[0] || null;
  return {from, to, ...stats, best};
}
function adherenceByMedicineInRange(from, to) {
  const log = readReminderLog();
  const rows = [];
  for (const reminder of reminders) {
    if (reminder.kind !== "medicine") continue;
    let taken = 0, missed = 0;
    for (const at of occurrencesBetween(reminder, from, to)) {
      const entry = log[reminderLogKey(reminder.id, at)];
      if (!entry) continue;
      if (entry.state === "taken") taken += 1;
      else if (entry.state === "skipped" || entry.state === "missed") missed += 1;
    }
    const total = taken + missed;
    if (!total) continue;
    rows.push({name: reminderDisplayName(reminder), taken, missed, total, percent: total ? Math.round(taken * 100 / total) : null});
  }
  return rows;
}
// Bir günün beklenen/alınan/kaçırılan dozları (bugün için yalnız saati geçenler).
function dayAdherence(day, now = new Date()) {
  const log = readReminderLog();
  const from = startOfDay(day);
  const dayEnd = addDays(from, 1);
  const to = dayEnd.getTime() < now.getTime() ? dayEnd : now;
  if (to.getTime() <= from.getTime()) return {expected: 0, taken: 0, missed: 0};
  let expected = 0, taken = 0, missed = 0;
  for (const reminder of reminders) {
    if (reminder.kind !== "medicine") continue;
    for (const at of occurrencesBetween(reminder, from, to)) {
      expected += 1;
      const entry = log[reminderLogKey(reminder.id, at)];
      if (!entry) continue;
      if (entry.state === "taken") taken += 1;
      else if (entry.state === "skipped" || entry.state === "missed") missed += 1;
    }
  }
  return {expected, taken, missed};
}
function historyCalendarDays(weeks = HISTORY_CALENDAR_WEEKS, now = new Date()) {
  const today = startOfDay(now);
  const offset = isoWeekday(today) - 1;
  const start = addDays(today, -offset - 7 * (weeks - 1));
  const days = [];
  for (let index = 0; index < weeks * 7; index += 1) {
    const day = addDays(start, index);
    days.push({day, future: day.getTime() > today.getTime(), today: day.getTime() === today.getTime()});
  }
  return days;
}
function historyCellTone(stats, future) {
  if (future) return "future";
  if (!stats.expected) return "empty";
  if (stats.taken === stats.expected) return "ok";
  if (stats.taken > 0) return "partial";
  if (stats.missed > 0) return "miss";
  return "unknown";
}
function historyEntries(limit = HISTORY_LOG_LIMIT) {
  const log = readReminderLog();
  const notes = readDoseNotes();
  const out = [];
  for (const [key, entry] of Object.entries(log)) {
    if (!entry || !entry.state) continue;
    const parts = String(key).split("|");
    const note = entry.note ? String(entry.note) : "";
    const reason = entry.reason && DOSE_REASON_LABELS[entry.reason] ? entry.reason : "";
    if (parts[0] === MANUAL_LOG_PREFIX) {
      const at = parseOccurrenceKey(parts[2] || "");
      const medicine = medicines.find(item => item.id === parts[1]);
      if (!at || !medicine) continue;
      out.push({at, state: entry.state, reminder: null, manual: true, key, name: medicine.name, note, reason});
      continue;
    }
    const at = parseOccurrenceKey(parts[1] || "");
    if (!at) continue;
    const reminder = reminders.find(item => item.id === parts[0]);
    if (!reminder) continue;
    const stored = notes[key] || {};
    out.push({
      at, state: entry.state, reminder, manual: false, key,
      name: reminderDisplayName(reminder),
      note: note || (stored.note ? String(stored.note) : ""),
      reason: reason || (stored.reason && DOSE_REASON_LABELS[stored.reason] ? stored.reason : "")
    });
  }
  out.sort((a, b) => b.at - a.at);
  return out.slice(0, limit);
}
function todayDoses(now = new Date()) {
  const log = readReminderLog();
  const from = startOfDay(now), to = addDays(from, 1);
  const out = [];
  for (const reminder of reminders) {
    if (reminder.kind !== "medicine" || !reminder.enabled) continue;
    for (const at of occurrencesBetween(reminder, from, to)) {
      out.push({reminder, at, entry: log[reminderLogKey(reminder.id, at)] || null});
    }
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}
function markDose(reminder, at, state) {
  const log = readReminderLog();
  const key = reminderLogKey(reminder.id, at);
  const previous = log[key] && log[key].state;
  log[key] = {...(log[key] || {}), state, due: at.toISOString(), at: Date.now()};
  writeReminderLog(log);
  // Stok yalnızca durum değişince güncellenir: aynı dozu tekrar "Aldım" saymaz,
  // "Aldım"dan vazgeçilirse düşülen dozu stoğa geri koyar.
  if (reminder.kind === "medicine" && reminder.medicineId) {
    if (state === "taken" && previous !== "taken") deductDoseFromStock(reminder.medicineId, at);
    else if (state !== "taken" && previous === "taken") refundDoseToStock(reminder.medicineId, at);
  }
  render();
  renderHistory();
  renderReminderBanner();
  renderTodaySummary();
  $("status").textContent = reminderMedicineName(reminder) + " dozu "
    + (state === "taken" ? "alındı" : "atlandı") + " olarak işaretlendi (" + fmt(at) + " " + timeLabel(at) + ").";
}
// Bildirimdeki "Ertele" eylemi: doz kaydı ertelendi olarak yazılır, hatırlatıcı
// nextAt zamanında yeniden görünür (renderReminderBanner bunu dikkate alır).
function snoozeDose(reminder, at, minutes = SNOOZE_ACTION_MINUTES) {
  const log = readReminderLog();
  const key = reminderLogKey(reminder.id, at);
  log[key] = {...(log[key] || {}), state: "snoozed", due: at.toISOString(), nextAt: Date.now() + minutes * 60000, at: Date.now()};
  writeReminderLog(log);
  renderHistory();
  renderReminderBanner();
  renderTodaySummary();
  $("status").textContent = reminderMedicineName(reminder) + " dozu " + minutes + " dakika ertelendi.";
  return true;
}
function renderHistory() {
  const summary = $("historySummary");
  if (!summary) return;
  const week = adherenceFor(7), month = adherenceFor(30), previous = lastWeekSummary();
  const percentText = stats => stats.percent === null ? "kayıt yok" : "%" + stats.percent;
  summary.innerHTML = "";
  const cards = [
    {label: "7 günlük uyum", value: percentText(week), note: week.taken + " alındı · " + week.missed + " aksadı", percent: week.percent},
    {label: "30 günlük uyum", value: percentText(month), note: month.taken + " alındı · " + month.missed + " aksadı", percent: month.percent},
    {label: "Geçen hafta", value: percentText(previous),
      note: fmt(previous.from) + " – " + fmt(previous.to) + " · " + previous.taken + " alındı · " + previous.missed + " aksadı",
      percent: previous.percent}
  ];
  for (const card of cards) {
    const box = document.createElement("div");
    box.className = "history-card";
    // Uyum yüzdesi halka olarak: renk eşiğe göre (iyi/orta/zayıf), kayıt yoksa gri.
    const tone = card.percent === null ? "" : card.percent >= 85 ? "iyi" : card.percent >= 60 ? "orta" : "zayif";
    box.dataset.tone = tone;
    box.innerHTML = '<span class="history-card-label"></span>'
      + '<span class="history-ring" style="--pct:' + (card.percent ?? 0) + '"' + (card.percent === null ? ' data-empty="1"' : '') + ' aria-hidden="true"><strong class="history-card-value"></strong></span>'
      + '<span class="history-card-note"></span>';
    box.querySelector(".history-card-label").textContent = card.label;
    box.querySelector(".history-card-value").textContent = card.value;
    box.querySelector(".history-card-note").textContent = card.note;
    summary.append(box);
  }
  // Takvim: son 5 hafta, pazartesi başlangıçlı.
  const calendar = $("historyCalendar");
  calendar.innerHTML = "";
  for (const label of ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]) {
    const head = document.createElement("span");
    head.className = "history-calendar-head";
    head.textContent = label;
    calendar.append(head);
  }
  for (const cell of historyCalendarDays()) {
    const stats = cell.future ? {expected:0, taken:0, missed:0} : dayAdherence(cell.day);
    const node = document.createElement("span");
    node.className = "history-day " + historyCellTone(stats, cell.future) + (cell.today ? " today" : "");
    node.textContent = String(cell.day.getDate());
    node.title = fmt(cell.day) + (cell.future ? " · henüz gelmedi"
      : stats.expected ? " · " + stats.taken + "/" + stats.expected + " doz alındı" : " · planlı doz yok");
    if (cell.today) node.setAttribute("aria-current", "date");
    calendar.append(node);
  }
  // İlaç bazında uyum: son 30 günde kaydı olan ilaçlar, en düzenliden başlar.
  const medList = $("historyMedicines");
  medList.innerHTML = "";
  const medRows = adherenceByMedicine(30).filter(row => row.total > 0);
  if (!medRows.length) {
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "Son 30 günde işaretlenmiş doz yok. Dozları “Aldım” ile işaretledikçe ilaç bazında uyum burada görünür.";
    medList.append(hint);
  }
  for (const row of medRows) {
    const item = document.createElement("div");
    item.className = "history-medicine-row";
    item.innerHTML = '<span class="history-medicine-name"></span><span class="history-medicine-stats"></span><span class="history-medicine-percent"></span>';
    item.querySelector(".history-medicine-name").textContent = row.name;
    item.querySelector(".history-medicine-stats").textContent = row.taken + "/" + row.total + " doz";
    item.querySelector(".history-medicine-percent").textContent = row.percent === null ? "kayıt yok" : "%" + row.percent;
    medList.append(item);
  }
  // Bugünün dozları: tek dokunuşla "Aldım" / "Atladım".
  const today = $("historyToday");
  today.innerHTML = "";
  const doses = todayDoses();
  if (!doses.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Bugün için planlı ilaç dozu yok. Hatırlatıcı eklemek için “🔔 Hatırlatıcı” ekranını kullanın.";
    today.append(empty);
  }
  for (const dose of doses) {
    const row = document.createElement("div");
    row.className = "history-dose" + (dose.entry && dose.entry.state === "taken" ? " taken" : "");
    row.innerHTML = '<span class="history-dose-time"></span><span class="history-dose-name"></span>'
      + '<span class="history-dose-state"></span><span class="history-dose-actions">'
      + '<button type="button" class="primary dose-taken">Aldım</button>'
      + '<button type="button" class="secondary dose-skipped">Atladım</button>'
      + '<button type="button" class="secondary dose-snoozed">Ertele</button>'
      + '<button type="button" class="secondary dose-note">Not</button></span>';
    row.querySelector(".history-dose-time").textContent = timeLabel(dose.at);
    row.querySelector(".history-dose-name").textContent = reminderMedicineName(dose.reminder);
    const stateLabel = dose.entry ? (HISTORY_STATE_LABELS[dose.entry.state] || dose.entry.state) : "Bekliyor";
    row.querySelector(".history-dose-state").textContent = stateLabel;
    row.querySelector(".dose-taken").addEventListener("click", () => markDose(dose.reminder, dose.at, "taken"));
    row.querySelector(".dose-skipped").addEventListener("click", () => markDose(dose.reminder, dose.at, "skipped"));
    row.querySelector(".dose-snoozed").addEventListener("click", () => snoozeDose(dose.reminder, dose.at));
    row.querySelector(".dose-note").addEventListener("click", () => openNoteDialog(dose.reminder, dose.at));
    const stored = doseNoteFor(dose.reminder.id, dose.at);
    if (stored.note || stored.reason) {
      const badge = document.createElement("span");
      badge.className = "history-dose-note";
      badge.textContent = [stored.reason ? DOSE_REASON_LABELS[stored.reason] : "", stored.note].filter(Boolean).join(" · ");
      row.append(badge);
    }
    today.append(row);
  }
  // Son kayıtlar.
  const list = $("historyLog");
  list.innerHTML = "";
  const entries = historyEntries();
  if (!entries.length) {
    const empty = document.createElement("li");
    empty.className = "hint";
    empty.textContent = "Henüz doz kaydı yok. Alarmı yanıtladığınızda veya yukarıdan işaretlediğinizde burada görünür.";
    list.append(empty);
  }
  for (const entry of entries) {
    const item = document.createElement("li");
    item.className = "history-log-row";
    item.dataset.state = entry.state;
    item.innerHTML = '<span class="history-log-when"></span><span class="history-log-name"></span><span class="history-log-state"></span>'
      + (entry.note || entry.reason ? '<span class="history-log-note"></span>' : '');
    item.querySelector(".history-log-when").textContent = fmt(entry.at) + " " + timeLabel(entry.at);
    item.querySelector(".history-log-name").textContent = entry.name + (entry.manual ? " (elle eklendi)" : "");
    item.querySelector(".history-log-state").textContent = HISTORY_STATE_LABELS[entry.state] || entry.state;
    if (entry.note || entry.reason) {
      item.querySelector(".history-log-note").textContent = [entry.reason ? DOSE_REASON_LABELS[entry.reason] : "", entry.note].filter(Boolean).join(" · ");
    }
    list.append(item);
  }
}
// ---- Bugün özeti, geri al ve kaydırarak silme ---------------------------
function renderTodaySummary() {
  const box = $("todaySummary");
  if (!box) return;
  let doses = [];
  try { doses = todayDoses(); } catch (error) { doses = []; }
  if (!doses.length || showingArchive) { box.classList.add("hidden"); return; }
  const taken = doses.filter(dose => dose.entry && dose.entry.state === "taken").length;
  const pending = doses.filter(dose => !dose.entry || !TERMINAL_STATES.includes(dose.entry.state));
  let text = "Bugün " + taken + "/" + doses.length + " doz alındı";
  if (pending.length) text += " · sırada " + timeLabel(pending[0].at) + " " + reminderMedicineName(pending[0].reminder);
  else text += " · bugünlük tamam";
  const node = $("todaySummaryText");
  if (node) node.textContent = text;
  box.classList.remove("hidden");
}
let undoAction = null, undoTimer = 0;
function hideUndo() {
  clearTimeout(undoTimer);
  undoTimer = 0;
  undoAction = null;
  const toast = $("undoToast");
  if (toast) toast.classList.add("hidden");
}
// Geri alınabilir işlem: 8 saniye boyunca "Geri al" düğmesi görünür.
function showUndo(message, action) {
  const toast = $("undoToast");
  if (!toast) return false;
  const label = $("undoText");
  if (label) label.textContent = message;
  undoAction = typeof action === "function" ? action : null;
  toast.classList.remove("hidden");
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, 8000);
  return true;
}
function removeMedicineWithUndo(id) {
  const index = medicines.findIndex(item => item.id === id);
  if (index < 0) return false;
  const removed = medicines[index];
  medicines = medicines.filter(item => item.id !== id);
  selectedIds.delete(id);
  save();
  $("status").textContent = (removed.name || "İlaç") + " silindi. Geri almak için “Geri al”a dokunun.";
  showUndo("“" + (removed.name || "İlaç") + "” silindi.", () => {
    medicines = [...medicines.slice(0, Math.min(index, medicines.length)), removed, ...medicines.slice(Math.min(index, medicines.length))];
    save();
    $("status").textContent = (removed.name || "İlaç") + " geri getirildi.";
  });
  return true;
}
// Satırı sola kaydırınca sil (dokunmatik ve fare ile).
const SWIPE_TRIGGER = 72, SWIPE_MAX = 96;
let swipeRow = null, swipeStartX = 0, swipeStartY = 0, swipeDx = 0, swipeIgnoreUntil = 0;
function swipeIgnoreClick() { return Date.now() < swipeIgnoreUntil; }
function resetSwipe() {
  if (swipeRow) {
    swipeRow.style.transform = "";
    swipeRow.classList.remove("swiping");
  }
  swipeRow = null; swipeDx = 0;
}
function bindSwipeToDelete() {
  const list = $("medicineList");
  if (!list || list.dataset.swipeBound === "1") return;
  list.dataset.swipeBound = "1";
  list.addEventListener("pointerdown", event => {
    const row = event.target.closest(".medicine-row");
    if (!row || event.target.closest("input,label,a,select,.medicine-thumb,.expand,.medicine-actions")) return;
    swipeRow = row; swipeStartX = event.clientX; swipeStartY = event.clientY; swipeDx = 0;
  });
  list.addEventListener("pointermove", event => {
    if (!swipeRow) return;
    const dx = event.clientX - swipeStartX;
    const dy = event.clientY - swipeStartY;
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 14) { resetSwipe(); return; }
    if (dx >= 0) { swipeDx = 0; swipeRow.style.transform = ""; return; }
    swipeDx = Math.max(-SWIPE_MAX, dx);
    if (swipeDx < -6) swipeRow.classList.add("swiping");
    swipeRow.style.transform = "translateX(" + swipeDx + "px)";
  });
  const finish = () => {
    if (!swipeRow) return;
    const row = swipeRow, dx = swipeDx;
    resetSwipe();
    if (dx <= -SWIPE_TRIGGER) {
      swipeIgnoreUntil = Date.now() + 400;
      removeMedicineWithUndo(row.dataset.medicineId);
    } else if (dx < -8) {
      swipeIgnoreUntil = Date.now() + 250;
    }
  };
  list.addEventListener("pointerup", finish);
  list.addEventListener("pointercancel", () => resetSwipe());
  list.addEventListener("pointerleave", () => resetSwipe());
}
function exportHistoryCsv() {
  const entries = historyEntries(400);
  if (!entries.length) {
    $("status").textContent = "CSV için kullanım kaydı yok.";
    return;
  }
  const rows = entries.map(entry => [
    fmt(entry.at), timeLabel(entry.at), entry.name, HISTORY_STATE_LABELS[entry.state] || entry.state,
    entry.reason ? (DOSE_REASON_LABELS[entry.reason] || entry.reason) : "",
    entry.note || ""
  ]);
  if (downloadCsv("ilac-gecmisi-" + todayKey() + ".csv", [["Tarih", "Saat", "İlaç", "Durum", "Sebep", "Not"], ...rows])) {
    $("status").textContent = entries.length + " kayıt CSV olarak dışa aktarıldı.";
  }
}
// ---- Doz notu, sebep ve elle doz kaydı --------------------------------
let noteTarget = null;
function openNoteDialog(reminder, at) {
  noteTarget = {reminderId: reminder.id, at};
  const stored = doseNoteFor(reminder.id, at);
  const entry = readReminderLog()[reminderLogKey(reminder.id, at)] || {};
  $("noteDose").textContent = reminderDisplayName(reminder) + " · " + fmt(at) + " " + timeLabel(at)
    + " · " + (HISTORY_STATE_LABELS[entry.state] || "Bekliyor");
  $("noteReason").value = stored.reason || "";
  $("noteText").value = stored.note || "";
  const dialog = $("noteDialog");
  if (dialog && typeof dialog.showModal === "function") dialog.showModal();
}
function saveNoteEntry() {
  if (!noteTarget) return false;
  const notes = readDoseNotes();
  const key = reminderLogKey(noteTarget.reminderId, noteTarget.at);
  const note = String($("noteText").value || "").trim().slice(0, 140);
  const reason = DOSE_REASON_LABELS[$("noteReason").value] ? $("noteReason").value : "";
  if (!note && !reason) delete notes[key];
  else notes[key] = {note, reason, at: Date.now()};
  writeDoseNotes(notes);
  renderHistory();
  $("noteDialog").close();
  $("status").textContent = note || reason ? "Doz notu kaydedildi." : "Doz notu silindi.";
  return true;
}
function localDateTimeValue(date) {
  const pad = value => String(value).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate())
    + "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
}
function openDoseDialog() {
  const select = $("doseMedicine");
  select.innerHTML = "";
  for (const m of medicines.filter(item => !item.archived)) {
    const option = document.createElement("option");
    option.value = m.id;
    option.textContent = m.name;
    select.append(option);
  }
  $("doseTime").value = localDateTimeValue(new Date());
  $("doseState").value = "taken";
  $("doseNote").value = "";
  const dialog = $("doseDialog");
  if (dialog && typeof dialog.showModal === "function") dialog.showModal();
}
function saveManualDose() {
  const medicineId = $("doseMedicine").value;
  const medicine = medicines.find(item => item.id === medicineId);
  const raw = $("doseTime").value;
  const at = raw ? new Date(raw) : null;
  if (!medicine || !at || Number.isNaN(at.getTime())) {
    $("status").textContent = "İlaç ve geçerli bir tarih/saat seçin.";
    return false;
  }
  const state = $("doseState").value === "skipped" ? "skipped" : "taken";
  const note = String($("doseNote").value || "").trim().slice(0, 140);
  const log = readReminderLog();
  const key = manualLogKey(medicineId, at);
  const previous = log[key] && log[key].state;
  log[key] = {...(log[key] || {}), state, due: at.toISOString(), at: Date.now(), manual: true, note};
  writeReminderLog(log);
  if (state === "taken" && previous !== "taken") deductDoseFromStock(medicineId, at);
  else if (state !== "taken" && previous === "taken") refundDoseToStock(medicineId, at);
  render();
  renderHistory();
  renderTodaySummary();
  $("doseDialog").close();
  $("status").textContent = medicine.name + " için " + fmt(at) + " " + timeLabel(at) + " dozu "
    + (state === "taken" ? "alındı" : "atlandı") + " olarak kaydedildi.";
  return true;
}
// ---- Saat dilimi değişimi ---------------------------------------------
const TIMEZONE_STORE = "ilac-takip-timezone-v1";
function currentTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; }
  catch { return ""; }
}
// Saat dilimi değiştiyse yerel bildirimleri yeni saate göre yeniden planla.
function detectTimeZoneChange(sync = true) {
  const zone = currentTimeZone();
  if (!zone) return false;
  let previous = null;
  try { previous = localStorage.getItem(TIMEZONE_STORE); } catch { previous = null; }
  try { localStorage.setItem(TIMEZONE_STORE, zone); } catch { /* yoksay */ }
  if (!previous || previous === zone) return false;
  if (sync) syncNativeNotifications(true);
  $("status").textContent = "Saat dilimi değişti (" + previous + " → " + zone + "). Hatırlatıcılar yeni saate göre yeniden planlandı.";
  return true;
}
function openHistory() {
  hideAddMenu();
  renderHistory();
  const dialog = $("historyDialog");
  if (dialog && typeof dialog.showModal === "function") dialog.showModal();
}
$("openHistory").addEventListener("click", openHistory);
$("closeHistory").addEventListener("click", () => $("historyDialog").close());
$("historyDialog").addEventListener("click", event => {
  if (event.target === $("historyDialog")) $("historyDialog").close();
});
$("historyCsv").addEventListener("click", exportHistoryCsv);
$("historyPdf").addEventListener("click", exportMedicinePdf);
$("addDoseEntry").addEventListener("click", openDoseDialog);
$("doseSave").addEventListener("click", saveManualDose);
$("doseClose").addEventListener("click", () => $("doseDialog").close());
$("noteSave").addEventListener("click", saveNoteEntry);
// ---- Modal odak yönetimi -------------------------------------------------
// Tüm pencerelerde: açılışta ilk alana odak, Tab/Shift+Tab tuzağı, ESC ile
// kapatma (kilit ekranı ve alarm penceresi hariç) ve kapanınca odağı geri verme.
const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])'
].join(",");
function elementIsVisible(node) {
  for (let el = node; el && el.nodeType === 1; el = el.parentElement) {
    if (el.hasAttribute("hidden")) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    if (el.classList && el.classList.contains("hidden")) return false;
  }
  return true;
}
function focusableWithin(root) {
  return [...root.querySelectorAll(FOCUSABLE_SELECTOR)].filter(elementIsVisible);
}
const dialogOpeners = new WeakMap();
// Açılış sırasına göre pencere yığını: en son açılan en üsttedir.
const modalStack = [];
// Ekranda en üstte duran pencere: açık <dialog> ya da kilit ekranı.
function activeModal() {
  for (let index = modalStack.length - 1; index >= 0; index -= 1) {
    if (modalStack[index].open) return modalStack[index];
  }
  const open = [...document.querySelectorAll("dialog[open]")];
  if (open.length) return open[open.length - 1];
  const lock = $("lockScreen");
  return lock && !lock.classList.contains("hidden") ? lock : null;
}
function focusFirstWithin(modal) {
  const items = focusableWithin(modal);
  const target = modal.querySelector("[autofocus]") || items[0] || modal;
  try { target.focus(); } catch (error) { /* odak zorunlu değil */ }
  if (document.activeElement !== target) {
    // jsdom gibi ortamlarda öğe odaklanamıyorsa pencereye odaklanılır.
    try { modal.setAttribute("tabindex", "-1"); modal.focus(); } catch (error) { /* yok say */ }
  }
}
function rememberOpener(modal) {
  if (dialogOpeners.has(modal)) return;
  const active = document.activeElement;
  dialogOpeners.set(modal, active && active !== document.body ? active : null);
}
function restoreOpener(modal) {
  const opener = dialogOpeners.get(modal);
  dialogOpeners.delete(modal);
  if (!opener || typeof opener.focus !== "function" || !document.contains(opener)) return;
  try { opener.focus(); } catch (error) { /* odak zorunlu değil */ }
}
function installDialogFocusManagement() {
  for (const dialog of document.querySelectorAll("dialog")) {
    if (dialog.dataset.focusManaged === "1") continue;
    dialog.dataset.focusManaged = "1";
    const showModal = typeof dialog.showModal === "function" ? dialog.showModal : null;
    const show = typeof dialog.show === "function" ? dialog.show : null;
    const close = typeof dialog.close === "function" ? dialog.close : null;
    dialog.showModal = function () {
      rememberOpener(this);
      if (!modalStack.includes(this)) modalStack.push(this);
      const result = showModal ? showModal.call(this, ...arguments) : undefined;
      focusFirstWithin(this);
      return result;
    };
    dialog.addEventListener("close", () => {
      const at = modalStack.indexOf(dialog);
      if (at >= 0) modalStack.splice(at, 1);
    });
    dialog.show = function () {
      rememberOpener(this);
      const result = show ? show.call(this, ...arguments) : undefined;
      focusFirstWithin(this);
      return result;
    };
    dialog.close = function () {
      const result = close ? close.call(this, ...arguments) : undefined;
      const at = modalStack.indexOf(this);
      if (at >= 0) modalStack.splice(at, 1);
      restoreOpener(this);
      return result;
    };
    // Tarayıcının kendi ESC davranışıyla kapanan pencerelerde de odak geri döner.
    dialog.addEventListener("close", () => restoreOpener(dialog));
  }
}
document.addEventListener("keydown", event => {
  const modal = activeModal();
  if (!modal) return;
  if (event.key === "Escape") {
    event.preventDefault();
    // Kilit ekranı yalnız PIN/biyometri ile, alarm penceresi yalnız kendi
    // düğmeleriyle kapanır; ESC ile yanlışlıkla açılmaz/kapanmaz.
    if (modal.tagName !== "DIALOG" || modal.id === "alarmDialog") return;
    if (typeof modal.close === "function") modal.close();
    return;
  }
  if (event.key !== "Tab") return;
  const items = focusableWithin(modal);
  if (!items.length) { event.preventDefault(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (!modal.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
});
installDialogFocusManagement();

// Kilit ekranı ve PIN ayarları
$("lockUnlock").addEventListener("click", unlockWithPin);
$("lockInput").addEventListener("keydown", event => { if (event.key === "Enter") unlockWithPin(); });
$("lockForgot").addEventListener("click", () => {
  if (!window.confirm("Uygulama kilidi kapatılsın mı? İlaç kayıtlarınız silinmez; yeni PIN belirleyebilirsiniz.")) return;
  disableLock();
});
$("changePin").addEventListener("click", () => {
  $("pinNew").value = "";
  $("pinRepeat").value = "";
  $("pinError").textContent = "";
  const dialog = $("pinDialog");
  if (dialog && typeof dialog.showModal === "function") dialog.showModal();
});
$("lockBiometric").addEventListener("click", unlockWithBiometric);
$("setupBiometric").addEventListener("click", setupBiometric);
$("clearBiometric").addEventListener("click", clearBiometric);
$("pinSave").addEventListener("click", saveLockPin);
$("pinClose").addEventListener("click", () => $("pinDialog").close());
$("settingLock").addEventListener("change", event => {
  if (event.target.checked && !settings.lockPin) {
    // PIN yoksa önce belirlenmeli.
    event.target.checked = false;
    $("changePin").click();
    return;
  }
  settings = {...settings, lockEnabled: event.target.checked, bioId: event.target.checked ? settings.bioId : ""};
  persistSettings();
  updateBiometricUi();
  if (!settings.lockEnabled) hideLockScreen();
});
$("noteClose").addEventListener("click", () => $("noteDialog").close());
$("exportCsv").addEventListener("click", exportListCsv);

$("exportBackup").addEventListener("click", () => { hideAddMenu(); downloadBackup(); });
$("importBackupButton").addEventListener("click", () => { hideAddMenu(); $("backupFileInput").click(); });
$("backupFileInput").addEventListener("change", event => restoreBackupFile(event.target.files?.[0]));
$("openSnapshots").addEventListener("click", () => {
  hideAddMenu();
  renderSnapshots();
  const dialog = $("snapshotDialog");
  if (dialog && typeof dialog.showModal === "function") dialog.showModal();
});
$("closeSnapshots").addEventListener("click", () => $("snapshotDialog").close());
$("clearSnapshots").addEventListener("click", () => {
  if (!window.confirm("Cihazdaki tüm otomatik yedekler silinsin mi?")) return;
  try { localStorage.removeItem(SNAPSHOT_STORE); } catch {}
  renderSnapshots();
  $("status").textContent = "Otomatik yedek geçmişi temizlendi.";
});
$("snapshotDialog").addEventListener("click", event => {
  if (event.target === $("snapshotDialog")) $("snapshotDialog").close();
});

// ---- Bildirim ayarları ekranı -------------------------------------------
function renderSettingsDialog() {
  const enabled=$("settingEnabled"), days=$("settingDays"), source=$("settingSource"), sound=$("settingSound"), vibrate=$("settingVibrate");
  if(!enabled||!days||!source||!sound||!vibrate)return;
  $("settingTextScale").value=String(settings.textScale);
  if($("settingTheme"))$("settingTheme").value=settings.theme;
  if($("settingListView"))$("settingListView").value=settings.listView;
  if($("settingLock"))$("settingLock").checked=settings.lockEnabled;
  if($("settingLockMinutes"))$("settingLockMinutes").value=String(settings.lockMinutes);
  if($("changePin"))$("changePin").textContent=settings.lockPin?"PIN değiştir":"PIN belirle";
  if($("settingWeekly"))$("settingWeekly").checked=settings.weeklySummary;
  if($("settingStockMode"))$("settingStockMode").value=settings.stockTimeMode;
  if($("settingStockTime"))$("settingStockTime").value=settings.stockTime;
  updateStockSettingHint();
  updateBiometricUi();
  $("settingImages").checked=settings.webImages;
  enabled.checked=settings.notificationsEnabled;
  days.value=String(settings.daysBefore);
  source.value=settings.dateSource;
  sound.checked=settings.sound;
  vibrate.checked=settings.vibrate;
  days.disabled=!settings.notificationsEnabled;
  source.disabled=!settings.notificationsEnabled;
  sound.disabled=!settings.notificationsEnabled;
  vibrate.disabled=!settings.notificationsEnabled;
  $("settingsSummary").textContent=settings.notificationsEnabled
    ? "Şu an: "+dateSourceLabel(settings.dateSource)+", "+settings.daysBefore+" gün önce; ses "+(settings.sound?"açık":"kapalı")+", titreşim "+(settings.vibrate?"açık":"kapalı")+"."
    : "Bildirimler kapalı: yalnızca uygulama içindeki uyarı paneli gösterilir.";
}
// Stok düşümü bölümünün açıklaması seçilen moda göre değişir.
function updateStockSettingHint() {
  const hint = $("settingStockHint");
  if (!hint) return;
  const mode = $("settingStockMode") ? $("settingStockMode").value : settings.stockTimeMode;
  const time = $("settingStockTime") && $("settingStockTime").value ? $("settingStockTime").value : settings.stockTime;
  hint.dataset.mode = mode;
  hint.textContent = mode === "dose"
    ? "Doz saatinde: her ilacın ilk etkin hatırlatıcı saati kullanılır; hatırlatıcısı olmayan ilaçlar için " + time + " geçerlidir."
    : "Belirli saat: tüm ilaçların günlük dozu her gün " + time + " itibarıyla stoktan düşülür.";
}
async function sendTestNotification() {
  const title="İlaç Takip test bildirimi";
  const body=settings.notificationsEnabled
    ? "Bildirimler açık. "+dateSourceLabel(settings.dateSource)+"ne "+settings.daysBefore+" gün kala haber vereceğim."
    : "Bildirimler kapalı. Bu test yalnızca izin durumunu gösterir.";
  const plugin=nativeNotificationsPlugin();
  if(plugin) {
    try {
      let permission=typeof plugin.checkPermissions==="function"?await plugin.checkPermissions():{display:"granted"};
      let granted=permission&&permission.display==="granted";
      if(!granted&&typeof plugin.requestPermissions==="function") {
        permission=await plugin.requestPermissions();
        granted=permission&&permission.display==="granted";
      }
      if(!granted){$("status").textContent="Bildirim izni verilmedi; test gönderilemedi.";return;}
      await plugin.schedule({notifications:[{
        id:notificationIdFor("test-"+todayKey()),
        title,
        body,
        schedule:{at:new Date(Date.now()+3000),allowWhileIdle:true},
        silent:!settings.sound
      }]});
      $("status").textContent="Test bildirimi birkaç saniye içinde görünecek.";
    } catch(error) {
      console.warn("Test bildirimi gönderilemedi:",error);
      $("status").textContent="Test bildirimi gönderilemedi: "+(error.message||error);
    }
    return;
  }
  try {
    if(!("Notification" in window)){ $("status").textContent="Bu tarayıcı bildirimleri desteklemiyor."; return; }
    if(Notification.permission!=="granted") {
      const permission=await Notification.requestPermission();
      if(permission!=="granted"){ $("status").textContent="Bildirim izni verilmedi; test gönderilemedi."; return; }
    }
    const options={body,silent:!settings.sound,tag:"ilac-test-"+Date.now()};
    if(settings.vibrate)options.vibrate=[200,100,200];
    if("serviceWorker" in navigator) {
      const registration=notificationRegistration||await navigator.serviceWorker.ready;
      notificationRegistration=registration;
      await registration.showNotification(title,options);
    } else new Notification(title,options);
    $("status").textContent="Test bildirimi gönderildi.";
  } catch(error) {
    console.warn("Test bildirimi gönderilemedi:",error);
    $("status").textContent="Test bildirimi gönderilemedi: "+(error.message||error);
  }
}
$("openSettings").addEventListener("click", () => {
  hideAddMenu();
  renderSettingsDialog();
  const dialog=$("settingsDialog");
  if(dialog&&typeof dialog.showModal==="function")dialog.showModal();
});
$("closeSettings").addEventListener("click", () => $("settingsDialog").close());
$("settingEnabled").addEventListener("change", event => {
  const disabled=!event.target.checked;
  for(const id of ["settingDays","settingSource","settingSound","settingVibrate"]) $(id).disabled=disabled;
});
$("testNotification").addEventListener("click", sendTestNotification);
$("settingTheme").addEventListener("change", event => {
  settings = {...settings, theme: THEME_OPTIONS.includes(event.target.value) ? event.target.value : DEFAULT_SETTINGS.theme};
  persistSettings();
  applyTheme();
  $("status").textContent = "Tema: " + (settings.theme === "dark" ? "Koyu" : settings.theme === "light" ? "Açık" : "Sistem") + ".";
});
if ($("settingStockMode")) $("settingStockMode").addEventListener("change", updateStockSettingHint);
if ($("settingStockTime")) $("settingStockTime").addEventListener("input", updateStockSettingHint);
$("settingTextScale").addEventListener("change", event => {
  document.documentElement.style.setProperty("--text-scale", String(Number(event.target.value)||1));
});
$("applySettings").addEventListener("click", () => {
  const previousImages=settings.webImages;
  settings=normalizeSettings({
    notificationsEnabled:$("settingEnabled").checked,
    daysBefore:Number($("settingDays").value),
    dateSource:$("settingSource").value,
    sound:$("settingSound").checked,
    vibrate:$("settingVibrate").checked,
    textScale:Number($("settingTextScale").value),
    webImages:$("settingImages").checked,
    theme:settings.theme,
    lockEnabled:$("settingLock").checked,
    lockPin:settings.lockPin,
    lockMinutes:Number($("settingLockMinutes").value),
    weeklySummary:$("settingWeekly").checked,
    listView:$("settingListView").value,
    bioId:settings.bioId,
    stockTimeMode:$("settingStockMode") ? $("settingStockMode").value : settings.stockTimeMode,
    stockTime:$("settingStockTime") && CLOCK_PATTERN.test($("settingStockTime").value) ? $("settingStockTime").value : settings.stockTime
  });
  persistSettings();
  // Düşüm saati değişmiş olabilir: stoğu hemen uzlaştır, zamanlayıcıyı yeniden kur.
  reconcileStock();
  scheduleStockDeduction();
  applyTextScale();
  applyListView();
  renderSettingsDialog();
  $("settingsDialog").close();
  // Görsel ayarı değiştiyse satırlar yeniden çizilir; görseller yeniden yüklenir.
  render();
  checkMedicineAlerts();
  syncNativeNotifications(true);
  $("status").textContent=settings.notificationsEnabled
    ? "Bildirim ayarları kaydedildi: "+dateSourceLabel(settings.dateSource)+", "+settings.daysBefore+" gün önce."
    : "Bildirim ayarları kaydedildi: bildirimler kapalı.";
});
$("settingsDialog").addEventListener("click", event => {
  if (event.target === $("settingsDialog")) $("settingsDialog").close();
});

function showAppUpdateNotice(message, actionLabel, reloadOnClick) {
  const notice = $("appUpdateNotice"), messageNode = $("appUpdateMessage"), action = $("appUpdateAction");
  if (!notice || !messageNode || !action) return;
  messageNode.textContent = message;
  action.textContent = actionLabel;
  action.onclick = () => {
    try { localStorage.setItem(APP_BUILD_KEY, APP_BUILD); } catch {}
    notice.classList.add("hidden");
    if (reloadOnClick) window.location.reload();
  };
  notice.classList.remove("hidden");
}
function checkAppBuildNotice() {
  let previous = "";
  try { previous = localStorage.getItem(APP_BUILD_KEY) || ""; } catch {}
  if (previous && previous !== APP_BUILD) showAppUpdateNotice("İlaç Takip güncellendi.", "Tamam", false);
  try { localStorage.setItem(APP_BUILD_KEY, APP_BUILD); } catch {}
}
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", event => {
    if (event.data?.type === "APP_UPDATE_READY") {
      showAppUpdateNotice("Yeni sürüm hazır. Değişiklikleri görmek için uygulamayı yenileyin.", "Şimdi yenile", true);
    }
  });
  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register(
        new URL("./sw.js?v=" + APP_BUILD, document.baseURI).href,
        { scope: new URL("./", document.baseURI).pathname, updateViaCache: "none" }
      );
      notificationRegistration = registration;
      await registration.update();
    } catch (error) {
      console.warn("Service Worker güncellenemedi", error);
    }
  });
}
// Aynı tarayıcıda başka bir sekmede yapılan değişiklikler bu sekmeye de yansısın
// (son yazan kazanır yerine, liste her iki sekmede de güncel kalır).
window.addEventListener("storage", event => {
  if (event.key !== STORE) return;
  let stored;
  try { stored = JSON.parse(event.newValue || "[]"); } catch { return; }
  if (!Array.isArray(stored)) return;
  medicines = stored.filter(m => m && typeof m === "object").map(normalizeMedicine);
  selectedIds.clear();
  render(); checkMedicineAlerts();
  $("status").textContent = "Başka bir sekmede yapılan değişiklikler yüklendi.";
});
applyTextScale();
reminders = readReminders();
applyVersionLabels();
renderReminderBanner();
bindReminderNotificationAction();
consumeNativeAlarmActions().then(() => syncFullScreenAlarms(true));
// Eski sürümün kimyasal yapı görseli önbelleği artık kullanılmıyor.
dropLegacyImageCache();
checkAppBuildNotice();
reconcileStock();
// Mevcut veri için de bir başlangıç kopyası olsun (aynı içerik tekrar eklenmez).
pushSnapshot(medicines);
render();
scheduleStockDeduction();
setupNotificationPermissionPrompt();
initNotificationDialog();
checkMedicineAlerts();
syncNativeNotifications();
window.addEventListener("focus",checkMedicineAlerts);
// Ekran belirlenen süreden uzun kapalı kaldıysa uygulama kilitlenir.
let hiddenSince = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenSince = Date.now(); return; }
  const limit = Math.max(0, Number(settings.lockMinutes) || 0) * 60000;
  if (lockIsSet() && hiddenSince && Date.now() - hiddenSince >= limit) showLockScreen();
  hiddenSince = 0;
});
// Açılışta kilit varsa ekranı hemen kilitle.
if (lockIsSet()) showLockScreen();
// Saat dilimi değiştiyse (uçak/seyahat) hatırlatıcıları yeni saate göre planla.
detectTimeZoneChange();
// Bildirimden "#history" bağlantısıyla gelindiyse geçmiş ekranını aç.
try {
  if (location.hash === "#history") {
    history.replaceState(null, "", location.pathname + location.search);
    setTimeout(openHistory, 0);
  }
} catch (error) { console.warn("Geçmiş bağlantısı açılamadı:", error); }
document.addEventListener("visibilitychange",()=>{if(!document.hidden){reconcileStock();detectTimeZoneChange();render();checkMedicineAlerts();syncNativeNotifications();consumeNativeAlarmActions().then(()=>{syncFullScreenAlarms(true);checkReminders();});}});
window.setInterval(checkMedicineAlerts,60000);
window.setInterval(()=>{consumeNativeAlarmActions().then(checkReminders);},REMINDER_CHECK_INTERVAL);
window.setTimeout(checkReminders,1500);
})();