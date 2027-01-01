(() => {
"use strict";
const $ = id => document.getElementById(id);

const STORE = "ilac-hatirlatici-v1";
const ALERT_STORE = "ilac-hatirlatici-alerts-v1";
const persistSettings = () => {
  try { localStorage.setItem(SETTINGS_STORE, JSON.stringify(settings)); }
  catch (error) { $("status").textContent = "Bildirim ayarları kaydedilemedi: " + (error.message || error); }
};
// Kayıtlı PIN doğrulaması: { ile başlayan kayıt v2 (PBKDF2); eski 16 haneli özet →
// birebir karşılaştırma (başarılıysa Web Crypto varsa v2'ye yükseltilir).
async function verifyPinStored(pin) {
  const stored = String(settings.lockPin || "");
  if (!stored) return true;
  if (stored.startsWith("{")) {
    try {
      const record = JSON.parse(stored);
      if (record && record.v === 2 && record.salt && record.hash) {
        return (await pinHashV2(pin, record.salt)) === record.hash;
      }
    } catch (error) { /* bozuk kayıt → eşleşmez */ }
    return false;
  }
  if (pinHash(pin) !== stored) return false;
  // Eski biçim eşleşti: Web Crypto varsa kaydı yükselt (tek seferlik geçiş).
  const subtle = pinCryptoSubtle();
  if (subtle) {
    try {
      const salt = await pinSalt();
      const hash = await pinHashV2(pin, salt);
      settings = {...settings, lockPin: JSON.stringify({v: 2, salt, hash, it: PIN_PBKDF2_ITERATIONS})};
      persistSettings();
    } catch (error) { /* yükseltme başarısızsa eski kayıt kalır */ }
  }
  return true;
}
async function setPinStored(pin) {
  const subtle = pinCryptoSubtle();
  if (!subtle) {
    settings = {...settings, lockPin: pinHash(pin)};
    const status = $("status");
    if (status) status.textContent = "Uyarı: Cihazda güvenli şifreleme (Web Crypto) bulunamadı; PIN eski yöntemle saklandı.";
    return;
  }
  const salt = await pinSalt();
  const hash = await pinHashV2(pin, salt);
  settings = {...settings, lockPin: JSON.stringify({v: 2, salt, hash, it: PIN_PBKDF2_ITERATIONS})};
}
// Yanlış PIN ortak akışı: sayacı artırır, gerekiyorsa beklemeyi kurar ve mesajı yazar.
function lockPinFailed() {
  const fails = Number(settings.lockFails || 0) + 1;
  const wait = pinLockSecondsForFails(fails);
  settings = {...settings, lockFails: fails, lockUntil: wait > 0 ? Date.now() + wait * 1000 : 0};
  persistSettings();
  $("lockError").textContent = wait > 0 ? pinLockedMessage(wait) : "PIN hatalı, tekrar deneyin.";
  $("lockInput").value = "";
  return false;
}
// Başarılı PIN: sayaçları temizler (değişiklik varsa kaydeder).
function lockPinSucceeded() {
  if (Number(settings.lockFails || 0) || Number(settings.lockUntil || 0)) {
    settings = {...settings, lockFails: 0, lockUntil: 0};
    persistSettings();
  }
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
  const remaining = pinLockRemainingSeconds();
  $("lockError").textContent = remaining > 0 ? pinLockedMessage(remaining) : "";
  try { $("lockInput").focus(); } catch (error) { /* odak zorunlu değil */ }
  return true;
}
function hideLockScreen() {
  const node = $("lockScreen");
  if (node) node.classList.add("hidden");
  $("lockInput").value = "";
}
async function unlockWithPin() {
  if (!lockIsSet()) { hideLockScreen(); return true; }
  // Tur 43 (#90): çok fazla yanlış deneme varsa artan bekleme uygulanır.
  const remaining = pinLockRemainingSeconds();
  if (remaining > 0) {
    $("lockError").textContent = pinLockedMessage(remaining);
    $("lockInput").value = "";
    return false;
  }
  const pin = String($("lockInput").value || "").trim();
  if (!pin) { $("lockError").textContent = "PIN girin."; return false; }
  // Hızlı yol: eski özet kaydı + Web Crypto yoksa (jsdom/eski WebView) senkron karşılaştır —
  // davranış ve test uyumu için DOM güncellemesi aynı tikte tamamlanır.
  const stored = String(settings.lockPin || "");
  if (!stored.startsWith("{") && !pinCryptoSubtle()) {
    if (pinHash(pin) !== stored) {
      return lockPinFailed(pin.length > 0);
    }
    lockPinSucceeded();
    hideLockScreen();
    $("status").textContent = "Kilit açıldı.";
    return true;
  }
  const ok = await verifyPinStored(pin);
  if (!ok) return lockPinFailed();
  lockPinSucceeded();
  hideLockScreen();
  $("status").textContent = "Kilit açıldı.";
  return true;
}
async function saveLockPin() {
  const pin = String($("pinNew").value || "").trim();
  const repeat = String($("pinRepeat").value || "").trim();
  if (!/^\d{4,6}$/.test(pin)) { $("pinError").textContent = "PIN 4–6 haneli rakam olmalı."; return false; }
  if (pin !== repeat) { $("pinError").textContent = "PIN’ler eşleşmiyor."; return false; }
  await setPinStored(pin);
  settings = {...settings, lockEnabled: true, lockFails: 0, lockUntil: 0};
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
  settings = {...settings, lockEnabled: false, lockPin: "", bioId: "", lockFails: 0, lockUntil: 0};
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
  // Punto değişince üst çubuk yüksekliği de değişir; sayfa paneli hizası güncellenir.
  syncTopbarHeight();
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
const APP_BUILD = "2026.12.25.62";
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
// Sıralama tercihi cihazda saklanır; açılışta son seçim geri gelir.
// Tur 26: durum filtresi (Tümü · Acil · Yakın · Süresi geçen) kaldırıldığı için
// filtre deposu ve anahtarları da silindi.
const SORT_STORE = "ilac-takip-sort-v1";
const SORT_KEYS = ["actualEnd", "prescriptionDate", "prescribedEndDate", ""];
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
// Tur 45 (#94): stok temelli filtre (rapor bulgusu 9.3) — Tur 26'da kaldırılan hatırlatıcı
// aciliyet filtresinin geri dönüşü DEĞİL; arama satırındaki ayrı seçmelikten çalışır ve
// tercih cihazda saklanır. Tümü (varsayılan) mevcut davranışı korur.
// NOT: Tur 26'da kaldırılan DURUM filtresi (Tümü · Acil · Yakın · Süresi geçen çipleri ve
// eski filtre deposu) geri gelmiyor; stok filtresinin deposu kasıtlı olarak farklıdır.
const FILTER_STORE = "ilac-takip-stock-filter-v1";
const FILTER_KEYS = ["", "outOfStock", "lowStock", "endingSoon"];
const FILTER_DAYS = 7;
let filterKey = readStoredChoice(FILTER_STORE, FILTER_KEYS, "");
function matchesFilter(m) {
  if (!filterKey) return true;
  const stock = Number(m.stock) || 0, daily = Number(m.dailyUse) || 0;
  if (filterKey === "outOfStock") return daily > 0 && stock === 0;
  if (filterKey === "lowStock") return daily > 0 && stock > 0 && stock / daily <= FILTER_DAYS;
  if (filterKey === "endingSoon") {
    if (daily > 0 && stock === 0) return false;   // tükenmiş olan zaten "Stoku biten"de
    // Reçete bitişi VEYA stok bitişinden herhangi biri yakın olabilir (rapor 9.1: iki ayrı kavram).
    const candidates = [actualEnd(m), parseDateValue(m.prescribedEndDate)].filter(Boolean);
    if (!candidates.length) return false;
    return candidates.some(end => {
      const days = daysUntil(end);
      return days !== null && days >= 0 && days <= FILTER_DAYS;
    });
  }
  return true;
}
// Tur 39/41: kart başına ⋮ menüleri (ilaç + hatırlatıcı) — dış tık/Escape ile kapanır
// (dinleyici bir kez bağlanır; ilaç listesi boşken de hatırlatıcı menüsü için bağlanır).
let medMenuOutsideBound = false;
function bindMenuOutsideClose() {
  if (medMenuOutsideBound) return;
  medMenuOutsideBound = true;
  const closeAllMenus = () => {
    document.querySelectorAll(".medicine-menu,.reminder-menu").forEach(el => el.classList.add("hidden"));
    document.querySelectorAll('.kebab[aria-expanded="true"],.reminder-kebab[aria-expanded="true"]')
      .forEach(el => el.setAttribute("aria-expanded", "false"));
  };
  document.addEventListener("click", event => {
    if (event.target && event.target.closest && event.target.closest(".medicine-menu,.reminder-menu,.kebab,.reminder-kebab")) return;
    closeAllMenus();
  });
  document.addEventListener("keydown", event => { if (event.key === "Escape") closeAllMenus(); });
}
const PAGE_SIZE = 10;
const normalizeMedicine = m => ({
  ...m,id:m.id||(crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())),
  name:String(m.name||"").trim(),prescriptionDate:String(m.prescriptionDate||""),
  prescribedEndDate:String(m.prescribedEndDate||""),
  stock:Number.isFinite(Number(m.stock))?Math.max(0,Number(m.stock)):0,
  dailyUse:Number.isFinite(Number(m.dailyUse))?Math.max(0,Number(m.dailyUse)):0,
  stockUpdatedAt:parseDateValue(m.stockUpdatedAt)?dateKeyFrom(parseDateValue(m.stockUpdatedAt)):todayKey(),
  // Stoğun tükendiği gün (denetim B4): yalnızca o gün "stok bitişi" tarihi gösterilir.
  stockZeroAt:parseDateValue(m.stockZeroAt)?dateKeyFrom(parseDateValue(m.stockZeroAt)):undefined,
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
  const {lockPin, bioId, lockEnabled, lockMinutes, lockFails, lockUntil, ...safe} = settings;
  return safe;
}
function backupHistoryLimits() {
  // S2 (#133): doz geçmişi için TEK sınır. Geri yükleme artık budama yapmadığı için
  // yedeğin kabul sınırı canlı kayıt sınırıyla aynı olmak zorunda; aksi hâlde doğrulama
  // 20.000 kayda izin verip geri yükleme 400'de kesiyordu (sessiz veri kaybı).
  return {logKeys: REMINDER_LOG_LIMIT, noteKeys: 5000, reminders: 5000};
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
    view: {sortKey}
  };
}
/* ---- Tur 30: dosya çıkarma (tarayıcı indirmesi · APK kaydet/paylaş) ----- */
// Tarayıcıda blob bağlantısı dosyayı indirir. Capacitor WebView'ında indirme
// dinleyicisi olmadığı için aynı yol APK'da sessizce boş dönüyordu; artık
// native SaveFile köprüsü kullanılıyor (android/.../SaveFilePlugin.kt):
//   save  → İndirilenler/İlaç Takip klasörüne yazar (uygulama silinse de kalır)
//   share → WhatsApp/Drive/e-posta paylaşım menüsünü açar
function saveFileBridge() {
  const capacitor = window.Capacitor;
  if (!capacitor || !capacitor.Plugins) return null;
  if (typeof capacitor.isNativePlatform === "function" && !capacitor.isNativePlatform()) return null;
  const bridge = capacitor.Plugins.SaveFile;
  return bridge && typeof bridge.save === "function" ? bridge : null;
}
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    if (typeof blob.arrayBuffer === "function") {
      blob.arrayBuffer().then(buffer => {
        const bytes = new Uint8Array(buffer);
        let binary = "";
        const chunk = 0x8000;
        for (let index = 0; index < bytes.length; index += chunk) {
          binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk));
        }
        resolve(window.btoa(binary));
      }).catch(reject);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
    reader.onerror = () => reject(reader.error || new Error("Dosya okunamadı."));
    reader.readAsDataURL(blob);
  });
}
function downloadBlobInBrowser(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
// Dönüş: { mode: "download" | "saved" | "shared", path }
async function deliverFile(blob, fileName, options = {}) {
  const bridge = saveFileBridge();
  if (!bridge) {
    downloadBlobInBrowser(blob, fileName);
    return { mode: "download" };
  }
  const base64 = await blobToBase64(blob);
  const payload = {fileName, mimeType: blob.type || "application/octet-stream", base64};
  if (options.share && typeof bridge.share === "function") {
    const shared = await bridge.share(payload);
    return { mode: "shared", path: (shared && shared.fileName) || fileName };
  }
  try {
    const saved = await bridge.save(payload);
    return { mode: "saved", path: (saved && (saved.path || saved.uri)) || fileName };
  } catch (error) {
    // Kaydetme başarısızsa (ör. izin yok) paylaşım menüsüne düş: kullanıcı yine kaydedebilir.
    if (typeof bridge.share === "function") {
      const shared = await bridge.share(payload);
      return { mode: "shared", path: (shared && shared.fileName) || fileName };
    }
    throw error;
  }
}
// Kaydedilen dosyanın yerini durum satırında gösterir (APK: İndirilenler/İlaç Takip).
function fileResultNote(result) {
  if (!result) return "";
  if (result.mode === "saved") return " · kaydedildi: " + result.path;
  if (result.mode === "shared") return " · paylaşım menüsü açıldı";
  return "";
}
// Tur 43 (#90): son yedek bilgisi — tarih, boyut ve içerik sayıları saklanır,
// "Yedek geçmişi" ekranında gösterilir (rapor bulguları 4.3 / 9.6).
const LAST_BACKUP_STORE = "ilac-takip-last-backup-v1";
function readLastBackup() {
  try {
    const value = JSON.parse(localStorage.getItem(LAST_BACKUP_STORE) || "null");
    return value && typeof value === "object" && typeof value.at === "number" ? value : null;
  } catch { return null; }
}
function recordBackupInfo(payload, size) {
  try {
    localStorage.setItem(LAST_BACKUP_STORE, JSON.stringify({
      at: Date.now(), size,
      medicines: payload.medicines.length,
      reminders: payload.reminders.length,
      doseLog: Object.keys(payload.doseLog).length,
      doseNotes: Object.keys(payload.doseNotes).length,
      format: payload.format, version: payload.version
    }));
  } catch (error) { console.warn("Son yedek bilgisi yazılamadı:", error); }
}
const fmtBackupSize = size => size >= 1024 * 1024 ? (size / 1048576).toFixed(1) + " MB"
  : size >= 1024 ? Math.round(size / 102.4) / 10 + " KB" : size + " B";
async function downloadBackup(options = {}) {
  try {
    const payload = buildBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type:"application/json;charset=utf-8"});
    recordBackupInfo(payload, blob.size);
    if ($("snapshotDialog")?.open) renderSnapshots();
    const fileName = "ilac-takip-yedek-" + todayKey() + ".json";
    const result = await deliverFile(blob, fileName, {share: Boolean(options.share)});
    const parts = [medicines.length + " ilaç kaydı"];
    if (payload.reminders.length) parts.push(payload.reminders.length + " hatırlatıcı");
    if (Object.keys(payload.doseLog).length) parts.push(Object.keys(payload.doseLog).length + " doz kaydı");
    if (Object.keys(payload.doseNotes).length) parts.push(Object.keys(payload.doseNotes).length + " not");
    parts.push("tercihler");
    $("status").textContent = (options.share ? "Yedek paylaşıma hazır: " : "Yedek: ")
      + parts.join(", ") + fileResultNote(result) + ".";
  } catch(error) {
    $("status").textContent = "Yedek oluşturulamadı: " + (error.message || error);
  }
}
// S3 (#135): alan düzeyinde doğrulama. Boş/eksik alan geçerlidir; DOLU bir tarih alanı
// parseDateValue() ile çözülemiyorsa yedek tümüyle reddedilir (hangi kayıt, hangi alan
// olduğu yazılır). Önceden "31.02.2026" gibi metinler normalize edilip saklanıyordu.
const MEDICINE_DATE_FIELDS = [
  ["prescriptionDate", "reçete tarihi"],
  ["prescribedEndDate", "doz bitiş tarihi"],
  ["stockUpdatedAt", "stok sayım tarihi"],
  ["stockZeroAt", "stok tükenme tarihi"]
];
const MEDICINE_NUMBER_FIELDS = [["stock", "stok"], ["dailyUse", "günlük kullanım"]];
// Sayısal alan: sonlu sayı ya da sayısal metin kabul edilir; boolean/nesne/dizi/boş metin
// sessizce 0'a çevrilmez.
function backupNumberField(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}
// S3 (#135): doz geçmişi anahtarı <hatırlatıcı>|<YYYY-MM-DD>T<HH:MM> ya da
// manual|<ilaç>|<YYYY-MM-DD>T<HH:MM> biçimindedir. Tarih/saat gerçekten var olan bir
// zaman olmalı: "2026-02-31T08:00" gibi taşan değerler mart ayına kaymaz, reddedilir.
function parseDoseLogKey(key) {
  const parts = String(key || "").split("|");
  const manual = parts[0] === MANUAL_LOG_PREFIX;
  const expected = manual ? 3 : 2;
  if (parts.length !== expected || !parts[0] || (manual && !parts[1])) return {error: "key"};
  const stamp = parts[manual ? 2 : 1];
  const at = parseOccurrenceKey(stamp);
  if (!at || occurrenceKey(at) !== stamp) return {error: "date"};
  return {manual, ref: manual ? parts[1] : parts[0], at};
}
const DOSE_LOG_DROP_LABELS = {
  key: "bozuk anahtar",
  date: "okunamayan tarih",
  state: "geçersiz durum",
  manual: "karşılığı olmayan elle eklenmiş kayıt"
};
function doseLogDropSummary(report) {
  return Object.keys(DOSE_LOG_DROP_LABELS)
    .filter(reason => report.dropped[reason] > 0)
    .map(reason => report.dropped[reason] + " " + DOSE_LOG_DROP_LABELS[reason])
    .join(", ");
}
// S3 (#135): doz geçmişi kayıtlarını ilaç/hatırlatıcı referanslarıyla birlikte ayıklar.
//   • Yapısal olarak bozuk kayıt (anahtar, tarih, durum) ya da ilacı yedekte olmayan
//     "manual" kayıt HİÇ saklanmaz; sayısı ve nedeni kullanıcıya bildirilir.
//   • Hatırlatıcısı yedekte olmayan kayıt (başka cihaz / silinmiş hatırlatıcı) saklanır
//     ama "eşleşmedi" olarak sayılır: geçmişte "Silinmiş hatırlatıcı" olarak görünür.
function classifyDoseLog(entries, medicineIds, reminderIds) {
  const report = {total: entries.length, kept: 0, unmatched: 0, droppedTotal: 0,
    dropped: {key: 0, date: 0, state: 0, manual: 0}};
  const kept = {};
  const drop = reason => { report.dropped[reason] += 1; report.droppedTotal += 1; };
  for (const [key, entry] of entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)
      || !Object.prototype.hasOwnProperty.call(HISTORY_STATE_LABELS, entry.state)) {
      drop("state");
      continue;
    }
    const parsed = parseDoseLogKey(key);
    if (parsed.error) { drop(parsed.error); continue; }
    if (parsed.manual && !medicineIds.has(parsed.ref)) { drop("manual"); continue; }
    if (!parsed.manual && !reminderIds.has(parsed.ref)) report.unmatched += 1;
    kept[key] = {...entry, state: entry.state};
    report.kept += 1;
  }
  return {kept, report};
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
    // S3 (#135): dolu tarih alanları gerçek bir güne çözülmeli.
    for (const [field, label] of MEDICINE_DATE_FIELDS) {
      if (m[field] == null) continue;
      const text = String(m[field]).trim();
      if (!text) continue;
      if (!parseDateValue(text)) {
        throw new Error((index+1) + ". kaydın " + label + " geçersiz: \"" + text + "\". Yedek geri yüklenmedi.");
      }
    }
    // S3 (#135): stok ve günlük kullanım sonlu, negatif olmayan sayı olmalı.
    for (const [field, label] of MEDICINE_NUMBER_FIELDS) {
      if (m[field] == null) continue;
      const value = backupNumberField(m[field]);
      if (!Number.isFinite(value) || value < 0) {
        throw new Error((index+1) + ". kaydın " + label + " değeri geçersiz: "
          + JSON.stringify(m[field]) + ". Yedek geri yüklenmedi.");
      }
    }
    return normalizeMedicine({...m, id});
  });
  return restored;
}
// Yedekteki ek bölümler (sürüm 2): yalnızca bilinen alanlar ve sınırlı sayıda kabul edilir.
function validateBackupExtras(data, validatedMedicines) {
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
    // S2 (#133): sınır aşılırsa geri yükleme BAŞLAMADAN, hiçbir veri değişmeden reddedilir.
    if (entries.length > limits.logKeys) {
      throw new Error("Yedekteki doz geçmişi çok büyük: " + entries.length + " kayıt, en fazla "
        + limits.logKeys + " kayıt geri yüklenebilir. Hiçbir veri değiştirilmedi.");
    }
    // S3 (#135): kayıtlar hatırlatıcı/ilaç kimlikleriyle çapraz doğrulanır. Referans
    // kümesi: yedekte hatırlatıcı bölümü varsa o (cihazdaki liste değiştirilecek),
    // yoksa cihazdaki hatırlatıcılar (S4/F: yedekte bölüm yoksa cihazdaki kalır).
    const medicineIds = new Set((validatedMedicines || []).map(item => item.id));
    const reminderIds = new Set((extras.reminders || reminders).map(item => item.id).filter(Boolean));
    const classified = classifyDoseLog(entries, medicineIds, reminderIds);
    extras.doseLog = classified.kept;
    extras.doseLogReport = classified.report;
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
    const {lockPin, bioId, lockEnabled, lockMinutes, lockFails, lockUntil, ...safe} = data.preferences;
    extras.preferences = normalizeSettings({...settings, ...safe, lockPin: settings.lockPin, lockEnabled: settings.lockEnabled, lockMinutes: settings.lockMinutes, bioId: settings.bioId});
  }
  if (isObject(data.view)) {
    // Tur 26: eski yedeklerdeki durum filtresi alanı yok sayılır (filtre kaldırıldı).
    extras.view = {sortKey: SORT_KEYS.includes(data.view.sortKey) ? data.view.sortKey : null};
  }
  return extras;
}
// Faz 4 / Issue #129 (S1): Yedekten gelen stok, dışa aktarma anındaki fotoğraftır.
// Sayım işareti geçmişte kalırsa reconcileStock() aradaki günleri topluca düşürüp stoğu
// sıfıra indiriyordu. Geri yüklemede sayım bugünden başlatılır: sınır, ilacın (yedekteki)
// hatırlatıcı saatine göre bugün ya da yarın olur — yani normal bir açılışta hesaplanan
// sınırın aynısı. Böylece bugün için toplu düşüm olmaz, ertesi günden itibaren normal
// günlük düşüm sürer.
function restoreBoundaryKey(m, reminderSource) {
  const fallback = clockMinutes(settings.stockTime);
  let threshold = fallback;
  if (settings.stockTimeMode !== "fixed" && m && m.id) {
    let earliest = Infinity;
    for (const reminder of reminderSource || []) {
      if (!reminder || !reminder.enabled || reminder.kind !== "medicine" || reminder.medicineId !== m.id) continue;
      const minutes = clockMinutes(reminder.time, NaN);
      if (Number.isFinite(minutes)) earliest = Math.min(earliest, minutes);
    }
    if (Number.isFinite(earliest)) threshold = earliest;
  }
  const now = new Date();
  return addDaysToKey(todayKey(), now.getHours() * 60 + now.getMinutes() >= threshold ? 1 : 0);
}
// Günlük "Aldım" sayaçları (stockDoses) eski günlere ait olduğu için yeni sayıma
// taşınmaz; aksi hâlde geri yüklemeden sonra "Atladım" iadesi stoğa fazladan ekler.
// Stoğu bitmiş ilaçların durumu korunur (stock 0 + stockZeroAt olduğu gibi kalır).
function rebaseRestoredStock(records, reminderSource) {
  return records.map(m => {
    const stock = Number(m.stock) || 0;
    return {
      ...m,
      stockUpdatedAt: restoreBoundaryKey(m, reminderSource),
      stockDoses: {},
      stockZeroAt: stock <= 0 ? m.stockZeroAt : undefined
    };
  });
}
// Issue #131 (§8): geri yükleme sonrası bellek ve ekran tazeleme.
// Doz geçmişi (doseLog) ve doz notları (doseNotes) bellekte kopya tutmaz: her okumada
// depodan alınırlar (readReminderLog / readDoseNotes). Bu yüzden atomik yazma bittiğinde
// kendiliğinden günceldirler. Hatırlatıcılar ise `reminders` dizisinde tutulur; geri
// yükleme REMINDER_STORE'u değiştirdiği için bu dizi depodan yeniden okunmalıdır — aksi
// hâlde uygulama yeniden açılana kadar "bugünkü doz" ve hatırlatıcı ekranı eski listeyi
// gösteriyordu. Sıra önemlidir: önce bellek (reminders), sonra çizim, en son bildirim /
// alarm eşitlemesi — böylece bildirimler de taze listeye göre planlanır.
function refreshAfterRestore() {
  reminders = readReminders();
  // Çizim hatası geri yüklemeyi geri almaz: veri depoya yazıldı, ekran bir sonraki
  // çizimde/yeniden açılışta tazelenir. Aksi hâlde kullanıcı "geri yüklenemedi" sanırdı.
  try {
    // Yedekte bulunmayan bir hatırlatıcının alarm penceresi açık kaldıysa kapatılır;
    // aksi hâlde kullanıcı artık var olmayan bir dozu onaylayabiliyordu.
    if (alarmCurrent && !reminders.some(item => item.id === alarmCurrent.reminder.id)) closeAlarm();
    render();
    renderHistory();
    renderReminderList();
    renderReminderBanner();
    checkMedicineAlerts();
    // force=true: açılışta yapılan senkronizasyon 30 saniyelik aralığı doldurduğu için
    // zorlanmazsa yeni hatırlatıcılar planlanmazdı.
    syncNativeNotifications(true);
  } catch (error) {
    console.warn("Geri yükleme sonrası ekran tazelenemedi:", error);
  }
}
// ---- S4 (#137): bölüm bazlı geri yükleme planı --------------------------
// Her bölüm için üç durum ayrılır: "absent" (alan yedekte yok), "empty" (alan var ama
// açıkça boş dizi/nesne), "full" (dolu). Eksik alan boş bölüm gibi yorumlanmaz: o bölüm
// cihazda kalır. Onay metni ile gerçek yazma aynı plandan üretilir; böylece ikisi
// birbirinden ayrışamaz.
const RESTORE_SECTION_LABELS = {
  medicines: "İlaç listesi", reminders: "Hatırlatıcılar", doseLog: "Doz geçmişi", doseNotes: "Doz notları"
};
function restoreRawCount(value) {
  if (Array.isArray(value)) return value.length;
  return value && typeof value === "object" ? Object.keys(value).length : 0;
}
function buildRestorePlan(data, extras, restored) {
  const has = key => Object.prototype.hasOwnProperty.call(data, key) && data[key] != null;
  const section = (key, storeKey, value, keptCount) => {
    const present = has(key);
    const raw = present ? restoreRawCount(data[key]) : 0;
    return {
      key, label: RESTORE_SECTION_LABELS[key], storeKey,
      state: present ? (raw ? "full" : "empty") : "absent",
      rawCount: raw,
      keptCount: present ? keptCount : 0,
      action: present ? "replace" : "keep",
      payload: present ? JSON.stringify(value) : null
    };
  };
  return [
    section("medicines", STORE, restored, restored.length),
    section("reminders", REMINDER_STORE, extras.reminders, extras.reminders ? extras.reminders.length : 0),
    section("doseLog", REMINDER_LOG_STORE, extras.doseLog, extras.doseLog ? Object.keys(extras.doseLog).length : 0),
    section("doseNotes", DOSE_NOTE_STORE, extras.doseNotes, extras.doseNotes ? Object.keys(extras.doseNotes).length : 0)
  ];
}
// Cihazda o an duran kayıt sayısı ("kalacak" / "silinecek" bilgisi için).
function restoreDeviceCount(key) {
  if (key === "reminders") return reminders.length;
  if (key === "doseLog") return Object.keys(readReminderLog()).length;
  if (key === "doseNotes") return Object.keys(readDoseNotes()).length;
  return medicines.length;
}
// Onay öncesi bölüm bazlı önizleme. Satırlar plan ile birebir aynı kaynaktan gelir.
function restorePlanLines(plan) {
  return plan.map(section => {
    const device = restoreDeviceCount(section.key);
    if (section.action === "keep") {
      return "• " + section.label + ": yedekte yok — cihazdaki " + device + " kayıt olduğu gibi kalacak";
    }
    if (section.state === "empty") {
      return "• " + section.label + ": yedekte açıkça boş — cihazdaki " + device + " kayıt silinecek";
    }
    const kept = section.keptCount !== section.rawCount
      ? " (doğrulama sonrası " + section.keptCount + " kayıt yazılacak)"
      : "";
    return "• " + section.label + ": yedekte " + section.rawCount + " kayıt" + kept
      + " — cihazdaki " + device + " kayıt değiştirilecek";
  });
}
// Tercihler ve liste sırası veri deposu değildir; davranışları ayrı satırlarda anlatılır.
function restorePlanPreferenceLines(data, extras) {
  const lines = [];
  // Sayı YEDEKTEKİ ham alandan gelir: normalizeSettings boş nesneyi varsayılanlarla
  // doldurduğu için "açıkça boş" ile "dolu" ayrımı ancak ham veride görülür.
  const rawCount = Object.prototype.hasOwnProperty.call(data, "preferences") && data.preferences != null
    ? restoreRawCount(data.preferences) : -1;
  if (rawCount < 0) lines.push("• Tercihler: yedekte yok — cihazdaki ayarlar olduğu gibi kalacak");
  else if (!rawCount) lines.push("• Tercihler: yedekte açıkça boş — cihazdaki ayarlar değişmeyecek");
  else lines.push("• Tercihler: yedekte " + rawCount + " ayar — cihazdaki ayarlar güncellenecek");
  lines.push(extras.view && extras.view.sortKey !== null
    ? "• Liste sırası: yedekten uygulanacak (" + extras.view.sortKey + ")"
    : "• Liste sırası: değişmeyecek");
  return lines;
}
async function restoreBackupFile(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    $("status").textContent = "Yedek dosyası 10 MB sınırını aşıyor.";
    return;
  }
  try {
    const data = JSON.parse(await file.text());
    // S3 (#135): önce ilaç alanları doğrulanır (tarih/stok/kullanım), sonra ek bölümler.
    // Doz geçmişi çapraz kontrolü ilaç kimliklerini kullandığı için sıra önemlidir;
    // iki adım da yazmadan ÖNCE çalışır, hata hâlinde hiçbir veri değişmez.
    const validated = validateBackup(data);
    const extras = validateBackupExtras(data, validated);
    // Sayımı geri yükleme gününe tabanla (S1); yedekte hatırlatıcı varsa sınır onların
    // saatine göre hesaplanır, yoksa cihazdaki liste kullanılır (v1 uyumluluğu).
    const restored = rebaseRestoredStock(validated, extras.reminders || reminders);
    const doseLogReport = extras.doseLogReport || null;
    const droppedNote = doseLogReport && doseLogReport.droppedTotal
      ? doseLogReport.droppedTotal + " doz kaydı geçersiz olduğu için alınmadı (" + doseLogDropSummary(doseLogReport) + ")"
      : "";
    const unmatchedNote = doseLogReport && doseLogReport.unmatched
      ? doseLogReport.unmatched + " doz kaydı eşleşen bir hatırlatıcıya ait değil; geçmişte “Silinmiş hatırlatıcı” olarak görünecek"
      : "";
    // S4 (#137): bölüm bazlı önizleme + onay. Plan hem metni hem yazılacak değerleri
    // üretir; kullanıcı ne görüyorsa o uygulanır. Onaylanmazsa hiçbir anahtar değişmez.
    const plan = buildRestorePlan(data, extras, restored);
    const accepted = window.confirm(
      ["Yedekten geri yükleme önizlemesi:", ...restorePlanLines(plan),
        ...restorePlanPreferenceLines(data, extras)]
        .concat(data.version === 1
          ? ["Sürüm 1 yedeği: yalnızca ilaç listesi içerir; yukarıda \"yedekte yok\" yazan bölümler cihazda kalır."]
          : [])
        .concat(droppedNote ? [droppedNote + "."] : [])
        .concat(unmatchedNote ? [unmatchedNote + "."] : [])
        .concat("Devam edilsin mi?")
        .join("\n")
    );
    if (!accepted) return;
    // S5 (#139): geri dönüş kopyası YAZILMADAN hiçbir veri anahtarına dokunulmaz.
    // Kopya yazılamazsa (kota/depolama) geri yükleme başlamaz ve mevcut veri aynen kalır.
    if (!pushRestoreSnapshot()) {
      $("status").textContent = "Geri yükleme öncesi otomatik kopya oluşturulamadı (depolama dolu olabilir); hiçbir veri değiştirilmedi.";
      return;
    }
    // Tur 43 (#90): atomik geri yükleme (rapor bulgusu 4.1). Tüm hedef değerler ÖNCE
    // dizeye çevrilir ve mevcut içerik yedeklenir; yazmalardan biri başarısız olursa
    // eski değerler geri yazılır ve yarı yükleme olmaz. S2 (#133): doz geçmişi
    // kırpılmadan, doğrulanmış hâliyle yazılır.
    const payload = new Map(plan.filter(section => section.payload !== null)
      .map(section => [section.storeKey, section.payload]));
    // S5 (#139) inceleme: tercihler ve liste sırası da atomik kümenin parçası. Aksi hâlde
    // dört veri anahtarı yazıldıktan sonra bu ikisinin yazımı başarısız olursa geri
    // yükleme yarıda kalıyordu; aynı hata hâlinde artık hiçbir anahtar değişmez.
    // Belleğe uygulanacak değerle depoya yazılan değer birebir aynı olsun: eski kod bu
    // birleşimi ayrı bir yazmayla kaydediyordu, artık aynı birleşim atomik kümede.
    if (extras.preferences) payload.set(SETTINGS_STORE, JSON.stringify({...settings, ...extras.preferences}));
    if (extras.view && extras.view.sortKey !== null) payload.set(SORT_STORE, extras.view.sortKey);
    const restoreSafetyCopyAt = schema === 2 ? latestRestoreSafetyCopyAt() : null;
    const previous = new Map([...payload.keys()].map(storeKey => [storeKey, localStorage.getItem(storeKey)]));
    try {
      for (const [storeKey, value] of payload) if (value !== null) localStorage.setItem(storeKey, value);
    } catch (writeError) {
      const rollbackFailures = restorePreviousValues(previous);
      if (rollbackFailures.length) {
        const safetyCopyAvailable = readSnapshots().some(item => item.kind === SNAPSHOT_RESTORE_KIND
          && item.schema === SNAPSHOT_SCHEMA_VERSION && item.at === restoreSafetyCopyAt);
        reconcileRestoreMemoryFromStorage();
        $("status").textContent = restoreRollbackFailureMessage(writeError, rollbackFailures, safetyCopyAvailable);
      } else {
        $("status").textContent = "Yedek geri yüklenirken depolama hatası oluştu; önceki veriler geri alındı. Yedeği küçültüp yeniden deneyin.";
      }
      return;
    }
    medicines = restored;
    try { localStorage.removeItem(ALERT_STORE); } catch {}
    // Tercihler/sıra atomik kümede yazıldı; burada ikinci kez yazılmaz (atomikliği
    // bozmamak için) yalnız belleğe ve ekrana uygulanır.
    if (extras.preferences) {
      settings = {...settings, ...extras.preferences};
      applyTextScale();
      applyTheme();
    }
    if (extras.view && extras.view.sortKey !== null) sortKey = extras.view.sortKey;
    selectedIds.clear();
    currentPage = 1;
    showingArchive = false;
    renderSettingsDialog();
    refreshAfterRestore();
    // S2 (#133): başarı mesajı yedekteki sayıyı değil DEPODA KALAN sayıyı bildirir;
    // böylece "geri yüklendi" denilen kayıt sayısı her zaman gerçek sayıya eşittir.
    const storedCount = storeKey => {
      try {
        const value = JSON.parse(localStorage.getItem(storeKey) || "null");
        if (Array.isArray(value)) return value.length;
        return value && typeof value === "object" ? Object.keys(value).length : 0;
      } catch { return 0; }
    };
    const storedParts = [];
    if (extras.reminders) storedParts.push(storedCount(REMINDER_STORE) + " hatırlatıcı");
    if (extras.doseLog) storedParts.push(storedCount(REMINDER_LOG_STORE) + " doz kaydı");
    if (extras.doseNotes) storedParts.push(storedCount(DOSE_NOTE_STORE) + " doz notu");
    $("status").textContent = restored.length + " ilaç kaydı" + (storedParts.length ? " ve " + storedParts.join(", ") : "")
      + " yedekten geri yüklendi."
      + (droppedNote ? " · " + droppedNote + "." : "")
      + (unmatchedNote ? " · " + unmatchedNote + "." : "");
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
// S5 (#139): kopya şeması sürümlenir. Sürüm 1 (eski) kopyalar yalnız `medicines` taşır ve
// olduğu gibi okunur; sürüm 2 tam kullanıcı verisini taşır. `kind: "restore"` olan kopya
// dosyadan geri yüklemeden önce alınan güvenlik kopyasıdır.
const SNAPSHOT_SCHEMA_VERSION = 2;
const SNAPSHOT_RESTORE_KIND = "restore";
const SNAPSHOT_KIND_LABELS = {restore: "Geri yükleme öncesi otomatik kopya"};
function snapshotSchemaOf(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.medicines)) return 0;
  return snapshot.schema === SNAPSHOT_SCHEMA_VERSION ? 2 : 1;
}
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
// S5 (#139): budama sırası. (1) sabitlenmemiş en eski OTOMATİK kopya, (2) birden fazla
// "geri yükleme öncesi" kopya varsa en eskisi. En yeni geri yükleme kopyası ve
// sabitlenmiş kopyalar sessizce silinmez; aday yoksa liste sınırı aşsa bile budama durur.
function snapshotPruneIndex(list) {
  const index = list.findIndex(item => !item.pinned && item.kind !== SNAPSHOT_RESTORE_KIND);
  if (index >= 0) return index;
  const restores = list
    .map((item, position) => (!item.pinned && item.kind === SNAPSHOT_RESTORE_KIND ? position : -1))
    .filter(position => position >= 0);
  return restores.length > 1 ? restores[0] : -1;
}
function trimSnapshots(list) {
  while (list.length > SNAPSHOT_LIMIT) {
    const index = snapshotPruneIndex(list);
    if (index < 0) break;
    list.splice(index, 1);
  }
}
// Depolama kotası dolarsa aday kopyaları sırayla atıp yeniden dener; yazma yine
// başarısız olursa false döner (çağıran taraf veriye dokunmaz).
function persistSnapshots(list) {
  let guard = 0;
  while (!writeSnapshots(list)) {
    if (guard++ > SNAPSHOT_LIMIT + 2) return false;
    const index = snapshotPruneIndex(list);
    if (index < 0) return false;
    list.splice(index, 1);
  }
  return true;
}
function pushSnapshot(records) {
  const snapshots = readSnapshots();
  const latest = snapshots[snapshots.length - 1];
  // Aynı içerik tekrar tekrar kaydedilmesin.
  if (latest && snapshotSignature(latest.medicines) === snapshotSignature(records)) return false;
  snapshots.push({ at: new Date().toISOString(), medicines: records.map(m => ({...m})) });
  // Tur 43 (#90): sabitlenen kopyalar otomatik temizlemeden etkilenmez (rapor bulgusu 4.2).
  trimSnapshots(snapshots);
  persistSnapshots(snapshots);
  if ($("snapshotDialog")?.open) renderSnapshots();
  return true;
}
// Kopya için depodaki dizi okunur; çözülemezse bellek kullanılır. Geri alma, yazmadan
// önce tam olarak DEPODAKİ değerleri sakladığı için kopya da depo hâlinin aynası olmalı:
// bellek ile depo ayrıştığında (ör. önceki bir kota hatası) kopya yanlış hâli tutardı.
function snapshotStoredList(storeKey) {
  try {
    const value = JSON.parse(localStorage.getItem(storeKey) || "null");
    return Array.isArray(value) ? value : null;
  } catch { return null; }
}
// S5 (#139): geri yükleme öncesi TAM kopya (şema 2). O anki tüm kullanıcı verisini taşır:
// ilaçlar, hatırlatıcılar, doz geçmişi, doz notları, cihaza bağlı olmayan tercihler ve
// liste sırası. İçerik tekrarına BAKILMAZ: her kabul edilen geri yükleme geri alınabilir.
function pushRestoreSnapshot() {
  const snapshots = readSnapshots();
  const storedMedicines = snapshotStoredList(STORE);
  const storedReminders = snapshotStoredList(REMINDER_STORE);
  const safetyCopy = {
    at: new Date().toISOString(),
    schema: SNAPSHOT_SCHEMA_VERSION,
    kind: SNAPSHOT_RESTORE_KIND,
    medicines: (storedMedicines || medicines).map(m => ({...m})),
    reminders: (storedReminders || reminders).map(item => ({...item})),
    doseLog: readReminderLog(),
    doseNotes: readDoseNotes(),
    preferences: backupPreferences(),
    view: {sortKey}
  };
  snapshots.push(safetyCopy);
  trimSnapshots(snapshots);
  if (!persistSnapshots(snapshots)) return false;
  const stored = readSnapshots().some(item => item.at === safetyCopy.at
    && item.kind === SNAPSHOT_RESTORE_KIND && item.schema === SNAPSHOT_SCHEMA_VERSION);
  if (!stored) return false;
  if ($("snapshotDialog")?.open) renderSnapshots();
  return true;
}
function latestRestoreSafetyCopyAt() {
  const snapshots = readSnapshots();
  const latest = [...snapshots].reverse().find(item => item.kind === SNAPSHOT_RESTORE_KIND
    && item.schema === SNAPSHOT_SCHEMA_VERSION);
  return latest ? latest.at : null;
}
const fmtSnapshotWhen = at => {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "—";
  return fmt(d) + " " + d.toLocaleTimeString("tr-TR", {hour:"2-digit", minute:"2-digit"});
};
function renderSnapshots() {
  const list = $("snapshotList");
  if (!list) return;
  // Tur 43 (#90): son yedek bilgisi + "yalnızca bu cihazda" uyarısı (rapor 3.3/9.6).
  const status = $("backupStatus");
  if (status) {
    const last = readLastBackup();
    status.innerHTML = "";
    const line = document.createElement("p");
    line.className = "hint backup-status-line";
    if (last) {
      line.textContent = "Son yedek: " + fmtSnapshotWhen(last.at) + " · " + fmtBackupSize(Number(last.size || 0))
        + " · " + last.medicines + " ilaç, " + last.reminders + " hatırlatıcı, " + last.doseLog + " doz kaydı"
        + " (yedek biçimi: " + last.format + " v" + last.version + ").";
    } else {
      line.textContent = "Henüz yedek oluşturmadınız. Telefonunuzu değiştirmeden veya uygulamayı kaldırmadan önce yedek almanız önerilir.";
    }
    const deviceNote = document.createElement("p");
    deviceNote.className = "hint backup-device-note";
    deviceNote.textContent = "İlaç kayıtlarınız yalnızca bu cihazda saklanır; Android otomatik yedeğine dahil değildir. Kalıcı kopya için yedek indirin.";
    status.append(line, deviceNote);
  }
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
    const count = document.createElement("span"); count.className = "hint";
    // S5 (#139): tam kopya (şema 2) bölüm sayılarıyla, geri yükleme öncesi kopya ise
    // açık etiketiyle ayırt edilir; tarih/saat her satırda görünür.
    const sectionCount = (value, list) => list
      ? (Array.isArray(value) ? value.length : 0)
      : (value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value).length : 0);
    count.textContent = snapshot.medicines.length + " ilaç"
      + (snapshotSchemaOf(snapshot) === 2
        ? ", " + sectionCount(snapshot.reminders, true) + " hatırlatıcı, "
          + sectionCount(snapshot.doseLog, false) + " doz kaydı, "
          + sectionCount(snapshot.doseNotes, false) + " not"
        : "")
      + (snapshot.kind === SNAPSHOT_RESTORE_KIND ? " · " + SNAPSHOT_KIND_LABELS.restore : "")
      + (snapshot.pinned ? " · sabitlenmiş" : "");
    label.append(when, count);
    const button = document.createElement("button"); button.type = "button"; button.className = "secondary"; button.textContent = "Geri yükle";
    button.addEventListener("click", () => restoreSnapshot(snapshot));
    // Tur 43 (#90): önemli yedeği otomatik temizlemeden koru.
    const pin = document.createElement("button"); pin.type = "button"; pin.className = "secondary snapshot-pin";
    pin.textContent = snapshot.pinned ? "Sabitlemeyi kaldır" : "Sabitle";
    pin.addEventListener("click", () => {
      const current = readSnapshots();
      const target = current.find(item => item.at === snapshot.at);
      if (target) target.pinned = !target.pinned;
      writeSnapshots(current);
      renderSnapshots();
      $("status").textContent = fmtSnapshotWhen(snapshot.at) + " tarihli yedek " + (target && target.pinned ? "sabitlendi." : "sabitlenmedi.");
    });
    row.append(label, button, pin);
    list.append(row);
  }
}
// Şema 2 kopyasının bölümleri yazılmadan ÖNCE doğrulanır: eksik/bozuk bir kopya (elle
// düzenlenmiş depo, yarım kalmış yazma) hatırlatıcı/geçmiş/not bölümlerini sessizce silmesin.
// Doğrulama başarısızsa hiçbir anahtar değişmez.
function snapshotSectionsOk(snapshot) {
  const isMap = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  return Array.isArray(snapshot.reminders) && isMap(snapshot.doseLog) && isMap(snapshot.doseNotes);
}
function restorePreviousValues(previous) {
  const failed = [];
  for (const [storeKey, value] of previous) {
    try {
      if (value === null) localStorage.removeItem(storeKey);
      else localStorage.setItem(storeKey, value);
      if (localStorage.getItem(storeKey) !== value) failed.push(storeKey);
    } catch {
      failed.push(storeKey);
    }
  }
  return failed;
}
function reconcileRestoreMemoryFromStorage() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORE) || "[]");
    medicines = Array.isArray(stored) ? stored.filter(item => item && typeof item === "object").map(normalizeMedicine) : [];
  } catch { medicines = []; }
  reminders = readReminders();
  settings = readSettings();
  sortKey = readStoredChoice(SORT_STORE, SORT_KEYS, "actualEnd");
  selectedIds.clear();
  currentPage = 1;
  showingArchive = false;
  applyTextScale();
  applyTheme();
  renderSettingsDialog();
  refreshAfterRestore();
}
function restoreRollbackFailureMessage(writeError, failedKeys, safetyCopyAvailable) {
  const detail = writeError && (writeError.message || String(writeError));
  const keys = failedKeys.join(", ");
  if (safetyCopyAvailable) {
    return "Geri yükleme başarısız oldu ve önceki verilerin tamamı geri alınamadı. Depodaki durum kısmen değişmiş olabilir (geri alma hatası: " + keys + "). Otomatik geri dönüş kopyası Yedek Geçmişi'nde korundu. Kurtarmak için Menü > Yedek Geçmişi bölümünü açın; “Geri yükleme öncesi otomatik kopya” satırındaki “Geri yükle” düğmesine basın. İlk hata: " + detail;
  }
  return "Geri yükleme başarısız oldu ve geri alma tamamlanamadı (geri alma hatası: " + keys + "). Otomatik geri dönüş kopyası doğrulanamadı; kopyanın korunduğu garanti edilemiyor. Uygulamayı kapatmadan mevcut verileri dışa aktarmayı deneyin. İlk hata: " + detail;
}
function restoreSnapshot(snapshot) {
  const schema = snapshotSchemaOf(snapshot);
  if (!schema) return;
  if (schema === 2 && !snapshotSectionsOk(snapshot)) {
    $("status").textContent = "Kopya eksik ya da bozuk olduğu için geri yüklenemedi; hiçbir veri değişmedi.";
    return;
  }
  const parts = [snapshot.medicines.length + " ilaç"];
  if (schema === 2) parts.push(snapshot.reminders.length + " hatırlatıcı",
    Object.keys(snapshot.doseLog).length + " doz kaydı",
    Object.keys(snapshot.doseNotes).length + " not");
  if (!window.confirm(fmtSnapshotWhen(snapshot.at) + " tarihli yedek (" + parts.join(", ")
    + ") geri yüklensin mi? Mevcut veriler bu yedekle değiştirilecek.")) return;
  // Geri alma şansı kalsın diye mevcut durum da geçmişe eklenir. Şema 2 kopyası dört
  // anahtarı birden değiştirdiği için geri alma noktası da tam olmalı: yalnız ilaçları
  // saklayan pushSnapshot, hatırlatıcı/geçmiş/not kaybını geri getiremezdi. Kopya
  // yazılamazsa geri yükleme hiç başlamaz (dosyadan geri yüklemedeki kuralın aynısı).
  if (schema === 2) {
    if (!pushRestoreSnapshot()) {
      $("status").textContent = "Geri yükleme öncesi otomatik kopya oluşturulamadı (depolama dolu olabilir); hiçbir veri değişmedi.";
      return;
    }
  } else {
    pushSnapshot(medicines);
  }
  const restored = snapshot.medicines.filter(m => m && typeof m === "object").map(normalizeMedicine);
  // S5 (#139) inceleme: şema 2 kopyası dört veri anahtarının yanında tercihleri ve liste
  // sırasını da değiştirir. Bu ikisi eskiden atomik kümenin DIŞINDA (persistSettings /
  // writeStoredChoice) yazılıyordu: kota hatası hâlinde veri anahtarları yazılmış ama
  // tercih/sıra eski kalmış oluyordu (kısmi geri yükleme). Artık hedef değerler ÖNCE
  // hesaplanır ve aynı atomik kümede yazılır; biri başarısız olursa hepsi geri alınır.
  let nextSettings = null;
  if (schema === 2 && snapshot.preferences && typeof snapshot.preferences === "object"
    && !Array.isArray(snapshot.preferences)) {
    // Kilit PIN'i, biyometri kimliği, kilit süresi ve başarısız deneme sayaçları CİHAZA
    // bağlıdır: kopyadan gelmez, bu cihazdaki değerler korunur.
    const {lockPin, bioId, lockEnabled, lockMinutes, lockFails, lockUntil, ...safe} = snapshot.preferences;
    nextSettings = normalizeSettings({...settings, ...safe, lockPin: settings.lockPin,
      lockEnabled: settings.lockEnabled, lockMinutes: settings.lockMinutes, bioId: settings.bioId});
  }
  const nextSortKey = schema === 2 && snapshot.view && SORT_KEYS.includes(snapshot.view.sortKey)
    ? snapshot.view.sortKey : null;
  const payload = new Map([[STORE, JSON.stringify(restored)]]);
  if (schema === 2) {
    payload.set(REMINDER_STORE, JSON.stringify(snapshot.reminders.map(normalizeReminder)));
    payload.set(REMINDER_LOG_STORE, JSON.stringify(snapshot.doseLog));
    payload.set(DOSE_NOTE_STORE, JSON.stringify(snapshot.doseNotes));
    if (nextSettings) payload.set(SETTINGS_STORE, JSON.stringify(nextSettings));
    if (nextSortKey !== null) payload.set(SORT_STORE, nextSortKey);
  }
  const restoreSafetyCopyAt = schema === 2 ? latestRestoreSafetyCopyAt() : null;
  const previous = new Map([...payload.keys()].map(storeKey => [storeKey, localStorage.getItem(storeKey)]));
  try {
    for (const [storeKey, value] of payload) localStorage.setItem(storeKey, value);
  } catch (error) {
    const rollbackFailures = restorePreviousValues(previous);
    if (rollbackFailures.length) {
      const safetyCopyAvailable = schema === 2 && readSnapshots().some(item => item.kind === SNAPSHOT_RESTORE_KIND
        && item.schema === SNAPSHOT_SCHEMA_VERSION && item.at === restoreSafetyCopyAt);
      reconcileRestoreMemoryFromStorage();
      $("status").textContent = restoreRollbackFailureMessage(error, rollbackFailures, safetyCopyAvailable);
    } else {
      $("status").textContent = "Yedek geri yüklenemedi: " + (error.message || error);
    }
    return;
  }
  medicines = restored;
  try { localStorage.removeItem(ALERT_STORE); } catch {}
  selectedIds.clear(); currentPage = 1; showingArchive = false;
  if (schema === 2) {
    // Değerler yukarıdaki atomik kümede yazıldı; burada yalnız belleğe ve ekrana
    // uygulanır (ikinci bir yazma, atomikliği bozardı).
    if (nextSettings) {
      settings = nextSettings;
      applyTextScale();
      applyTheme();
    }
    if (nextSortKey !== null) sortKey = nextSortKey;
    refreshAfterRestore();
  } else {
    render(); checkMedicineAlerts(); syncNativeNotifications();
  }
  renderSnapshots();
  $("status").textContent = restored.length + " ilaç kaydı " + fmtSnapshotWhen(snapshot.at) + " tarihli yedekten geri yüklendi"
    + (schema === 2 ? " (hatırlatıcılar, doz geçmişi, notlar ve tercihler dahil)" : "") + ".";
}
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
    const nextStock=Math.max(0,Number((stock-deduct).toFixed(4)));
    return {...m,stock:nextStock,stockDoses:pruneStockDoses(marked),stockUpdatedAt:addDaysToKey(lastKey,elapsed),
      // Sayımın kapattığı son gün = stoğun tükendiği gün (denetim B4).
      stockZeroAt:nextStock<=0?addDaysToKey(boundary,-1):undefined};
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
    stockUpdatedAt: m.stockUpdatedAt || stockBoundaryKey(m),
    stockZeroAt: nextStock <= 0 ? (m.stockZeroAt || dayKey) : undefined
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
  medicines[index] = {...m, stock, stockUpdatedAt: stockBoundaryKey(m), stockDoses: pruneStockDoses(stockDosesFor(m)),
    stockZeroAt: stock <= 0 ? (m.stockZeroAt || todayKey()) : undefined};
  save();
  return stock;
}
function actualEnd(m) {
  const stock=Number(m.stock),daily=Number(m.dailyUse);
  if(!Number.isFinite(stock)||!Number.isFinite(daily)||daily<=0)return null;
  // Stok bittiyse gelecek tarih uydurulmaz: eskiden tarih her gün ilerliyordu, bu yüzden
  // "bitti (stok 0)" uyarısının yanında "1 gün kaldı" da çıkıyordu (denetim B4). Yalnızca
  // stoğun gerçekten tükendiği gün tarih döner (o gün "stok bitişi" bildirimi anlamlıdır).
  if(stock<=0){
    const zeroAt=parseDateValue(m.stockZeroAt);
    return zeroAt&&dateKeyFrom(zeroAt)===todayKey()?zeroAt:null;
  }
  const start=parseDateValue(m.stockUpdatedAt)||parseDateValue(todayKey());
  const d=new Date(start.getFullYear(),start.getMonth(),start.getDate());
  const daysOfSupply=Math.ceil(Math.max(0,stock)/daily);
  d.setDate(d.getDate()+Math.max(0,daysOfSupply-1));
  return d;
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
            // Tur 46 (#96): gizlilik modunda ilaç adı verilmez — "Bir ilacınızın …".
            body: settings.notificationPrivacy
              ? "Bir ilacınızın " + dateSourceLabel(target.kind) + " " + fmt(target.date) + ". Eczaneden temin etmeyi planlayın."
              : m.name + " ilacınızın " + dateSourceLabel(target.kind) + " " + fmt(target.date) + ". Eczaneden temin etmeyi planlayın.",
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
let reminders = [];
function writeReminders(list) {
  reminders = list.map(normalizeReminder);
  try { localStorage.setItem(REMINDER_STORE, JSON.stringify(reminders)); }
  catch (error) { $("status").textContent = "Hatırlatıcılar kaydedilemedi: " + (error.message || error); }
  
}
// S2 (#133): geri yüklemede doz geçmişi ARTIK KIRPILMAZ. Yedekteki geçerli kayıtlar
// (doğrulama sınırına kadar, bkz. backupHistoryLimits) olduğu gibi yazılır; sınırı aşan
// yedek ise hiçbir yazma yapılmadan önce açık bir hatayla reddedilir.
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
// Tur 27: hatırlatıcı kartında saat tek başına ve iri gösterilir; tekrar bilgisi
// onun yanında küçük bir etiket olur. Saatlik hatırlatıcıda saat başı önemsiz
// olduğu için yalnızca dakika (":20") yazılır.
function reminderLabel(reminder) {
  const name = reminderMedicineName(reminder);
  const repeat = REPEAT_LABELS[reminder.repeat];
  const minutes = String(reminder.time || "09:00").split(":")[1] || "00";
  const when = reminder.repeat === "weekly" ? "Her " + WEEKDAY_LABELS[reminder.weekday - 1]
    : reminder.repeat === "monthly" ? "Her ayın " + reminder.dayOfMonth + ". günü"
    : reminder.repeat === "hourly" ? "Her saat :" + minutes
    : "Her gün";
  const clock = reminder.repeat === "hourly" ? ":" + minutes : reminder.time;
  return {name, repeat, when, clock, detail: repeat + " · " + when + " " + clock};
}
// Tur 40 (#84): doz metni GÜNLÜK kullanımdan okunur ("2 tablet") — formda "Günlük kullanım" ile
// "Bir kullanımda (doz)" tek alanda birleştirildi. Eski doseAmount alanı kayıtta kalabilir; yok sayılır.
const DOSE_UNITS = ["tablet", "kapsül", "ml", "damla", "ölçek"];
const DEFAULT_DOSE_UNIT = "tablet";
function doseText(medicine) {
  if (!medicine) return "";
  const amount = Number(medicine.dailyUse);
  const unit = DOSE_UNITS.includes(medicine.doseUnit) ? medicine.doseUnit : DEFAULT_DOSE_UNIT;
  if (!Number.isFinite(amount) || amount <= 0) return "";
  const pretty = Number.isInteger(amount) ? String(amount) : String(amount).replace(".", ",");
  return pretty + " " + unit;
}
// Hatırlatıcının bağlı olduğu ilacın doz metni (randevu hatırlatıcısında boş).
// Hatırlatıcıda özel bir doz girildiyse (ör. günde 2 kez alınan ilaçta alarm başına 1)
// o değer kullanılır; yoksa ilacın günlük kullanım bilgisine düşülür.
function reminderDoseText(reminder) {
  if (!reminder || reminder.kind !== "medicine" || !reminder.medicineId) return "";
  const medicine = medicines.find(m => m.id === reminder.medicineId);
  const customDose = Number(reminder.dose);
  if (Number.isFinite(customDose) && customDose > 0) {
    const unit = medicine && DOSE_UNITS.includes(medicine.doseUnit) ? medicine.doseUnit : DEFAULT_DOSE_UNIT;
    const pretty = Number.isInteger(customDose) ? String(customDose) : String(customDose).replace(".", ",");
    return pretty + " " + unit;
  }
  return doseText(medicine);
}
// Gövde metnine eklenecek doz eki: " · 1 tablet" (doz yoksa boş dize).
function reminderDoseSuffix(reminder) {
  const dose = reminderDoseText(reminder);
  return dose ? " · " + dose : "";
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
// Tur 46 (#96): bildirim/alarm gövdesi metni. Gizlilik modu açıkken (rapor Aşama 4:
// "yalnız İlaç zamanı") ilaç adı, doz ve randevu başlığı bildirimde görünmez; saat yine yazılır.
function reminderAlarmBodyText(reminder, occurrence, withHint) {
  const time = " · " + timeLabel(occurrence);
  if (settings.notificationPrivacy) return "Ayrıntılar için uygulamayı açın" + time + ".";
  return reminderDisplayName(reminder) + reminderDoseSuffix(reminder) + time
    + (withHint ? ". Uygulamayı açıp " + SNOOZE_MINUTES + " dakika erteleyebilirsiniz." : "");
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
// Arşivlenen ya da silinen ilacın hatırlatıcısı "canlı" değildir: alarm, yerel bildirim
// ve "Kullanılmadı" uyarısı üretmez. Kayıt defteri/geçmiş silinmez, arşivden çıkarma
// hatırlatıcıyı kendiliğinden geri açar (denetim B3).
function reminderIsLive(reminder) {
  if (!reminder || !reminder.enabled) return false;
  if (reminder.kind !== "medicine") return true;
  const medicine = medicines.find(item => item.id === reminder.medicineId);
  return Boolean(medicine) && !medicine.archived;
}
// İlaç arşivlenip/silinince hatırlatıcı "canlı"lığı değişir; üst uyarı ve zamanlanmış
// yerel bildirimler bir sonraki tazelemeyi beklemeden hemen güncellenir (denetim B3).
function refreshAfterMedicineVisibilityChange() {
  renderReminderBanner();
  syncNativeNotifications(true);
}
// Ekranın üstündeki "kullanılmadı" uyarısı: son 24 saatte kullanılmayan ilaç dozları.
function missedMedicineDoses(now = new Date()) {
  const log = readReminderLog();
  const from = new Date(now.getTime() - 24 * 3600000);
  const missed = [];
  for (const reminder of reminders) {
    if (reminder.kind !== "medicine" || !reminderIsLive(reminder)) continue;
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
  // Tur 34 (#65): uyarı tek satırda kalır (uzun liste ekranı kaplamasın); "Tümü" ile açılır.
  text.className = "reminder-banner-text clamp";
  text.textContent = "Kullanılmadı: " + missed.map(item => reminderMedicineName(item.reminder) + " (" + timeLabel(item.at) + ")").join(", ");
  banner.append(text);
  if (missed.length > 1) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "secondary reminder-banner-more";
    more.textContent = "Tümü";
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", () => {
      const clamped = text.classList.toggle("clamp");
      more.setAttribute("aria-expanded", String(!clamped));
      more.textContent = clamped ? "Tümü" : "Kısa";
    });
    banner.append(more);
  }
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
  banner.append(open, hide);
}
/* ---- Tur 34 (issue #67 / #65): katlanır hatırlatıcı listesi ------------- */
// Şikâyet: her hatırlatıcı satırı ad + tüm saatler + durum + kalan gün metnini aynı anda
// gösteriyordu; 3-4 ilaçta ekran tamamen doluyordu. Artık:
//   • Satır kapalıyken TEK satır: saat rozeti + ad + tekrar bilgisi.
//   • Dokununca açılır: "Sıradaki" saati, doz miktarı (#69) ve işlem düğmeleri.
//   • Liste "Bugün · Yaklaşan · Kapalı" bölümlerine ayrılır; "Kapalı" varsayılan kapalı.
// Tur 36: "Yaklaşan" bölümü kaldırıldı — açık hatırlatıcılar tek listede ("Aktif"),
// kapalı olanlar ayrı ve varsayılan olarak katlı bölümde toplanır.
const REMINDER_SECTIONS = [
  {id: "active", label: "Aktif", open: true},
  {id: "off", label: "Kapalı", open: false}
];
const reminderSectionOpen = {active: true, off: false};
const expandedReminderIds = new Set();
// Satırın bölümü: kapalı hatırlatıcı "off", diğerleri "active".
function reminderSectionOf(reminder) {
  return reminder.enabled ? "active" : "off";
}
function reminderRowNode(reminder) {
  const info = reminderLabel(reminder);
  const next = reminder.enabled ? nextOccurrence(reminder) : null;
  const snoozePending = pendingOccurrence(reminder, new Date(), readReminderLog());
  const expanded = expandedReminderIds.has(reminder.id)
    || Boolean(snoozePending && snoozePending.entry && snoozePending.entry.state === "snoozed");
  const row = document.createElement("article");
  row.className = "reminder-row" + (reminder.enabled ? "" : " disabled");
  row.dataset.id = reminder.id;
  // Tur 41 (#86): satır işlemleri ⋮ menüde (Kapat/Aç · Düzenle · Sil); satır başlığında
  // ok yok — başlığa dokunmak bilgi bloğunu (Sıradaki · Günlük doz · Ertelendi) açar.
  row.innerHTML = '<div class="reminder-headline"><button type="button" class="reminder-head" aria-expanded="' + expanded + '">'
    + '<span class="reminder-main"><strong></strong>'
    + '<span class="reminder-when"><span class="reminder-time"><svg class="menu-ico-svg" aria-hidden="true" focusable="false"><use href="#i-clock"/></svg><b></b></span>'
    + '<span class="reminder-repeat"></span></span></span></button>'
    + '<button type="button" class="reminder-kebab" aria-haspopup="true" aria-expanded="false" aria-label="Hatırlatıcı işlemleri">⋮</button></div>'
    + '<div class="reminder-details' + (expanded ? "" : " hidden") + '">'
    + '<span class="reminder-next hint"></span><span class="reminder-dose hidden"></span>'
    + '<span class="reminder-snooze hidden"></span>'
    + '<div class="reminder-actions">'
    + '<button type="button" class="reminder-take primary hidden">Kullandım</button></div></div>'
    + '<div class="reminder-menu hidden" role="menu" aria-label="Hatırlatıcı işlemleri">'
    + '<button type="button" class="menu-item menu-toggle"></button>'
    + '<button type="button" class="menu-item menu-edit">Düzenle</button>'
    + '<button type="button" class="menu-item danger menu-delete">Sil</button></div>';
  row.querySelector("strong").textContent = (reminder.kind === "appointment" ? "Randevu · " : "İlaç · ") + reminderDisplayName(reminder);
  row.querySelector(".reminder-time b").textContent = info.clock;
  row.querySelector(".reminder-repeat").textContent = info.repeat + " · " + info.when;
  // Saat, "Sıradaki" satırında da kalın yazılır; metin önceki sürümle aynıdır (test uyumu).
  const nextNode = row.querySelector(".reminder-next");
  if (next) {
    nextNode.textContent = "Sıradaki: " + fmt(next) + " ";
    const clockNode = document.createElement("b");
    clockNode.textContent = timeLabel(next);
    nextNode.append(clockNode);
  } else {
    nextNode.textContent = reminder.enabled ? "Bu aralıkta alarm yok (bitiş tarihi geçmiş olabilir)." : "Kapalı";
  }
  // Tur 40 (#84): günlük kullanım ilaç kaydından okunur; günlük kullanım 0 ise satır çizilmez.
  const doseNode = row.querySelector(".reminder-dose");
  const dose = reminderDoseText(reminder);
  doseNode.textContent = dose ? "Günlük " + dose : "";
  doseNode.classList.toggle("hidden", !dose);
  // Tur 36: ertelenen (ya da saati geçmiş) doz satırda görünür ve tek dokunuşla
  // "Kullandım" denerek kapatılabilir — hatırlatıcı menüsünde ertelenen alarm
  // artık görünmez değil.
  const pending = pendingOccurrence(reminder, new Date(), readReminderLog());
  const snoozeNode = row.querySelector(".reminder-snooze");
  const takeButton = row.querySelector(".reminder-take");
  const snoozed = Boolean(pending && pending.entry && pending.entry.state === "snoozed");
  // "Kullandım": ertelenen doz ya da saati geçmiş işaretsiz doz için gösterilir.
  const awaitingDone = Boolean(pending) && (snoozed
    || (!pending.entry && pending.due && pending.due.getTime() <= Date.now()));
  if (snoozeNode) {
    if (snoozed) {
      const dueText = pending.due ? timeLabel(pending.due) : "";
      snoozeNode.textContent = "Ertelendi" + (dueText ? " · " + dueText + "\u2019de tekrar çalacak" : "")
        + (Number(pending.entry.snooze) ? " · " + Number(pending.entry.snooze) + "/" + SNOOZE_LIMIT : "");
    }
    snoozeNode.classList.toggle("hidden", !snoozed);
  }
  if (takeButton) {
    takeButton.classList.toggle("hidden", !awaitingDone);
    takeButton.addEventListener("click", async () => {
      await markDoseFromList(reminder, pending.at);
      // Sıradaki alarmı da kontrol et (sırada başka doz varsa kapanmasın).
      window.setTimeout(checkReminders, 200);
    });
  }
  const head = row.querySelector(".reminder-head");
  const details = row.querySelector(".reminder-details");
  head.addEventListener("click", () => {
    const opening = details.classList.contains("hidden");
    details.classList.toggle("hidden", !opening);
    head.setAttribute("aria-expanded", String(opening));
    if (opening) expandedReminderIds.add(reminder.id); else expandedReminderIds.delete(reminder.id);
  });
  // Tur 41 (#86): ⋮ menü — dış tık/Escape kapatır, tek menü açık kalır.
  const kebab = row.querySelector(".reminder-kebab");
  const menu = row.querySelector(".reminder-menu");
  const closeMenu = () => { menu.classList.add("hidden"); kebab.setAttribute("aria-expanded", "false"); };
  kebab.addEventListener("click", event => {
    event.stopPropagation();
    const opening = menu.classList.contains("hidden");
    document.querySelectorAll(".medicine-menu,.reminder-menu").forEach(el => el.classList.add("hidden"));
    document.querySelectorAll(".kebab,.reminder-kebab").forEach(el => el.setAttribute("aria-expanded", "false"));
    if (opening) { menu.classList.remove("hidden"); kebab.setAttribute("aria-expanded", "true"); }
  });
  const runMenuItem = fn => event => { event.stopPropagation(); closeMenu(); fn(); };
  const menuToggle = row.querySelector(".menu-toggle");
  menuToggle.textContent = reminder.enabled ? "Kapat" : "Aç";
  menuToggle.addEventListener("click", runMenuItem(() => {
    writeReminders(reminders.map(item => item.id === reminder.id ? {...item, enabled: !item.enabled} : item));
    renderReminderList();
    syncNativeNotifications(true);
    checkReminders();
  }));
  row.querySelector(".menu-edit").addEventListener("click", runMenuItem(() => openReminderForm(reminder.id)));
  row.querySelector(".menu-delete").addEventListener("click", runMenuItem(() => {
    if (!window.confirm(reminderDisplayName(reminder) + " hatırlatıcısı silinsin mi?")) return;
    writeReminders(reminders.filter(item => item.id !== reminder.id));
    expandedReminderIds.delete(reminder.id);
    renderReminderList();
    syncNativeNotifications(true);
    renderReminderBanner();
    $("status").textContent = "Hatırlatıcı silindi.";
  }));
  return row;
}
function renderReminderList() {
  const root = $("reminderList");
  if (!root) return;
  bindMenuOutsideClose();
  root.innerHTML = "";
  // Tur 25: menü sayfasının başlığında kaç hatırlatıcı olduğu yazar.
  const count = $("reminderCount");
  if (count) count.textContent = reminders.length ? reminders.length + " hatırlatıcı" : "";
  if (!reminders.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Henüz hatırlatıcı yok. “Yeni hatırlatıcı” ile ilaç kullanımı veya randevu alarmı ekleyin.";
    root.append(empty);
    return;
  }
  const now = new Date();
  const sorted = [...reminders].sort((a, b) => Number(b.enabled) - Number(a.enabled) || String(a.time).localeCompare(String(b.time)));
  const buckets = {active: [], off: []};
  for (const reminder of sorted) buckets[reminderSectionOf(reminder, now)].push(reminder);
  for (const section of REMINDER_SECTIONS) {
    const items = buckets[section.id];
    if (!items.length) continue;
    const open = Boolean(reminderSectionOpen[section.id]);
    const box = document.createElement("section");
    box.className = "reminder-section";
    box.dataset.section = section.id;
    const head = document.createElement("button");
    head.type = "button";
    head.className = "reminder-section-head";
    head.setAttribute("aria-expanded", String(open));
    head.innerHTML = '<span class="reminder-section-name"></span><span class="reminder-section-count"></span><span class="reminder-chevron" aria-hidden="true">⌄</span>';
    head.querySelector(".reminder-section-name").textContent = section.label;
    head.querySelector(".reminder-section-count").textContent = String(items.length);
    const body = document.createElement("div");
    body.className = "reminder-section-body" + (open ? "" : " hidden");
    head.addEventListener("click", () => {
      reminderSectionOpen[section.id] = !reminderSectionOpen[section.id];
      head.setAttribute("aria-expanded", String(reminderSectionOpen[section.id]));
      body.classList.toggle("hidden", !reminderSectionOpen[section.id]);
    });
    for (const reminder of items) body.append(reminderRowNode(reminder));
    box.append(head, body);
    root.append(box);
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
  if (form.elements.dose) form.elements.dose.value = reminder.dose > 0 ? String(reminder.dose) : "";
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
  if ($("reminderDoseWrap")) $("reminderDoseWrap").classList.toggle("hidden", kind !== "medicine");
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
  const rawDose = form.elements.dose ? Number(String(form.elements.dose.value || "").replace(",", ".")) : 0;
  const doseLabel = kind === "medicine" && Number.isFinite(rawDose) && rawDose > 0
    ? (Number.isInteger(rawDose) ? String(rawDose) : String(rawDose).replace(".", ",")) + " " +
      (selected && DOSE_UNITS.includes(selected.doseUnit) ? selected.doseUnit : DEFAULT_DOSE_UNIT)
    : "";
  const target = kind === "appointment"
    ? (form.elements.title.value.trim() || "Başlık ekleyin")
    : (selected ? selected.name + (doseLabel ? " · " + doseLabel : "") : "İlaç seçilmedi");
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
    dose: kind === "medicine" && form.elements.dose ? form.elements.dose.value : 0,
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
  // Tur 34 (#69): kullanım miktarı ilaç kaydından gelir; kayıtta doz yoksa satır gizli kalır.
  const alarmDose = $("alarmDose");
  if (alarmDose) {
    const dose = reminderDoseText(reminder);
    alarmDose.textContent = dose ? "Günlük: " + dose : "";
    alarmDose.classList.toggle("hidden", !dose);
  }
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
    if (!reminderIsLive(reminder)) continue;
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
    if (!reminderIsLive(reminder)) continue;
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
  // Tur 42 (#88): sabit 48 sınırı kaldırıldı (rapor bulgusu 2.2). Alarmlar zamana göre
  // sıralıdır — en yakınlar öncelikli kurulur. Saatlik hatırlatıcı 7 günde 168 alarm
  // üretir; sınır aşılırsa en erken alarmlar korunur. Pencere her senkronda "şimdi"den
  // yeniden hesaplandığı için çalanlar tükendikçe kalan dönem otomatik devredilir.
  return out.sort((a, b) => a.at - b.at).slice(0, ALARM_SCHEDULE_LIMIT);
}
// AlarmManager pratik sınırı (~500) ve Doze kısıtları nedeniyle kontrollü üst sınır.
const ALARM_SCHEDULE_LIMIT = 200;
// Yerel bildirimler (tam ekran alarm eklentisi olmayan ortamlar için).
function reminderNotificationsForNative(from, to) {
  return reminderAlarmSchedule(from, to).map(item => ({
    id: notificationIdFor("reminder|" + item.reminder.id + "|" + occurrenceKey(item.occurrence)),
    title: reminderAlarmTitle(item.reminder),
    body: reminderAlarmBodyText(item.reminder, item.occurrence, true),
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
// Tur 44 (#92): tanılamanın kalan satırları — son senkronizasyon ve son senkron hatası
// (rapor bulgusu 9.2: "Son alarm senkronizasyonu · Son senkronizasyon hatası").
let lastAlarmSyncError = "";
function renderAlarmSyncInfo() {
  const node = $("alarmPermSync");
  if (!node) return;
  const parts = [];
  if (fullAlarmSyncAt) {
    const when = new Date(fullAlarmSyncAt);
    parts.push("Son alarm senkronizasyonu: " + fmt(when) + " " + timeLabel(when));
  } else {
    parts.push("Henüz alarm senkronizasyonu yapılmadı (uygulama açıldığında otomatik yapılır).");
  }
  if (lastAlarmSyncError) parts.push("Son senkron hatası: " + lastAlarmSyncError);
  node.textContent = parts.join(" · ");
  node.hidden = false;
}
// Tur 42 (#88): tanılama — izin kartında planlanan alarm sayısı ve sıradaki alarm görünür.
function renderAlarmScheduleInfo(count, nextAt) {
  const node = $("alarmPermSchedule");
  if (!node) return;
  if (!count) {
    node.textContent = settings.notificationsEnabled
      ? "Planlı tam ekran alarm yok: gelen 7 günlük pencerede çalacak hatırlatıcı bulunmuyor."
      : "Planlı tam ekran alarm yok: bildirimler ayarlardan kapalı.";
  } else {
    node.textContent = "Planlanan alarm: " + count + " (son 7 gün, en yakınlar öncelikli) · Sıradaki: "
      + fmt(new Date(nextAt)) + " " + timeLabel(new Date(nextAt));
  }
  node.hidden = false;
}
// Tur 31: son planlamanın tam zamanlı olup olmadığı (izin yoksa false).
let fullAlarmExact = null;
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
      body: reminderAlarmBodyText(item.reminder, item.occurrence, false),
      sound: settings.sound,
      vibrate: settings.vibrate,
      snooze: item.snooze,
      doneLabel: item.reminder.kind === "appointment" ? "Tamam" : "Kullandım"
    }));
    try { await plugin.cancelAll(); } catch (error) { console.warn("Eski tam ekran alarmlar temizlenemedi:", error); }
    if (!alarms.length) { fullAlarmSyncAt = Date.now(); lastAlarmSyncError = ""; renderAlarmScheduleInfo(0, 0); renderAlarmSyncInfo(); return 0; }
    const result = await plugin.schedule({alarms});
    fullAlarmSyncAt = Date.now();
    lastAlarmSyncError = "";
    // alarms[].at sayıdır (ms): getTime() yok — Tur 44'te yakalanan TypeError düzeltildi;
    // aksi halde her başarılı senkron catch'e düşüyor, fullAlarmExact güncellenmiyordu.
    renderAlarmScheduleInfo(alarms.length, alarms[0].at);
    renderAlarmSyncInfo();
    // exact=false: "Alarmlar ve hatırlatıcılar" izni yok — alarm yaklaşık kuruldu.
    if (result && typeof result.exact === "boolean") fullAlarmExact = result.exact;
    if (fullAlarmExact === false) renderAlarmPermCard();
    return result && Number.isFinite(Number(result.count)) ? Number(result.count) : alarms.length;
  } catch (error) {
    console.warn("Tam ekran alarmlar planlanamadı:", error);
    lastAlarmSyncError = String((error && error.message) || error || "bilinmeyen hata");
    renderAlarmSyncInfo();
    return 0;
  } finally {
    fullAlarmSyncRunning = false;
  }
}
/* ---- Tur 32: çalan alarm kartı ----------------------------------------- */
// Alarm penceresi açılamadığında ses duyuluyor ama ekranda hiçbir şey görünmüyordu.
// Çalan alarm bilgisi cihazda saklanır (AlarmRing); bu kart durumu gösterir, sesi
// buradan durdurur ve 5/10/15 dk ertelemeye izin verir. Ayrıca sıradaki alarm sayısı yazar.
let ringingInfo = null;
function renderRingingCard() {
  const card = $("ringingCard");
  if (!card) return;
  const ringing = Boolean(ringingInfo && ringingInfo.ringing);
  card.classList.toggle("hidden", !ringing);
  if (!ringing) return;
  const title = $("ringingTitle");
  if (title) title.textContent = ringingInfo.title || "Alarm çalıyor";
  const body = $("ringingBody");
  if (body) body.textContent = ringingInfo.body || "";
  const queue = $("ringingQueue");
  if (queue) {
    const count = Number(ringingInfo.queue) || 0;
    queue.textContent = count > 0 ? count + " alarm sırada" : "";
    queue.classList.toggle("hidden", count <= 0);
  }
}
async function refreshRinging() {
  const plugin = fullScreenAlarmPlugin();
  if (!plugin || typeof plugin.ringing !== "function") { ringingInfo = null; renderRingingCard(); return null; }
  try {
    const result = await plugin.ringing();
    ringingInfo = result && result.ringing ? {
      ringing: true,
      id: result.id || "",
      title: result.title || "Alarm çalıyor",
      body: result.body || "",
      queue: Number(result.queue) || 0
    } : { ringing: false };
  } catch (error) {
    console.warn("Çalan alarm durumu okunamadı:", error);
    ringingInfo = { ringing: false };
  }
  renderRingingCard();
  return ringingInfo;
}
// Karar (kullandım/kapat/ertele) cihaza iletilir; ardından kayıt ve plan yenilenir.
async function decideRinging(kind, minutes = 0) {
  const plugin = fullScreenAlarmPlugin();
  if (!plugin) return;
  try {
    if (kind === "snooze") {
      if (typeof plugin.snooze !== "function") return;
      await plugin.snooze({minutes});
      $("status").textContent = minutes + " dakika sonra yeniden çalacak.";
    } else {
      if (typeof plugin.stop !== "function") return;
      await plugin.stop({action: kind});
      $("status").textContent = kind === "taken" ? "Doz alındı olarak kaydedildi." : "Alarm kapatıldı.";
    }
  } catch (error) {
    $("status").textContent = "Alarm durdurulamadı: " + (error.message || error);
  }
  await refreshRinging();
  await consumeNativeAlarmActions();
  syncFullScreenAlarms(true);
  renderReminderList();
  renderReminderBanner();
}
// Alarm penceresinde verilen kararları (Kullandım / 5-10-15 dk ertele / Kapat) kayda işler.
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
      else if (action.action === "snoozed") {
        // Tur 32: erteleme 5/10/15 dk olabilir; cihaz kendi hesapladığı `nextAt` saatini de gönderir.
        const minutes = Number(action.minutes) > 0 ? Number(action.minutes) : SNOOZE_MINUTES;
        const nextAt = Number(action.nextAt) > 0 ? Number(action.nextAt) : Date.now() + minutes * 60000;
        log[key] = {state:"snoozed", snooze: Math.min(SNOOZE_LIMIT, snooze + 1), nextAt, minutes, ...base};
      }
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
/* ---- Tur 31: uygulama kapalıyken alarmın çalması ------------------------ */
// Android 12+ arka planda ön plan servisi başlatmayı, 13+ "tam zamanlı alarm"ı
// kısıtlar. İzin verilmezse alarm yaklaşık kurulur: uygulama kapalıyken gecikir
// veya hiç çalmaz. Bu bölüm durumu gösterir, izin ekranını açar ve 5 saniyelik
// deneme alarmı kurar (kullanıcı uygulamayı kapatıp test edebilsin).
let alarmPermStatus = null;
const ALARM_PERM_ROWS = [
  { id: "alarmPermExact", key: "exact", label: "Tam zamanlı alarm" },
  { id: "alarmPermFull", key: "fullScreen", label: "Kilit ekranında pencere" },
  { id: "alarmPermBattery", key: "battery", label: "Pil kısıtlaması yok" },
  { id: "alarmPermNotify", key: "notifications", label: "Bildirimler" }
];
function alarmPermMissing() {
  if (!alarmPermStatus) return null;
  return ALARM_PERM_ROWS.find(row => alarmPermStatus[row.key] === false) || null;
}
function renderAlarmPermCard() {
  const card = $("alarmPermCard");
  if (!card) return;
  const plugin = fullScreenAlarmPlugin();
  // Tarayıcıda tam ekran alarm yok: kart yalnız APK'da gösterilir.
  if (!plugin || !alarmPermStatus) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");
  let allOn = true;
  for (const row of ALARM_PERM_ROWS) {
    const item = $(row.id);
    if (!item) continue;
    const value = alarmPermStatus[row.key];
    const state = value === true ? "on" : value === false ? "off" : "unknown";
    if (!value) allOn = false;
    item.dataset.state = state;
    const badge = item.querySelector(".alarm-perm-badge");
    if (badge) badge.textContent = state === "on" ? "Açık" : state === "off" ? "Kapalı" : "Bilinmiyor";
  }
  const grant = $("alarmPermGrant");
  const missing = alarmPermMissing();
  if (grant) {
    grant.disabled = !missing;
    grant.textContent = missing ? missing.label + " iznini aç" : "İzinler tamam";
    grant.classList.toggle("alarm-perm-ok", !missing);
  }
  const hint = $("alarmPermHint");
  if (hint) {
    if (allOn) {
      hint.textContent = "İzinler tamam: alarm uygulama kapalıyken de çalar ve kilit ekranında pencere açılır. "
        + "Yine de emin olmak için sınamak ister misiniz?";
    } else if (missing && missing.key === "fullScreen") {
      // Tur 38: bu izin kapalıyken alarm yalnız ses + bildirim olarak gelir, kilit ekranında
      // pencere açılmaz — kullanıcının bildirdiği "ses var, pencere yok" durumu.
      hint.textContent = "“Kilit ekranında pencere” izni kapalı: alarm çalar ve ekran yanar ama "
        + "alarm penceresi görünmez. İzni vermek için soldaki düğmeye dokunun (Android 14+).";
    } else {
      hint.textContent = "Android, arka planda çalışan uygulamalara alarm kurmayı kısıtlar. "
        + "Kırmızı satırlar kapalıysa alarm gecikir veya hiç çalmaz.";
    }
  }
}
async function refreshAlarmPermStatus(options = {}) {
  const plugin = fullScreenAlarmPlugin();
  if (!plugin || typeof plugin.status !== "function") { renderAlarmPermCard(); return null; }
  try {
    const result = await plugin.status();
    alarmPermStatus = {
      exact: Boolean(result && result.exact),
      fullScreen: result && typeof result.fullScreen === "boolean" ? result.fullScreen : null,
      battery: result && typeof result.battery === "boolean" ? result.battery : null,
      notifications: result && typeof result.notifications === "boolean" ? result.notifications : null
    };
    // İzin yeni verildiyse alarmları hemen tam zamanlı kur.
    if (options.reschedule && alarmPermStatus.exact && fullAlarmExact === false) syncFullScreenAlarms(true);
    renderAlarmPermCard();
    return alarmPermStatus;
  } catch (error) {
    console.warn("Alarm izin durumu okunamadı:", error);
    renderAlarmPermCard();
    return null;
  }
}
// Sıradaki eksik izin ekranını açar (tam zamanlı alarm → tam ekran → pil → bildirim).
async function openAlarmPermission() {
  const plugin = fullScreenAlarmPlugin();
  if (!plugin) {
    $("status").textContent = "Tam ekran alarm yalnız APK'da çalışır; tarayıcıda bildirim kullanılır.";
    return;
  }
  const missing = alarmPermMissing();
  const method = !missing ? null
    : missing.key === "exact" ? "requestExact"
    : missing.key === "fullScreen" ? "requestFullScreen"
    : missing.key === "battery" ? "requestBattery" : "requestNotifications";
  if (!method || typeof plugin[method] !== "function") {
    $("status").textContent = "Açılacak izin ekranı kalmadı.";
    return;
  }
  try {
    await plugin[method]();
    $("status").textContent = missing.label + " izni için ayarlar açıldı. Açtıktan sonra geri dönün; durum kendiliğinden yenilenir.";
  } catch (error) {
    $("status").textContent = "İzin ekranı açılamadı: " + (error.message || error);
  }
}
// 5 saniye sonra çalan deneme alarmı: kullanıcı uygulamayı kapatıp bekler.
async function testFullScreenAlarm() {
  const plugin = fullScreenAlarmPlugin();
  if (!plugin || typeof plugin.test !== "function") {
    $("status").textContent = "Deneme alarmı yalnız APK'da çalışır.";
    return;
  }
  try {
    const result = await plugin.test();
    const exact = result && result.exact;
    $("status").textContent = "Deneme alarmı 5 saniye sonra çalacak. Uygulamayı kapatıp bekleyin."
      + (exact === false ? " Uyarı: tam zamanlı alarm izni kapalı, alarm gecikebilir." : "");
    if (exact === false) {
      $("status").textContent += " (Ayarlar → Alarmlar ve hatırlatıcılar)";
    }
  } catch (error) {
    $("status").textContent = "Deneme alarmı kurulamadı: " + (error.message || error);
  }
}
function openRemindersDialog() {
  hideAddMenu();
  renderReminderList();
  openPageDialog($("reminderDialog"));
  refreshAlarmPermStatus();
}
$("openReminders").addEventListener("click", openRemindersDialog);
$("addReminder").addEventListener("click", openRemindersDialog);
$("closeReminders").addEventListener("click", () => $("reminderDialog").close());
$("newReminder").addEventListener("click", () => openReminderForm());
$("alarmPermGrant").addEventListener("click", openAlarmPermission);
$("alarmPermTest").addEventListener("click", testFullScreenAlarm);
$("ringingDone").addEventListener("click", () => decideRinging("taken"));
$("ringingStop").addEventListener("click", () => decideRinging("skipped"));
$("ringingSnooze5").addEventListener("click", () => decideRinging("snooze", 5));
$("ringingSnooze10").addEventListener("click", () => decideRinging("snooze", 10));
$("ringingSnooze15").addEventListener("click", () => decideRinging("snooze", 15));
$("ringingShow").addEventListener("click", async () => {
  const plugin = fullScreenAlarmPlugin();
  if (!plugin || typeof plugin.show !== "function") return;
  try { await plugin.show(); } catch (error) { $("status").textContent = "Alarm penceresi açılamadı: " + (error.message || error); }
});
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

// "Şğüöçı" gibi harfleri arama karşılaştırması için sadeleştirir.
function foldText(value) {
  return String(value || "")
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g")
    .replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, " ").trim();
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
  // Tur 27: kalan gün belirteci "6 günlük kaldı" biçiminde okunur.
  const label = days < 0 ? "Süresi geçti" : days === 0 ? "Bugün bitiyor" : days + " günlük kaldı";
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
/* ---- Tur 34 (issue #68): ilaç detay sayfası ---------------------------- */
// Karta dokununca açılır: stok, doz miktarı (#69), hatırlatıcı saatleri ve son
// kullanım kayıtları tek yerde. İşlem düğmeleri karttaki tek sırayı bozmaz.
let detailMedicineId = null;
function medicineLogEntries(medicine) {
  const log = readReminderLog();
  const ids = new Set(reminders.filter(item => item.medicineId === medicine.id).map(item => item.id));
  const entries = [];
  for (const [key, entry] of Object.entries(log)) {
    if (!entry || typeof entry !== "object") continue;
    const reminderId = key.split("|")[0];
    if (!ids.has(reminderId)) continue;
    const occurrence = key.split("|")[1] || "";
    const at = entry.at ? new Date(Number(entry.at)) : parseOccurrenceKey(occurrence);
    if (!at) continue;
    entries.push({entry, at});
  }
  return entries.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 8);
}
function renderMedicineDetail(id) {
  const body = $("medicineDetailBody");
  const medicine = medicines.find(item => item.id === id);
  if (!body || !medicine) return;
  detailMedicineId = medicine.id;
  const title = $("medicineDetailTitle");
  if (title) title.textContent = medicine.name;
  const status = medicineStatus(medicine);
  const dailyUse = Number(medicine.dailyUse) || 0;
  const stockLeft = Number(medicine.stock) || 0;
  const days = dailyUse > 0 ? Math.floor(stockLeft / dailyUse) : null;
  const dose = doseText(medicine);
  const cells = [
    ["Mevcut miktar", esc(stockLeft)],
    ["Günlük kullanım", esc(dailyUse)],
    ["Kalan süre", days === null ? "—" : (days > 0 ? days + " gün" : "stok bitti")],
    ["Reçete tarihi", esc(medicine.prescriptionDate || "—")],
    ["Doz bitiş tarihi", esc(medicine.prescribedEndDate || "—")],
    ["Stok bitişi (tahmini)", fmt(actualEnd(medicine))]
  ];
  const linked = reminders
    .filter(item => item.medicineId === medicine.id)
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || String(a.time).localeCompare(String(b.time)));
  const reminderRows = linked.map(item => {
    const next = item.enabled ? nextOccurrence(item) : null;
    const info = reminderLabel(item);
    return '<li class="md-reminder' + (item.enabled ? "" : " off") + '">'
      + '<span class="md-reminder-clock">' + esc(info.clock) + '</span>'
      + '<span class="md-reminder-text">' + esc(info.repeat + " · " + info.when) + '</span>'
      + '<span class="md-reminder-next">' + (next ? esc(timeLabel(next)) : "kapalı") + '</span></li>';
  }).join("");
  const logRows = medicineLogEntries(medicine).map(item => '<li class="md-log">'
    + '<span class="md-log-when">' + esc(fmt(item.at) + " " + timeLabel(item.at)) + '</span>'
    + '<span class="md-log-state">' + esc(HISTORY_STATE_LABELS[item.entry.state] || item.entry.state || "") + '</span></li>').join("");
  body.innerHTML = '<div class="md-head">'
      + '<div class="md-head-main"><strong class="md-name">' + esc(medicine.name) + '</strong>'
      + '<span class="md-dose">' + (dose ? esc("Günlük " + dose) : "Günlük kullanım girilmedi") + '</span></div>'
      + (status ? '<span class="medicine-badge ' + status.tone + '">' + esc(status.label) + '</span>' : "")
      + '</div>'
    + '<div class="md-grid">' + cells.map(pair => '<div class="md-cell"><span class="md-label">'
      + esc(pair[0]) + '</span><b class="md-value">' + pair[1] + '</b></div>').join("") + '</div>'
    + '<div class="md-actions">'
      + '<button type="button" class="primary md-edit">Düzenle</button>'
      + '<button type="button" class="secondary md-stock">＋ Stok ekle</button>'
      + '<button type="button" class="secondary md-minus">−1 doz</button>'
    + '</div>'
    + '<h3 class="md-section">Hatırlatıcılar</h3>'
    + (linked.length ? '<ul class="md-list md-reminders">' + reminderRows + '</ul>'
        : '<p class="hint md-empty">Bu ilaca bağlı hatırlatıcı yok.</p>')
    + '<button type="button" class="secondary md-reminders-open">Hatırlatıcıları düzenle</button>'
    + '<h3 class="md-section">Son kullanımlar</h3>'
    + (logRows ? '<ul class="md-list md-logs">' + logRows + '</ul>'
        : '<p class="hint md-empty">Henüz kullanım kaydı yok. Doz aldığınızda burada görünür.</p>');
  body.querySelector(".md-edit").addEventListener("click", () => {
    $("medicineDetailDialog").close();
    openMedicine(medicine.id);
  });
  body.querySelector(".md-stock").addEventListener("click", () => {
    const suggested = dailyUse > 0 ? Math.round(dailyUse * 30) : 30;
    const input = typeof window.prompt === "function" ? window.prompt("Eklenecek miktar (doz/adet):", String(suggested)) : null;
    const amount = Number(String(input || "").replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return;
    const stock = adjustStock(medicine.id, amount);
    $("status").textContent = medicine.name + " stoğuna " + amount + " eklendi. Güncel: " + stock + ".";
    renderMedicineDetail(medicine.id);
  });
  body.querySelector(".md-minus").addEventListener("click", () => {
    const stock = adjustStock(medicine.id, -1);
    $("status").textContent = medicine.name + " stoğundan 1 doz düşüldü. Güncel: " + stock + ".";
    renderMedicineDetail(medicine.id);
  });
  body.querySelector(".md-reminders-open").addEventListener("click", () => {
    $("medicineDetailDialog").close();
    setMenuOpen(false);
    openRemindersDialog();
  });
}
function openMedicineDetail(id) {
  const dialog = $("medicineDetailDialog");
  if (!dialog) return;
  renderMedicineDetail(id);
  openPageDialog(dialog);
}
if ($("closeMedicineDetail")) $("closeMedicineDetail").addEventListener("click", () => $("medicineDetailDialog").close());
function render() {
  renderTodaySummary();
  renderMenuSummary();
  const root = $("medicineList"); root.innerHTML = "";
  const sortSelect = $("sortMedicines");
  if (sortSelect && sortSelect.value !== sortKey) sortSelect.value = sortKey;
  const inView = medicines.filter(m => Boolean(m.archived) === showingArchive);
  const visible = sortForDisplay(inView.filter(m => matchesSearch(m) && matchesFilter(m)));
  const filterSelect = $("filterMedicines");
  if (filterSelect && filterSelect.value !== filterKey) filterSelect.value = filterKey;
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, currentPage), pageCount);
  const pageItems = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  selectedIds = new Set([...selectedIds].filter(id => inView.some(m => m.id === id)));
  // Tur 23: toplu seçim çubuğu yalnızca seçim varken görünür; seçim yokken üst bölgede
  // başıboş bir kutu durmaz. Boş listede arama satırı da gizlenir.
  const sortBarEl = $("sortBar"), searchRowEl = $("searchRow");
  if (sortBarEl) sortBarEl.classList.toggle("hidden", selectedIds.size === 0);
  if (searchRowEl) searchRowEl.classList.toggle("hidden", medicines.length === 0);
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
    const narrowed = Boolean(searchQuery) || Boolean(filterKey);
    const message = searchQuery && filterKey
      ? "Bu filtre ve aramayla eşleşen ilaç yok."
      : searchQuery ? "“" + searchQuery + "” ile eşleşen ilaç yok."
      : filterKey ? "Bu filtreyle eşleşen ilaç yok."
      : showingArchive ? 'Arşivde ilaç bulunmuyor.' : 'Henüz ilaç kaydı yok.';
    // Arama yokken boş liste bir çağrıya dönüşür: tek dokunuşla ilk ilaç eklenir.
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
  bindMenuOutsideClose();
  pageItems.forEach(m => {
    const row = document.createElement("article"); row.className = "medicine-row"; row.dataset.medicineId = m.id;
    const actual = actualEnd(m);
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
    row.innerHTML = '<div class="row-head"><label class="medicine-select"><input type="checkbox" class="medicine-check" '+(selectedIds.has(m.id)?'checked':'')+' aria-label="'+esc(m.name)+' seç"></label><div style="min-width:0;flex:1"><div class="medicine-title-line"><button type="button" class="medicine-title" aria-label="'+esc(m.name)+' ayrıntıları">'+esc(m.name)+'</button>'+(medicineStatus(m)?'<span class="medicine-badge '+medicineStatus(m).tone+'">'+esc(medicineStatus(m).label)+'</span>':'')
      +(rowStatus?'<span class="days-ring" data-tone="'+rowStatus.tone+'" style="--pct:'+ringPct+'" aria-hidden="true"><span class="days-ring-inner"><b>'+(ringDays<0?'!':ringDays)+'</b><small>'+(ringDays<0?'geçti':'günlük')+'</small></span></span>':'')+'</div><div class="stock-meter" aria-hidden="true"><span style="width:'+meterWidth+'%"></span></div><div class="medicine-metas"><div class="medicine-meta"><span class="medicine-meta-label">Reçete Tarihi</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+esc(m.prescriptionDate||"—")+'</span></div><div class="medicine-meta end"><span class="medicine-meta-label">Doz Bitiş Tarihi</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+esc(m.prescribedEndDate||"—")+'</span></div><div class="medicine-meta actual"><span class="medicine-meta-label">Stok Bitişi (tahmini)</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+fmt(actual)+'</span></div><div class="medicine-meta stock-line"><span class="medicine-meta-label">Mevcut İlaç Miktarı</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+esc(m.stock??0)+'</span></div><div class="medicine-meta use-line"><span class="medicine-meta-label">Günlük Kullanım Miktarı</span><span class="meta-sep">　</span><span class="medicine-meta-value">'+esc(m.dailyUse??0)+'</span></div></div></div><button type="button" class="kebab" aria-haspopup="true" aria-expanded="false" aria-label="İlaç işlemleri">⋮</button></div>'
      +'<div class="medicine-menu hidden" role="menu" aria-label="İlaç işlemleri">'
      +'<button type="button" class="menu-item menu-detail">Ayrıntılar</button>'
      +'<button type="button" class="menu-item menu-edit">Düzenle</button>'
      +'<button type="button" class="menu-item menu-stock-add">＋ Stok ekle</button>'
      +'<button type="button" class="menu-item menu-stock-minus">−1 doz</button>'
      +(showingArchive?'<button type="button" class="menu-item menu-restore">Arşivden çıkar</button>':'<button type="button" class="menu-item danger menu-delete">Sil</button>')
      +'</div>';
    const menu = row.querySelector(".medicine-menu");
    const kebab = row.querySelector(".kebab");
    const closeMenu=()=>{menu.classList.add("hidden");kebab.setAttribute("aria-expanded","false");};
    const openMenu=()=>{
      document.querySelectorAll(".medicine-row .medicine-menu").forEach(el=>el.classList.add("hidden"));
      document.querySelectorAll(".medicine-row .kebab").forEach(el=>el.setAttribute("aria-expanded","false"));
      menu.classList.remove("hidden");kebab.setAttribute("aria-expanded","true");
    };
    const runMenuItem=fn=>event=>{event.stopPropagation();closeMenu();fn(event);};
    // Tur 39 (#82): ⌄ oku yerine ⋮ menüsü — tüm işlemler tek dokunuşla menüde.
    kebab.addEventListener("click",event=>{
      event.stopPropagation();
      if(menu.classList.contains("hidden")) openMenu(); else closeMenu();
    });
    // Kart gövdesine dokunmak detay sayfasını açar; ⋮ menü kartın içindedir.
    // Kaydırma ile silmede tıklama yok sayılır.
    row.querySelector(".row-head").addEventListener("click",event=>{
      if(event.target.closest(".medicine-select")) return;
      if(event.target.closest(".kebab,.medicine-menu")) return;
      if(swipeIgnoreClick()) return;
      openMedicineDetail(m.id);
    });
    row.querySelector(".medicine-check").addEventListener("change", event => {
      if (event.target.checked) selectedIds.add(m.id); else selectedIds.delete(m.id);
      render();
    });
    menu.querySelector(".menu-detail").addEventListener("click", runMenuItem(() => openMedicineDetail(m.id)));
    menu.querySelector(".menu-edit").addEventListener("click", runMenuItem(() => openMedicine(m.id)));
    menu.querySelector(".menu-stock-add").addEventListener("click", runMenuItem(() => {
      const daily = Number(m.dailyUse) || 0;
      const suggested = daily > 0 ? Math.round(daily * 30) : 30;
      const input = typeof window.prompt === "function" ? window.prompt("Eklenecek miktar (doz/adet):", String(suggested)) : null;
      const amount = Number(String(input || "").replace(",", "."));
      if (!Number.isFinite(amount) || amount <= 0) return;
      const stock = adjustStock(m.id, amount);
      $("status").textContent = m.name + " stoğuna " + amount + " eklendi. Güncel: " + stock + ".";
    }));
    menu.querySelector(".menu-stock-minus").addEventListener("click", runMenuItem(() => {
      const stock = adjustStock(m.id, -1);
      $("status").textContent = m.name + " stoğundan 1 doz düşüldü. Güncel: " + stock + ".";
    }));
    if (showingArchive) {
      menu.querySelector(".menu-restore").addEventListener("click", runMenuItem(() => {
        medicines = medicines.map(item => item.id === m.id ? {...item, archived:false} : item);
        selectedIds.delete(m.id); save();
      }));
    } else {
      menu.querySelector(".menu-delete").addEventListener("click", runMenuItem(() => {
        if (!window.confirm(m.name + " adlı ilacı kalıcı olarak silmek istediğinize emin misiniz?")) return;
        medicines = medicines.filter(item => item.id !== m.id);
        selectedIds.delete(m.id); save();
        $("status").textContent = m.name + " listeden silindi.";
      }));
    }
    root.append(row);
  });
}
// ---- Tur 20: tümünü seç kutusu gerçek bir aç/kapa düğmesi ---------------
// Karar, kutunun anlık checked değerine değil SEÇİMİN kendisine bakar: hepsi
// seçiliyse temizler, değilse tümünü seçer. Böylece etiket (label) üzerinden
// gelen dokunuş kutuyu ikinci kez çevirse bile davranış şaşmaz; aynı dokunuşta
// iki olay (click + change) gelirse 80 ms içinde ikincisi yok sayılır.
function toggleSelectAll() {
  const visible = medicines.filter(m => Boolean(m.archived) === showingArchive && matchesSearch(m) && matchesFilter(m));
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
  // Stoğu biten ilaç "mevcut doz bitişi" sıralamasında en üstte kalır (eskiden bugünün
  // tarihiyle ilk sıradaydı; actualEnd artık null döndüğü için sıra açıkça korunur — B4).
  const outOfStock = m => sortKey === "actualEnd" && Number(m.dailyUse) > 0 && Number(m.stock) <= 0;
  return [...list].sort((a, b) => {
    const oa = outOfStock(a), ob = outOfStock(b);
    if (oa !== ob) return oa ? -1 : 1;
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
// ---- Tur 19: ana ekran düğmesi -----------------------------------------
// Üst çubuğun solundaki ev simgesi: arama, sıralama ve arşiv görünümünü
// sıfırlar; seçimleri temizler, menüleri kapatır ve listeyi başa alır.
function goHomeScreen() {
  searchQuery = "";
  if ($("searchInput")) $("searchInput").value = "";
  sortKey = "actualEnd";
  writeStoredChoice(SORT_STORE, sortKey);
  if ($("sortMedicines")) $("sortMedicines").value = sortKey;
  showingArchive = false;
  selectedIds.clear();
  if ($("selectAll")) $("selectAll").checked = false;
  currentPage = 1;
  setMenuOpen(false);
  hideAddMenu();
  // Tur 28: açık bir menü sayfası varsa 🏠 onu kapatıp listeye döner.
  closeOpenPages();
  render();
  checkMedicineAlerts();
  try { window.scrollTo({top: 0, behavior: "smooth"}); } catch (error) { window.scrollTo(0, 0); }
  $("status").textContent = "Ana ekran: arama ve sıralama sıfırlandı.";
}
$("homeButton").addEventListener("click", goHomeScreen);
$("todaySummaryOpen").addEventListener("click", openHistory);
$("undoButton").addEventListener("click", () => {
  const action = undoAction;
  hideUndo();
  if (action) action();
});
bindSwipeToDelete();
$("filterMedicines").addEventListener("change", event => {
  // Tur 45 (#94): stok filtresi — tercih cihazda saklanır, sayfa 1'e döner.
  filterKey = FILTER_KEYS.includes(event.target.value) ? event.target.value : "";
  writeStoredChoice(FILTER_STORE, filterKey);
  currentPage = 1;
  render();
});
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
  refreshAfterMedicineVisibilityChange();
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
  // Tur 40 (#84): birim seçmeliği günlük kullanımın yanında; eski doseAmount alanı yok sayılır.
  if(form.elements.doseUnit)form.elements.doseUnit.value=DOSE_UNITS.includes(m.doseUnit)?m.doseUnit:DEFAULT_DOSE_UNIT;
  $("dialogTitle").textContent=id?"İlaç bilgilerini düzenle":"İlaç ekle";$("medicineDialog").showModal();
}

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
  // Tur 46 (#96): okuyucu durumu notu — düğmelerin üstünde, sağ kenarları hizalı.
  const note = menu.querySelector(".menu-note");
  if (note) {
    const noteWidth = note.offsetWidth || (String(note.textContent || "").trim().length * 7 + 24);
    note.style.setProperty("--dx", Math.round(-(rightOffset + pillWidth - noteWidth)) + "px");
    note.style.setProperty("--dy", Math.round(-(MENU_BASE_OFFSET + items.length * step)) + "px");
  }
}
// Açılır menü: sağ alttaki "+" düğmesi (yukarı açılır).
const TOOLBAR_MENUS = [
  {trigger: "addMedicine", menu: "addMenu", place: "arc"}
];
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
      if (item.menu === "addMenu") updateReaderStatus();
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
// Tur 46 (#96): PDF/Excel okuyucu "hazır" göstergesi (rapor Aşama 4) — kullanıcı dosya
// seçmeden önce "+" menüsünde okuyucuların yüklenip yüklenmediğini görür.
function readerStatusText() {
  const pdf = Boolean(window.pdfjsLib), excel = Boolean(window.XLSX);
  if (pdf && excel) return "PDF ve Excel okuyucu hazır";
  if (!pdf && !excel) return "PDF/Excel okuyucuları hazır değil — internetle bir kez açın; çevrimdışıysa elle ekleyin";
  if (pdf) return "Excel okuyucusu hazır değil — CSV veya elle ekleyin";
  return "PDF okuyucusu hazır değil — Excel/CSV veya elle ekleyin";
}
function updateReaderStatus() { const node = $("readerStatus"); if (node) node.textContent = readerStatusText(); }
updateReaderStatus();
window.addEventListener("load", updateReaderStatus);
// ---- İletişim -----------------------------------------------------------
// E-posta yerine GitHub sorun sayfası kullanılır: kayıt, sürüm ve cihaz bilgisi
// kullanıcı tarafından eklenir; uygulama hiçbir veri göndermez.
const CONTACT_ISSUES_URL = "https://github.com/ozzkkk/ilachatirlatici/issues/new";
if ($("contactIssues")) $("contactIssues").setAttribute("href", CONTACT_ISSUES_URL);
$("contactSupport").addEventListener("click", () => {
  hideAddMenu();
  setMenuOpen(false);
  applyVersionLabels();
  openPageDialog($("contactDialog"));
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
    stock:Number(form.elements.stock.value),dailyUse:Number(form.elements.dailyUse.value),
    doseUnit:form.elements.doseUnit?form.elements.doseUnit.value:DEFAULT_DOSE_UNIT
  };
  if(!data.name){form.elements.name.focus();return;}
  // Boş miktar alanı Number("")===0 olduğu için sessizce 0/0 kaydı oluşuyordu (denetim B6).
  for(const [label,element] of [["Mevcut miktar",form.elements.stock],["Günlük kullanım",form.elements.dailyUse]]) {
    if(!String(element.value??"").trim()){$("status").textContent=label+" boş bırakılamaz.";element.focus();return;}
  }
  for(const [label,value] of [["Reçete tarihi",data.prescriptionDate],["Doz bitiş tarihi",data.prescribedEndDate]]) {
    if(value&&!parseDateValue(value)){$("status").textContent=label+" geçerli değil. GG.AA.YYYY biçiminde girin.";return;}
  }
  // Hatırlatıcı formundaki kontrolün aynısı: doz bitişi reçete tarihinden önce olamaz (denetim B5).
  const prescriptionStart=parseDateValue(data.prescriptionDate), prescribedEnd=parseDateValue(data.prescribedEndDate);
  if(prescriptionStart&&prescribedEnd&&prescribedEnd<prescriptionStart){
    $("status").textContent="Doz bitiş tarihi reçete tarihinden önce olamaz.";form.elements.prescribedEndDate.focus();return;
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
    medicines=medicines.map(m=>m.id===editingId?{...m,...data,doseAmount:undefined,
      stockUpdatedAt:changed?stockBoundaryKey(m):(m.stockUpdatedAt||stockBoundaryKey(m)),
      stockZeroAt:data.stock>0?undefined:(m.stockZeroAt||todayKey())}:m);
  } else {
    medicines.push({id:uid(),...data,stockUpdatedAt:stockBoundaryKey(null),
      stockZeroAt:data.stock>0?undefined:todayKey(),archived:false});
    showingArchive=false;currentPage=Math.max(1,Math.ceil(medicines.filter(m=>!m.archived).length/PAGE_SIZE));
  }
  save();$("medicineDialog").close();form.reset();editingId=null;
});
function parseMedicineCrop(text) {
  const lines=String(text||"").split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  let name="",prescriptionDate="",prescribedEndDate="",expectName=false,expectPrescription=false,expectEnd=false;
  const datePattern=/\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/;
  for(const line of lines) {
    const normalized=normalizeImportText(line);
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
  $("review").classList.remove("hidden");$("importCount").textContent=pending.length+" kayıt";$("reviewRows").innerHTML="";
  // Tekrar tespiti render anında: listede zaten var olan adlar + dosya içindeki yinelenenler.
  const knownNames=new Set(medicines.map(item=>normalizeMedicineName(item.name)).filter(Boolean));
  const seenInFile=new Set();
  pending.forEach(record=>{
    const key=normalizeMedicineName(record.name);
    record.__duplicate=Boolean(key)&&(knownNames.has(key)||seenInFile.has(key));
    if(key)seenInFile.add(key);
  });
  pending.forEach((m,i)=>{
    const item=document.createElement("div");item.className="import-row";const missing=[];
    if(!m.name)missing.push("ilaç adı");if(!m.prescriptionDate)missing.push("reçete tarihi");if(!m.prescribedEndDate)missing.push("doz bitiş tarihi");
    if(m.prescriptionDate&&!parseDateValue(m.prescriptionDate))missing.push("reçete tarihi geçersiz");if(m.prescribedEndDate&&!parseDateValue(m.prescribedEndDate))missing.push("doz bitiş tarihi geçersiz");
    if(m.__duplicate)missing.push("tekrar: kaydedilmez");
    item.innerHTML='<label>İlaç adı<input data-i="'+i+'" data-k="name" value="'+esc(m.name)+'"></label><label>Reçete tarihi<input data-i="'+i+'" data-k="prescriptionDate" value="'+esc(m.prescriptionDate)+'" placeholder="GG.AA.YYYY"></label><label>Doz bitiş tarihi<input data-i="'+i+'" data-k="prescribedEndDate" value="'+esc(m.prescribedEndDate)+'" placeholder="GG.AA.YYYY"></label><label>Mevcut miktar<input type="number" min="0" step="0.5" data-i="'+i+'" data-k="stock" value="'+esc(m.stock??0)+'"></label><label>Günlük kullanım<input type="number" min="0" step="0.5" data-i="'+i+'" data-k="dailyUse" value="'+esc(m.dailyUse??0)+'"></label>'+(missing.length?'<p class="hint import-warning">Kontrol gerekli: '+esc(missing.join(", "))+' okunamadı. Bu satırı kaydetmeden önce doğrulayın.</p>':"");
    $("reviewRows").append(item);
  });
  renderImportSummary();
}
// Tur 45 (#94): kaydetmeden önce önizleme özeti (rapor bulgusu 9.5) — kaç kayıt okundu,
// kaçı kaydedilecek, kaç tekrar/eksik ad/geçersiz tarih var. Her düzenlemede tazelenir.
function importIssueFor(m) {
  const issues = [];
  if (!String(m.name || "").trim()) issues.push("ilaç adı eksik");
  if (m.prescriptionDate && !parseDateValue(m.prescriptionDate)) issues.push("reçete tarihi geçersiz");
  if (m.prescribedEndDate && !parseDateValue(m.prescribedEndDate)) issues.push("doz bitiş tarihi geçersiz");
  return issues;
}
function renderImportSummary() {
  const node = $("importSummary");
  if (!node) return;
  if (!pending.length) { node.textContent = ""; return; }
  const {unique, skipped} = filterNewMedicines(pending);
  const missingName = pending.filter(m => !String(m.name || "").trim()).length;
  const invalid = pending.filter(m => importIssueFor(m).some(text => text.includes("geçersiz"))).length;
  const parts = [pending.length + " kayıt okundu", unique.length + " tanesi yeni olarak kaydedilecek"];
  if (skipped) parts.push(skipped + " tekrar (kaydedilmez)");
  if (missingName) parts.push(missingName + " kayıtta ilaç adı eksik");
  if (invalid) parts.push(invalid + " geçersiz tarih");
  node.textContent = parts.join(" · ");
}
$("reviewRows").addEventListener("input",event=>{
  const el=event.target;if(el.dataset.i!==undefined){const i=Number(el.dataset.i),k=el.dataset.k;pending[i][k]=["stock","dailyUse"].includes(k)?Number(el.value):el.value;renderImportSummary();}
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
    for(const [label,value] of [["Reçete tarihi",m.prescriptionDate],["Doz bitiş tarihi",m.prescribedEndDate]])if(value&&!parseDateValue(value)){$("status").textContent=label+" geçerli değil. İçe aktarılan satırları kontrol edin.";return;}
    if(!Number.isFinite(Number(m.stock))||Number(m.stock)<0||!Number.isFinite(Number(m.dailyUse))||Number(m.dailyUse)<0){$("status").textContent="Miktar alanlarında geçersiz değer var.";return;}
  }
  valid.forEach(m=>medicines.push({id:uid(),name:String(m.name).trim(),prescriptionDate:String(m.prescriptionDate||"").trim(),prescribedEndDate:String(m.prescribedEndDate||"").trim(),stock:Number(m.stock)||0,dailyUse:Number(m.dailyUse)||0,stockUpdatedAt:stockBoundaryKey(null),archived:false}));
  showingArchive=false;currentPage=Math.max(1,Math.ceil(medicines.filter(m=>!m.archived).length/PAGE_SIZE));
  save();pending=[];$("review").classList.add("hidden");$("status").textContent=valid.length+" yeni ilaç kaydedildi."+(pendingSkippedDuplicates? " "+pendingSkippedDuplicates+" tekrar kayıt atlandı.":"");
});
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
  if(!found.length){
    $("review").classList.add("hidden");
    $("status").textContent=label+" içinde ilaç kayıtları bulunamadı. Tam ekran ve net görüntü veya başlık satırlı Excel dosyası deneyin.";
    return;
  }
  // Tur 45 (#94): önizlemede BÜTÜN satırlar görülür (rapor bulgusu 9.5). Tekrar ve
  // eksik satırlar işaretlenerek listelenir; kullanıcı adı düzeltirse kaydedilebilir
  // hâle gelir. Tekrarlar "Onayla ve kaydet" aşamasında yine atlanır.
  const filtered=filterNewMedicines(found);
  pendingSkippedDuplicates=filtered.skipped;
  pending=found;
  showReview();
  const incomplete=pending.filter(m=>!m.name||!m.prescriptionDate||!m.prescribedEndDate).length;
  $("status").textContent=filtered.unique.length+" yeni ilaç bulundu"+(filtered.skipped?"; "+filtered.skipped+" tekrar kayıt işaretlendi":"")+(incomplete?"; "+incomplete+" kayıtta eksik alan var, lütfen kontrol edin.":"; kaydetmeden önce bilgileri doğrulayın.");
}
/* ---- PDF'ten ilaç aktarma (metin katmanı) ----------------------------- */
// Tur 35: OCR tamamen kaldırıldı. PDF artık **metin katmanından** okunur
// (`page.getTextContent()`); e-Nabız/e-reçete çıktıları metin taşıdığı için bu yol
// hem daha hızlı hem çevrimdışı. Taranmış (görüntü) PDF'lerde metin yoktur: kullanıcı
// Excel/CSV ile devam eder. Görselden ilaç ekleme özelliği kaldırıldı.
// PDF metin parçalarını satırlara böler (y yukarı büyür → satırlar aşağı doğru sıralanır).
function pdfTextLines(items) {
  const parts = [];
  for (const item of items || []) {
    const text = String((item && item.str) || "").replace(/\s+/g, " ").trim();
    if (!text || !item.transform) continue;
    parts.push({text, x: Number(item.transform[4]) || 0, y: Number(item.transform[5]) || 0});
  }
  parts.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const part of parts) {
    const line = lines.find(row => Math.abs(row.y - part.y) <= 3);
    if (line) line.parts.push(part);
    else lines.push({y: part.y, parts: [part]});
  }
  return lines.map(line => {
    const sorted = [...line.parts].sort((a, b) => a.x - b.x);
    return {y: line.y, parts: sorted, text: sorted.map(part => part.text).join(" ")};
  });
}
// Tablo başlığından sütun konumları (x) çıkarılır: İlaç Adı · Reçete · Doz Bitiş · Miktar · Günlük.
const PDF_COLUMN_LABELS = [
  {key: "name", re: /ILAC\s*(ADI|ISMI)|^ILAC$/},
  {key: "prescriptionDate", re: /RECETE.*TARIHI/},
  {key: "prescribedEndDate", re: /DOZ.*BITIS/},
  {key: "stock", re: /MEVCUT.*MIKTAR|MIKTAR|STOK/},
  {key: "dailyUse", re: /GUNLUK.*(KULLANIM|DOZ)/}
];
function pdfColumnsFromHeader(line) {
  const columns = [];
  for (const part of (line && line.parts) || []) {
    const text = normalizeImportText(part.text);
    const match = PDF_COLUMN_LABELS.find(column => column.re.test(text) && !columns.some(item => item.key === column.key));
    if (match) columns.push({key: match.key, x: part.x});
  }
  return columns.sort((a, b) => a.x - b.x);
}
// Her parça en yakın sütuna yazılır (x uzaklığı); aynı sütundaki parçalar birleşir.
function pdfRowFromParts(parts, columns) {
  const row = {};
  for (const part of parts || []) {
    let best = null;
    for (const column of columns) {
      const distance = Math.abs(part.x - column.x);
      if (!best || distance < best.distance) best = {key: column.key, distance};
    }
    if (!best) continue;
    row[best.key] = row[best.key] ? row[best.key] + " " + part.text : part.text;
  }
  return row;
}
const pdfDateText = value => String(value || "").replace(/[/-]/g, ".").trim();
// Satırlardan ilaç kayıtları: önce tablo başlığı aranır, yoksa "İlaç Adı" blokları okunur.
function pdfLinesToMedicines(lines) {
  const found = [];
  const headerIndex = lines.findIndex(line => pdfColumnsFromHeader(line).length >= 2);
  if (headerIndex >= 0) {
    const columns = pdfColumnsFromHeader(lines[headerIndex]);
    if (columns.some(column => column.key === "name")) {
      for (const line of lines.slice(headerIndex + 1)) {
        const row = pdfRowFromParts(line.parts, columns);
        const name = String(row.name || "").trim();
        if (!name) continue;
        found.push({
          name,
          prescriptionDate: pdfDateText(row.prescriptionDate),
          prescribedEndDate: pdfDateText(row.prescribedEndDate),
          stock: Number(String(row.stock || "").replace(",", ".")) || 0,
          dailyUse: Number(String(row.dailyUse || "").replace(",", ".")) || 0
        });
      }
    }
  }
  if (found.length) return found;
  // Blok düzeni: her "İlaç Adı" satırı yeni bir kayıt başlatır.
  const blocks = [];
  for (const line of lines) {
    if (/\bILAC\s*(ADI|ISMI)\b/.test(normalizeImportText(line.text))) blocks.push([line.text]);
    else if (blocks.length) blocks[blocks.length - 1].push(line.text);
  }
  for (const block of blocks) {
    const parsed = parseMedicineCrop(block.join("\n"));
    if (parsed) found.push({...parsed, prescriptionDate: pdfDateText(parsed.prescriptionDate), prescribedEndDate: pdfDateText(parsed.prescribedEndDate), stock: 0, dailyUse: 0});
  }
  return found;
}
async function recognizePdf(file) {
  if (!window.pdfjsLib) { $("status").textContent = "PDF okuyucu yüklenemedi. İnternet bağlantısını kontrol edin; uygulamayı internetle bir kez açtığınızda kütüphane önbelleğe alınır ve çevrimdışı da çalışır."; return; }
  let pdf;
  pending = [];
  $("review").classList.add("hidden");
  $("status").textContent = "PDF açılıyor…";
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    pdf = await pdfjsLib.getDocument({data: await file.arrayBuffer()}).promise;
    if (pdf.numPages > 30) throw new Error("PDF en fazla 30 sayfa olabilir. İlaç listesinin bulunduğu sayfaları ayrı yükleyin.");
    const all = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      $("status").textContent = "PDF sayfası okunuyor: " + n + "/" + pdf.numPages;
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      all.push(...pdfLinesToMedicines(pdfTextLines(content && content.items)));
    }
    if (!all.length) {
      $("status").textContent = "Bu PDF'te okunabilir metin yok (taranmış görüntü olabilir). Excel/CSV dosyasıyla veya elle ekleyin.";
      return;
    }
    await finishImport(all, "PDF");
  } catch (error) {
    console.error("PDF import failed:", error);
    $("status").textContent = "PDF aktarma hatası: " + (error.message || error);
  } finally {
    if (pdf) try { await pdf.destroy(); } catch (error) { /* yok sayılır */ }
  }
}
function spreadsheetCellDate(value) {
  if(value instanceof Date)return fmt(value);
  if(typeof value==="number"&&window.XLSX){const d=XLSX.SSF.parse_date_code(value);if(d)return [String(d.d).padStart(2,"0"),String(d.m).padStart(2,"0"),d.y].join(".");}
  return String(value??"").trim();
}
async function importSpreadsheet(file) {
  if(!window.XLSX){$("status").textContent="Excel okuyucu yüklenemedi. İnternet bağlantısını kontrol edin; uygulamayı internetle bir kez açtığınızda kütüphane önbelleğe alınır. Alternatif: CSV dosyası.";return;}
  pending=[];$("review").classList.add("hidden");$("status").textContent="Excel tablosu okunuyor…";
  try{
    const workbook=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true}),sheet=workbook.Sheets[workbook.SheetNames[0]];
    if(!sheet)throw new Error("Dosyada çalışma sayfası bulunamadı.");
    const rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:"",raw:true});
    const headerIndex=rows.findIndex(row=>row.some(cell=>/ILAC\s*(ADI|ISMI)/.test(normalizeImportText(cell))));
    const headers=(rows[headerIndex>=0?headerIndex:0]||[]).map(normalizeImportText);
    const findHeader=re=>headers.findIndex(h=>re.test(h));
    let nameCol=findHeader(/ILAC\s*(ADI|ISMI)|^ILAC$/),prescriptionCol=findHeader(/RECETE.*TARIHI/),endCol=findHeader(/DOZ.*BITIS.*TARIHI|DOZ.*BITIS/),stockCol=findHeader(/MEVCUT.*MIKTAR|STOK/),dailyCol=findHeader(/GUNLUK.*KULLANIM|GUNLUK.*DOZ/);
    if(nameCol<0){if(headerIndex>=0)throw new Error("'İlaç Adı' sütunu bulunamadı.");nameCol=0;prescriptionCol=1;endCol=2;stockCol=3;dailyCol=4;}
    const first=headerIndex>=0?headerIndex+1:0,imported=[];
    for(const row of rows.slice(first)){
      const name=String(row[nameCol]??"").trim();
      // Tur 45 (#94): adı boş ama içeriği olan satırlar da önizlemeye girer — kullanıcı
      // adı kaydetmeden önce doldurabilir; tamamen boş satırlar atlanır.
      if(!name&&!row.some(cell=>String(cell??"").trim()))continue;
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
  else $("status").textContent="Desteklenen dosyalar: PDF, XLSX, XLS ve CSV.";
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
  return sortForDisplay(medicines.filter(m => Boolean(m.archived) === showingArchive && matchesSearch(m))).map(m => [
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
  // Tur 36: aynı ilaca bağlı birden çok hatırlatıcı tek satırda toplanır (ilaç bazında uyum).
  const byKey = new Map();
  for (const reminder of reminders) {
    if (reminder.kind !== "medicine") continue;
    const key = reminder.medicineId || reminderDisplayName(reminder);
    const row = byKey.get(key) || {id: key, name: reminderDisplayName(reminder), expected: 0, taken: 0, missed: 0};
    for (const at of occurrencesBetween(reminder, from, now)) {
      row.expected += 1;
      const entry = log[reminderLogKey(reminder.id, at)];
      if (!entry) continue;
      if (entry.state === "taken") row.taken += 1;
      else if (entry.state === "skipped" || entry.state === "missed" || entry.state === "snoozed") row.missed += 1;
    }
    if (row.expected) byKey.set(key, row);
  }
  const rows = [];
  for (const row of byKey.values()) {
    const total = row.taken + row.missed;
    rows.push({
      id: row.id,
      name: row.name,
      expected: row.expected, taken: row.taken, missed: row.missed, total,
      percent: total ? Math.round(row.taken * 100 / total) : null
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
    const fileName = (withReport ? "ilac-raporu-" : "ilac-listesi-") + todayKey() + ".pdf";
    const result = await deliverFile(blob, fileName);
    $("status").textContent = (rows.length ? rows.length + " ilaç" : "Uyum raporu")
      + (withReport && rows.length ? " ve uyum raporu" : "") + " PDF olarak dışa aktarıldı (metin tabanlı, "
      + Math.round(bytes.length / 1024) + " KB)" + fileResultNote(result) + ".";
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
async function downloadCsv(filename, rows) {
  try {
    const content = "\uFEFF" + rows.map(row => row.map(csvCell).join(";")).join("\r\n");
    const blob = new Blob([content], {type:"text/csv;charset=utf-8"});
    const result = await deliverFile(blob, filename);
    return result || true;
  } catch (error) {
    console.warn("CSV oluşturulamadı:", error);
    $("status").textContent = "CSV oluşturulamadı: " + (error.message || error);
    return false;
  }
}
const CSV_LIST_HEADER = ["İlaç Adı", "Reçete Tarihi", "Doz Bitiş Tarihi", "Stok Bitişi (tahmini)", "Miktar", "Günlük Kullanım"];
async function exportListCsv() {
  hideAddMenu();
  const rows = pdfListRows();
  if (!rows.length) {
    $("status").textContent = showingArchive ? "Arşivde CSV için ilaç yok." : "CSV oluşturmak için listede ilaç yok.";
    return;
  }
  const result = await downloadCsv("ilac-listesi-" + todayKey() + ".csv", [CSV_LIST_HEADER, ...rows]);
  if (result) {
    $("status").textContent = rows.length + " ilaç CSV olarak dışa aktarıldı" + fileResultNote(result) + ".";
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
// Hatırlatıcısı silinmiş doz kayıtları (yetim kayıtlar): geçmiş korunur ve uyum
// yüzdesine de sayılır. "Ertelendi" hariç, durum aynı kuralla değerlendirilir (denetim B1).
function orphanDoseEntries(from, to) {
  const log = readReminderLog();
  const known = new Set(reminders.map(item => item.id));
  const out = [];
  for (const [key, entry] of Object.entries(log)) {
    if (!entry || !entry.state || entry.state === "snoozed") continue;
    const parts = String(key).split("|");
    if (parts[0] === MANUAL_LOG_PREFIX || known.has(parts[0])) continue;
    const at = parseOccurrenceKey(parts[1] || "");
    if (!at) continue;
    if (at.getTime() < from.getTime() || at.getTime() > to.getTime()) continue;
    out.push({at, state: entry.state});
  }
  return out;
}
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
  for (const item of orphanDoseEntries(from, now)) {
    if (item.state === "taken") taken += 1;
    else missed += 1;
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
  for (const item of orphanDoseEntries(from, to)) {
    if (item.state === "taken") taken += 1;
    else missed += 1;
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
  for (const item of orphanDoseEntries(from, to)) {
    expected += 1;
    if (item.state === "taken") taken += 1;
    else missed += 1;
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
    const reminder = reminders.find(item => item.id === parts[0]) || null;
    const snapshotName = entry.name ? String(entry.name) : "";
    // Hatırlatıcı silinse de kayıt görünür kalır; ad kayda yazılan snapshot'tan gelir
    // (denetim B1). Snapshot'tan önceki kayıtlarda ad bilinmediği için etiket yazılır (B2).
    const stored = notes[key] || {};
    out.push({
      at, state: entry.state, reminder, manual: false, key,
      name: snapshotName || (reminder ? reminderDisplayName(reminder) : "Silinmiş hatırlatıcı"),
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
  // Geçmiş değişmezliği: dozun adı ve ilacı kayda yazılır. İlaç yeniden adlandırılsa
  // ya da hatırlatıcı silinse de geçmişteki ad korunur (denetim B1/B2).
  if (reminder.kind === "medicine" && reminder.medicineId) {
    log[key].name = reminderMedicineName(reminder);
    log[key].medicineId = reminder.medicineId;
  }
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
// Tur 41 (#86): takvimden seçilen gün — kayıtlar panelde listelenir.
let selectedHistoryDay = null;
// Seçilen günün satırları: planlı dozlar (kaydı olsun olmasın) + o güne düşen
// kayıt defteri girişleri (kapalı hatırlatıcılar, elle eklenen kayıtlar dahil).
function historyDayRecords(day) {
  const log = readReminderLog();
  const from = startOfDay(day), to = addDays(from, 1);
  const out = [];
  const covered = new Set();
  for (const reminder of reminders) {
    if (reminder.kind !== "medicine") continue;
    for (const at of occurrencesBetween(reminder, from, to)) {
      const key = reminderLogKey(reminder.id, at);
      covered.add(key);
      const stored = doseNoteFor(reminder.id, at);
      out.push({at, name: reminderDisplayName(reminder), entry: log[key] || null,
        note: stored.note || "", reason: stored.reason || ""});
    }
  }
  for (const [key, entry] of Object.entries(log)) {
    if (!entry || !entry.state || covered.has(key)) continue;
    const parts = String(key).split("|");
    const at = parseOccurrenceKey(parts[2] || parts[1] || "");
    if (!at || at.getTime() < from.getTime() || at.getTime() >= to.getTime()) continue;
    let name = "";
    if (parts[0] === MANUAL_LOG_PREFIX) {
      const medicine = medicines.find(item => item.id === parts[1]);
      if (!medicine) continue;
      name = medicine.name + " (elle eklendi)";
    } else {
      const reminder = reminders.find(item => item.id === parts[0]);
      name = (entry.name ? String(entry.name) : "") || (reminder ? reminderDisplayName(reminder) : "Silinmiş hatırlatıcı");
    }
    out.push({at, name, entry,
      note: entry.note ? String(entry.note) : "",
      reason: entry.reason && DOSE_REASON_LABELS[entry.reason] ? entry.reason : ""});
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}
function renderHistoryDayPanel() {
  const panel = $("historyDayPanel");
  if (!panel) return;
  if (!selectedHistoryDay) { panel.classList.add("hidden"); panel.innerHTML = ""; return; }
  const day = selectedHistoryDay;
  const stats = dayAdherence(day);
  panel.classList.remove("hidden");
  panel.innerHTML = '<div class="history-day-head"><h3 class="history-subtitle"></h3>'
    + '<button type="button" class="secondary history-day-close">Kapat</button></div>'
    + '<p class="hint history-day-count"></p>'
    + '<div class="history-day-rows"></div>';
  panel.querySelector("h3").textContent = fmt(day) + " kayıtları";
  panel.querySelector(".history-day-count").textContent = stats.expected
    ? stats.taken + "/" + stats.expected + " doz alındı" + (stats.missed ? " · " + stats.missed + " aksadı" : "")
    : "Bu günde planlı doz yok (yalnız elle eklenen kayıtlar).";
  const rows = panel.querySelector(".history-day-rows");
  const records = historyDayRecords(day);
  if (!records.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Bu günde kayıt bulunmuyor.";
    rows.append(empty);
  }
  for (const record of records) {
    const item = document.createElement("div");
    item.className = "history-day-row";
    item.dataset.state = record.entry ? record.entry.state : "none";
    item.innerHTML = '<span class="history-day-time"></span><span class="history-day-name"></span><span class="history-day-state"></span>'
      + (record.note || record.reason ? '<span class="history-log-note"></span>' : '');
    item.querySelector(".history-day-time").textContent = timeLabel(record.at);
    item.querySelector(".history-day-name").textContent = record.name;
    item.querySelector(".history-day-state").textContent = record.entry
      ? (HISTORY_STATE_LABELS[record.entry.state] || record.entry.state)
      : (record.at.getTime() <= Date.now() ? "Kayıt yok" : "Planlı");
    if (record.note || record.reason) {
      item.querySelector(".history-log-note").textContent = [record.reason ? DOSE_REASON_LABELS[record.reason] : "", record.note].filter(Boolean).join(" · ");
    }
    rows.append(item);
  }
  panel.querySelector(".history-day-close").addEventListener("click", () => {
    selectedHistoryDay = null;
    renderHistory();
  });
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
    const selected = Boolean(selectedHistoryDay) && selectedHistoryDay.getTime() === cell.day.getTime();
    const node = document.createElement("button");
    node.type = "button";
    node.className = "history-day " + historyCellTone(stats, cell.future) + (cell.today ? " today" : "") + (selected ? " selected" : "");
    node.textContent = String(cell.day.getDate());
    node.title = fmt(cell.day) + (cell.future ? " · henüz gelmedi"
      : stats.expected ? " · " + stats.taken + "/" + stats.expected + " doz alındı" : " · planlı doz yok");
    if (cell.today) node.setAttribute("aria-current", "date");
    if (cell.future) {
      node.disabled = true;
    } else {
      node.setAttribute("aria-pressed", String(selected));
      node.addEventListener("click", () => {
        selectedHistoryDay = selected ? null : cell.day;
        renderHistory();
      });
    }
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
  // Tur 36: bugünün dozları kart olarak çizilir; "Aldım" düğmesinin rengi durumu anlatır.
  const doseToneOf = dose => {
    const state = dose.entry && dose.entry.state;
    if (state === "taken") return "ok";                       // yeşil: alındı
    if (dose.at.getTime() > Date.now()) return "wait";        // beyaz: henüz vakti gelmedi
    return "miss";                                            // kırmızı: vakti geçti / alınmadı
  };
  for (const dose of doses) {
    const row = document.createElement("div");
    row.className = "history-dose-card" + (dose.entry && dose.entry.state === "taken" ? " taken" : "");
    row.dataset.tone = doseToneOf(dose);
    const inner = document.createElement("div");
    inner.className = "history-dose";
    row.append(inner);
    inner.innerHTML = '<span class="history-dose-time"></span><span class="history-dose-name"></span>'
      + '<span class="history-dose-state"></span><span class="history-dose-actions">'
      + '<button type="button" class="primary dose-taken"></button>'
      + '<button type="button" class="secondary dose-skipped">Atladım</button>'
      + '<button type="button" class="secondary dose-snoozed">Ertele</button>'
      + '<button type="button" class="secondary dose-note">Not</button></span>';
    const takenButton = inner.querySelector(".dose-taken");
    const taken = Boolean(dose.entry && dose.entry.state === "taken");
    // "Aldım": alındıysa yeşil ve "Alındı" yazar; vakti geçmişse kırmızı; vakti gelmemişse beyaz.
    // Renk kuralı: alındı → yeşil · vakti geçti/alınmadı → kırmızı · vakti gelmedi → beyaz.
    takenButton.className = "dose-taken";
    takenButton.dataset.tone = row.dataset.tone;
    takenButton.textContent = taken ? "Alındı" : "Aldım";
    takenButton.setAttribute("aria-pressed", String(taken));
    inner.querySelector(".history-dose-time").textContent = timeLabel(dose.at);
    inner.querySelector(".history-dose-name").textContent = reminderMedicineName(dose.reminder);
    const doseText = reminderDoseText(dose.reminder);
    if (doseText) {
      const badge = document.createElement("span");
      badge.className = "history-dose-dose";
      badge.textContent = doseText;
      inner.querySelector(".history-dose-name").append(badge);
    }
    const stateLabel = dose.entry ? (HISTORY_STATE_LABELS[dose.entry.state] || dose.entry.state) : "Bekliyor";
    inner.querySelector(".history-dose-state").textContent = stateLabel;
    takenButton.addEventListener("click", () => {
      markDose(dose.reminder, dose.at, "taken");
      // Kullanım geçmişinden işaretlemek de çalan alarmı kapatır.
      stopRingingAlarm(dose.reminder);
    });
    inner.querySelector(".dose-skipped").addEventListener("click", () => markDose(dose.reminder, dose.at, "skipped"));
    inner.querySelector(".dose-snoozed").addEventListener("click", () => snoozeDose(dose.reminder, dose.at));
    inner.querySelector(".dose-note").addEventListener("click", () => openNoteDialog(dose.reminder, dose.at));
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
  renderHistoryDayPanel();
}
// ---- Bugün özeti, geri al ve kaydırarak silme ---------------------------
// Tur 26: "Bugün" kartı. Üç sayaç (alındı · bekliyor · alınmadı) ve sıradaki
// dozun saati tek bakışta görünür. Bekleyen doz kalmadıysa büyük alan "Tamam"
// yazar; bugün hiç doz yoksa ya da arşiv görünümündeyse kart gizlenir.
/* ---- Tur 35: "Alındı · Bekliyor · Alınmadı" kartları dokunulabilir --------- */
// Şikâyet: kartlar yalnız sayı gösteriyordu; "hangi ilaçlar?" sorusunun cevabı yoktu.
// Artık her kart bir düğme: dokununca altında o grubun ilaç listesi açılır
// (saat · ilaç adı · doz), tekrar dokununca kapanır. Liste doz kayıtlarından üretilir.
const TODAY_STAT_LABELS = {taken: "Alınan ilaçlar", waiting: "Bekleyen ilaçlar", missed: "Alınmayan ilaçlar"};
let todayStatOpen = "";        // açık grup: "" · "taken" · "waiting" · "missed"
let todayDoseGroups = {taken: [], waiting: [], missed: []};
function todayDoseGroupOf(dose) {
  const state = dose.entry && dose.entry.state;
  if (state === "taken") return "taken";
  // Tur 36: ertelenen alarm "henüz alınmadı" sayılır → Alınmadı listesinde görünür.
  // (Saati gelmemiş dozlar bekleyen sayılır; saati geçip işaretlenmeyenler de bekler.)
  if (state === "snoozed") return "missed";
  if (state && TERMINAL_STATES.includes(state)) return "missed";
  return "waiting";
}
function renderTodayStatPanel() {
  const panel = $("todayStatPanel");
  if (!panel) return;
  const state = todayStatOpen;
  const doses = state ? todayDoseGroups[state] || [] : [];
  panel.classList.toggle("hidden", !state);
  panel.innerHTML = "";
  for (const button of document.querySelectorAll(".today-stat")) {
    button.setAttribute("aria-expanded", String(button.dataset.state === state));
    button.classList.toggle("active", button.dataset.state === state);
  }
  if (!state) return;
  const head = document.createElement("div");
  head.className = "today-stat-panel-head";
  head.innerHTML = '<span class="today-stat-panel-title"></span><button type="button" class="today-stat-panel-close secondary" aria-label="Listeyi kapat">Kapat</button>';
  head.querySelector(".today-stat-panel-title").textContent = TODAY_STAT_LABELS[state] + " · " + doses.length + " doz";
  head.querySelector(".today-stat-panel-close").addEventListener("click", () => toggleTodayStat(state));
  panel.append(head);
  if (!doses.length) {
    const empty = document.createElement("p");
    empty.className = "hint today-stat-empty";
    empty.textContent = state === "taken" ? "Bugün henüz “Aldım” olarak işaretlenen doz yok."
      : state === "waiting" ? "Bekleyen doz yok; bugünün tüm dozları işaretlendi."
      : "Bugün alınmayan doz yok.";
    panel.append(empty);
    return;
  }
  const list = document.createElement("ul");
  list.className = "today-stat-list";
  for (const dose of doses) {
    const item = document.createElement("li");
    item.className = "today-stat-row";
    const taken = Boolean(dose.entry && dose.entry.state === "taken");
    item.dataset.state = taken ? "taken" : state;
    item.innerHTML = '<span class="today-stat-row-time"></span><span class="today-stat-row-name"></span>'
      + '<span class="today-stat-row-dose"></span>'
      + '<span class="today-stat-row-act"></span>';
    item.querySelector(".today-stat-row-time").textContent = timeLabel(dose.at);
    item.querySelector(".today-stat-row-name").textContent = reminderMedicineName(dose.reminder);
    const doseLabel = reminderDoseText(dose.reminder);
    const doseNode = item.querySelector(".today-stat-row-dose");
    doseNode.textContent = doseLabel;
    doseNode.classList.toggle("hidden", !doseLabel);
    // Tur 36: listeden "Aldım" ile doz işaretlenir ve çalan alarm (varsa) kapanır.
    const act = item.querySelector(".today-stat-row-act");
    if (taken) {
      const done = document.createElement("span");
      done.className = "today-stat-row-done";
      done.textContent = "Alındı";
      act.append(done);
    } else {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "primary today-stat-row-take";
      button.textContent = "Aldım";
      button.setAttribute("aria-label", reminderMedicineName(dose.reminder) + " dozunu aldım olarak işaretle");
      button.addEventListener("click", () => markDoseFromList(dose.reminder, dose.at));
      act.append(button);
    }
    list.append(item);
  }
  panel.append(list);
}
// Tur 36: listeden "Aldım" — doz kaydedilir, o an çalan alarm (uygulama içi ya da
// APK'nın tam ekran alarmı) kapatılır. Böylece alarmı ayrıca durdurmak gerekmez.
async function markDoseFromList(reminder, at) {
  markDose(reminder, at, "taken");
  await stopRingingAlarm(reminder);
  $("status").textContent = reminderMedicineName(reminder) + " alındı olarak işaretlendi; alarm kapatıldı.";
  renderTodayStatPanel();
  renderReminderList();
}
async function stopRingingAlarm(reminder) {
  // 1) Uygulama içi alarm penceresi bu hatırlatıcı için açıksa "Kullandım" akışı çalışır.
  const dialog = $("alarmDialog");
  if (dialog && dialog.open && alarmCurrent && (!reminder || alarmCurrent.reminder.id === reminder.id)) {
    completeAlarm();
    return true;
  }
  // 2) APK'da çalan tam ekran alarm varsa durdurulur (sıradaki varsa o başlar).
  const plugin = fullScreenAlarmPlugin();
  if (!plugin || typeof plugin.stop !== "function") return false;
  try {
    const info = await refreshRinging();
    if (!info || !info.ringing) return false;
    await plugin.stop({action: "taken"});
    await refreshRinging();
    return true;
  } catch (error) {
    console.warn("Çalan alarm durdurulamadı:", error);
    return false;
  }
}
// Karta dokunma: aynı karta tekrar dokunmak listeyi kapatır.
function toggleTodayStat(state) {
  todayStatOpen = todayStatOpen === state ? "" : state;
  renderTodayStatPanel();
}
for (const button of document.querySelectorAll(".today-stat")) {
  button.addEventListener("click", () => toggleTodayStat(button.dataset.state));
}
function renderTodaySummary() {
  const box = $("todaySummary");
  if (!box) return;
  let doses = [];
  try { doses = todayDoses(); } catch (error) { doses = []; }
  if (!doses.length || showingArchive) {
    box.classList.add("hidden");
    todayStatOpen = "";
    renderTodayStatPanel();
    return;
  }
  const groups = {taken: [], waiting: [], missed: []};
  for (const dose of doses) groups[todayDoseGroupOf(dose)].push(dose);
  todayDoseGroups = groups;
  const next = groups.waiting[0] || null;
  const setText = (id, value) => { const node = $(id); if (node) node.textContent = value; };
  setText("todayNextLabel", next ? "Sıradaki ilaç" : "Bugünlük");
  setText("todayNextTime", next ? timeLabel(next.at) : "Tamam");
  setText("todayNextName", next ? reminderMedicineName(next.reminder) : "");
  setText("todayTaken", String(groups.taken.length));
  setText("todayWaiting", String(groups.waiting.length));
  setText("todayMissed", String(groups.missed.length));
  box.classList.remove("hidden");
  renderTodayStatPanel();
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
  refreshAfterMedicineVisibilityChange();
  $("status").textContent = (removed.name || "İlaç") + " silindi. Geri almak için “Geri al”a dokunun.";
  showUndo("“" + (removed.name || "İlaç") + "” silindi.", () => {
    medicines = [...medicines.slice(0, Math.min(index, medicines.length)), removed, ...medicines.slice(Math.min(index, medicines.length))];
    save();
    refreshAfterMedicineVisibilityChange();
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
    if (!row || event.target.closest("input,label,a,select,.expand,.medicine-actions")) return;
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
async function exportHistoryCsv() {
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
  const result = await downloadCsv("ilac-gecmisi-" + todayKey() + ".csv",
    [["Tarih", "Saat", "İlaç", "Durum", "Sebep", "Not"], ...rows]);
  if (result) {
    $("status").textContent = entries.length + " kayıt CSV olarak dışa aktarıldı" + fileResultNote(result) + ".";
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
  openPageDialog($("historyDialog"));
}
$("openHistory").addEventListener("click", openHistory);
$("closeHistory").addEventListener("click", () => $("historyDialog").close());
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
// ---- Tur 28: menüler tam sayfa açılır (arşiv görünümü gibi) --------------
// Ayarlar, Hatırlatıcılar, İletişim, Kullanım geçmişi ve Yedek geçmişi modal
// pencere değil; arşiv görünümüyle aynı mantıkta tam sayfa açılır. Üst çubuk
// (☰ · 🏠 · ad) görünür ve kullanılabilir kalır: bu yüzden native <dialog>
// modal olarak değil, show() ile (modal olmayan) açılır.
const PAGE_DIALOG_IDS = ["settingsDialog", "reminderDialog", "contactDialog", "historyDialog", "snapshotDialog", "medicineDetailDialog"];
function pageDialogs() {
  return PAGE_DIALOG_IDS.map(id => $(id)).filter(dialog => Boolean(dialog));
}
// Üst çubuk yüksekliği ölçülür; sayfalar bu şeridin altında başlar (CSS: --topbar-h).
function syncTopbarHeight() {
  const bar = document.querySelector(".topbar");
  const height = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
  document.documentElement.style.setProperty("--topbar-h", (height > 0 ? height : 64) + "px");
}
/* ---- Tur 29: üst çubuğun sağ ucunda saat ------------------------------- */
// Saat, adı ortalayan denge boşluğunun üstünde mutlak konumda durur (CSS:
// .topbar-clock), böylece uygulama adı tam ortada kalır. Saniye başına kontrol
// edilir ama metin yalnızca değiştiğinde yazılır — gereksiz yeniden düzen yok.
const TOPBAR_CLOCK_STEPS = { hour: "2-digit", minute: "2-digit", hour12: false };
function topbarClockText(date) {
  try {
    return date.toLocaleTimeString("tr-TR", TOPBAR_CLOCK_STEPS);
  } catch (error) {
    return String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0");
  }
}
function syncTopbarClock() {
  const clock = $("topbarClock");
  if (!clock) return;
  const now = new Date();
  const text = topbarClockText(now);
  if (clock.textContent !== text) clock.textContent = text;
  if (clock.getAttribute("aria-label") !== "Saat " + text) {
    clock.setAttribute("aria-label", "Saat " + text);
    clock.title = now.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
}
// Açık sayfa varsa arka plan kaymaz ve klavye odağı arka plana kaçmaz.
function syncPageState() {
  const open = pageDialogs().some(dialog => dialog.open);
  document.body.classList.toggle("page-open", open);
  // Sayfa açıkken sayfa arkası kaymasın (html kaydırıcısı kilitlenir).
  document.documentElement.style.overflow = open ? "hidden" : "";
  const main = document.querySelector("main");
  if (main && "inert" in main) main.inert = open;
}
// Aynı anda tek menü sayfası açık kalır: menüden menüye geçiş temiz olur.
function openPageDialog(dialog) {
  if (!dialog) return;
  for (const other of pageDialogs()) if (other !== dialog && other.open) other.close();
  syncTopbarHeight();
  if (typeof dialog.show === "function") dialog.show();
  else if (typeof dialog.showModal === "function") dialog.showModal();
  syncPageState();
}
function closeOpenPages() {
  for (const dialog of pageDialogs()) if (dialog.open) dialog.close();
  syncPageState();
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
      if (!modalStack.includes(this)) modalStack.push(this);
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
    dialog.addEventListener("close", () => {
      restoreOpener(dialog);
      syncPageState();
    });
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
syncTopbarHeight();
syncTopbarClock();
window.setInterval(syncTopbarClock, 1000);
window.addEventListener("resize", syncTopbarHeight);
for (const dialog of pageDialogs()) dialog.addEventListener("close", syncPageState);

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
// Tur 30: yedeği dosya olarak paylaş (APK'da paylaşım menüsü, tarayıcıda indirme).
$("shareBackup").addEventListener("click", () => { hideAddMenu(); downloadBackup({share: true}); });
$("importBackupButton").addEventListener("click", () => { hideAddMenu(); $("backupFileInput").click(); });
$("backupFileInput").addEventListener("change", event => restoreBackupFile(event.target.files?.[0]));
$("openSnapshots").addEventListener("click", () => {
  hideAddMenu();
  renderSnapshots();
  openPageDialog($("snapshotDialog"));
});
$("closeSnapshots").addEventListener("click", () => $("snapshotDialog").close());
$("clearSnapshots").addEventListener("click", () => {
  if (!window.confirm("Cihazdaki tüm otomatik yedekler silinsin mi?")) return;
  try { localStorage.removeItem(SNAPSHOT_STORE); } catch {}
  renderSnapshots();
  $("status").textContent = "Otomatik yedek geçmişi temizlendi.";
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
  enabled.checked=settings.notificationsEnabled;
  days.value=String(settings.daysBefore);
  source.value=settings.dateSource;
  sound.checked=settings.sound;
  vibrate.checked=settings.vibrate;
  if($("settingPrivacy")){$("settingPrivacy").checked=settings.notificationPrivacy;$("settingPrivacy").disabled=!settings.notificationsEnabled;}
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
  openPageDialog($("settingsDialog"));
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
  settings=normalizeSettings({
    notificationsEnabled:$("settingEnabled").checked,
    daysBefore:Number($("settingDays").value),
    dateSource:$("settingSource").value,
    sound:$("settingSound").checked,
    vibrate:$("settingVibrate").checked,
    notificationPrivacy:$("settingPrivacy") ? $("settingPrivacy").checked : settings.notificationPrivacy,
    textScale:Number($("settingTextScale").value),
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
  render();
  checkMedicineAlerts();
  syncNativeNotifications(true);
  $("status").textContent=settings.notificationsEnabled
    ? "Bildirim ayarları kaydedildi: "+dateSourceLabel(settings.dateSource)+", "+settings.daysBefore+" gün önce."
    : "Bildirim ayarları kaydedildi: bildirimler kapalı.";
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
refreshAlarmPermStatus();
refreshRinging();
// Çalan alarm penceresi açılamamış olabilir: kart 15 saniyede bir tazelenir.
window.setInterval(refreshRinging, 15000);
consumeNativeAlarmActions().then(() => syncFullScreenAlarms(true));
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
document.addEventListener("visibilitychange",()=>{if(!document.hidden){syncTopbarClock();refreshRinging();reconcileStock();detectTimeZoneChange();render();checkMedicineAlerts();syncNativeNotifications();refreshAlarmPermStatus({reschedule:true});consumeNativeAlarmActions().then(()=>{syncFullScreenAlarms(true);checkReminders();});}});
window.setInterval(checkMedicineAlerts,60000);
window.setInterval(()=>{consumeNativeAlarmActions().then(checkReminders);},REMINDER_CHECK_INTERVAL);
window.setTimeout(checkReminders,1500);
})();