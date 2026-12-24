(() => {
"use strict";
const $ = id => document.getElementById(id);

const STORE = "ilac-hatirlatici-v1";
const ALERT_STORE = "ilac-hatirlatici-alerts-v1";
const SETTINGS_STORE = "ilac-takip-settings-v1";
// Bildirim ayarları: menüdeki "Bildirim ayarları" ekranından düzenlenir.
const DEFAULT_SETTINGS = {notificationsEnabled:true, daysBefore:3, dateSource:"actual", sound:true, vibrate:true, textScale:1, webImages:true, webProspectus:true};
const TEXT_SCALE_OPTIONS = [0.9, 1, 1.15, 1.3];
function normalizeSettings(raw) {
  const value = raw && typeof raw === "object" ? raw : {};
  const dateSource = ["actual","prescribed","both"].includes(value.dateSource) ? value.dateSource : DEFAULT_SETTINGS.dateSource;
  const daysBefore = Number.isFinite(Number(value.daysBefore)) ? Math.min(30, Math.max(0, Math.round(Number(value.daysBefore)))) : DEFAULT_SETTINGS.daysBefore;
  const flag = (input, fallback) => input === undefined || input === null ? fallback : Boolean(input);
  const scale = Number(value.textScale);
  const textScale = TEXT_SCALE_OPTIONS.reduce((best, option) => Math.abs(option - (Number.isFinite(scale) ? scale : 1)) < Math.abs(best - (Number.isFinite(scale) ? scale : 1)) ? option : best, 1);
  return {
    notificationsEnabled: flag(value.notificationsEnabled, DEFAULT_SETTINGS.notificationsEnabled),
    daysBefore,
    dateSource,
    sound: flag(value.sound, DEFAULT_SETTINGS.sound),
    vibrate: flag(value.vibrate, DEFAULT_SETTINGS.vibrate),
    textScale,
    webImages: flag(value.webImages, DEFAULT_SETTINGS.webImages),
    webProspectus: flag(value.webProspectus, DEFAULT_SETTINGS.webProspectus)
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
function applyTextScale() {
  const scale = String(settings.textScale || 1);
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
const APP_BUILD = "2026.12.24.7";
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
let sortKey = "";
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
const BACKUP_VERSION = 1;
function downloadBackup() {
  try {
    const payload = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      app: "İlaç Takip",
      exportedAt: new Date().toISOString(),
      medicines: medicines.map(m => ({...m}))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type:"application/json;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "ilac-takip-yedek-" + todayKey() + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    $("status").textContent = medicines.length + " ilaç kaydı yedek dosyasına aktarıldı. Dosyanın indirildiğini kontrol edin.";
  } catch(error) {
    $("status").textContent = "Yedek oluşturulamadı: " + (error.message || error);
  }
}
function validateBackup(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Yedek dosyasının biçimi geçersiz.");
  if (data.format !== BACKUP_FORMAT || data.version !== BACKUP_VERSION) throw new Error("Bu dosya desteklenen İlaç Takip yedek biçiminde değil.");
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
async function restoreBackupFile(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    $("status").textContent = "Yedek dosyası 10 MB sınırını aşıyor.";
    return;
  }
  try {
    const data = JSON.parse(await file.text());
    const restored = validateBackup(data);
    const accepted = window.confirm(
      restored.length + " ilaç kaydı yedekten yüklenecek. Mevcut listedeki " +
      medicines.length + " kayıt bu yedekle değiştirilecek. Devam edilsin mi?"
    );
    if (!accepted) return;
    const serialized = JSON.stringify(restored);
    // Persist first; keep the in-memory list untouched if browser storage rejects the write.
    localStorage.setItem(STORE, serialized);
    medicines = restored;
    try { localStorage.removeItem(ALERT_STORE); } catch {}
    selectedIds.clear();
    currentPage = 1;
    showingArchive = false;
    render();
    checkMedicineAlerts();
    $("status").textContent = restored.length + " ilaç kaydı yedekten geri yüklendi.";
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
// Stok düşümü günde en fazla bir kez uygulanır.
// stockUpdatedAt "stok bakiyesinin hangi güne kadar sayıldığını" tutar; gün sonu (23:59 ve
// sonrası) o günün dozu da düşülüp işaret bir sonraki güne taşınır. Böylece aynı gün içinde
// tekrar tekrar tetiklenen kontrol (zamanlayıcı, focus, visibilitychange) stoğu ikinci kez
// azaltmaz; bu yüzden işaret geçmişte değil, sayılan günün ertesi olarak yazılır.
function reconcileStock() {
  const now=new Date(),today=todayKey(),endOfDay=now.getHours()*60+now.getMinutes()>=1439;
  let changed=false;
  medicines=medicines.map(m=>{
    const daily=Number(m.dailyUse)||0,stock=Number(m.stock)||0;
    if(daily<=0||stock<=0)return m;
    const lastKey=parseDateValue(m.stockUpdatedAt)?dateKeyFrom(parseDateValue(m.stockUpdatedAt)):today;
    let elapsed=dayDiff(lastKey,today);
    // Negatif fark: bu gün zaten sayılmış (işaret ileri taşınmış) — tekrar düşme.
    if(elapsed<0)return m;
    if(elapsed===0) {
      // Gün henüz bitmediyse bugünün dozu düşülmez; 23:59'dan sonra düşülür ve gün kapatılır.
      if(!endOfDay)return m;
      elapsed=1;
    }
    changed=true;
    return {...m,stock:Math.max(0,Number((stock-elapsed*daily).toFixed(4))),stockUpdatedAt:addDaysToKey(lastKey,elapsed)};
  });
  if(changed){try{localStorage.setItem(STORE,JSON.stringify(medicines));}catch(error){console.warn("Stok güncellenemedi:",error);}}
}
function scheduleStockDeduction() {
  const now=new Date(),next=new Date(now.getFullYear(),now.getMonth(),now.getDate(),23,59,0,0);
  if(now>=next)next.setDate(next.getDate()+1);
  window.setTimeout(()=>{reconcileStock();render();checkMedicineAlerts();scheduleStockDeduction();},Math.max(1000,next-now));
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
function activeMedicineAlerts() {
  return medicines.filter(m=>!m.archived)
    .flatMap(m=>notificationTargets(m).map(target=>{
      const days=daysUntil(target.date);
      return days<=settings.daysBefore?{medicine:m,end:target.date,days,kind:target.kind}:null;
    }).filter(Boolean))
    .sort((a,b)=>a.days-b.days);
}
// ---- İlaç görselleri (Wikipedia) ----------------------------------------
// İlaç adı Wikipedia'da aranır ve sayfa görseli ilaç adının sağında gösterilir.
// Sonuçlar localStorage'da önbelleklenir (görsel 30 gün, sonuçsuz arama 7 gün).
const IMAGE_CACHE_STORE = "ilac-takip-image-cache-v1";
const IMAGE_CACHE_LIMIT = 250;
const IMAGE_TTL = 30 * 86400000;
const IMAGE_MISS_TTL = 7 * 86400000;
// Türkçe marka adlarını etken maddeye çevirerek Wikipedia isabetini artırır.
const INGREDIENT_HINTS = {
  parol:"Parasetamol", minoset:"Parasetamol", vermidon:"Parasetamol", calpol:"Parasetamol",
  arveles:"Deksketoprofen", majezik:"Flurbiprofen", apranax:"Naproksen", nurofen:"İbuprofen",
  brufen:"İbuprofen", dolven:"İbuprofen", voltaren:"Diklofenak", "aspirin":"Asetilsalisilik asit",
  coraspin:"Asetilsalisilik asit", augmentin:"Amoksisilin", klavunat:"Amoksisilin",
  flagyl:"Metronidazol", nexium:"Esomeprazol", lansor:"Lansoprazol", panto:"Pantoprazol",
  pantpas:"Pantoprazol", beloc:"Metoprolol", concor:"Bisoprolol", norvasc:"Amlodipin",
  delix:"Ramipril", coversyl:"Perindopril", glifor:"Metformin", forxiga:"Dapagliflozin",
  eutirox:"Levotiroksin", levotiron:"Levotiroksin", progestan:"Progesteron",
  duphaston:"Didrogesteron", crestor:"Rosuvastatin", lipitor:"Atorvastatin", zestat:"Simvastatin",
  ventolin:"Salbutamol", seretide:"Salmeterol", symbicort:"Budesonid", singulair:"Montelukast"
};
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
// "Parol 500 mg Film Kaplı Tablet" → "Parasetamol"
function medicineSearchName(name) {
  const raw = String(name || "").trim();
  const tokens = normalizeMedicineName(raw).split(" ").filter(Boolean);
  if (tokens.length && INGREDIENT_HINTS[tokens[0]]) return INGREDIENT_HINTS[tokens[0]];
  const cleaned = raw
    .replace(/\b\d+([.,]\d+)?\s*(mg|mcg|g|ml|iu|%)\b/gi, " ")
    .replace(/\b\d+([.,]\d+)?\b/g, " ")
    .replace(/\b(film|kapl[ıi]|tablet(leri)?|tb|kaps[üu]l|ampul|flakon|[şs]urup|damla(s[ıi])?|krem|merhem|jel|sprey|toz|sa[şs]e|sol[üu]syon|g[öo]z|fort|sr|xr|mr|plus|mg|ml|iu)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || raw;
}
async function fetchWikipediaThumb(lang, term) {
  if (typeof fetch !== "function") return null;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = window.setTimeout(() => { if (controller) controller.abort(); }, 6000);
  try {
    const endpoint = "https://" + lang + ".wikipedia.org/w/api.php?action=query&format=json&origin=*"
      + "&generator=search&gsrsearch=" + encodeURIComponent(term) + "&gsrlimit=1"
      + "&prop=pageimages&piprop=thumbnail&pithumbsize=256";
    const response = await fetch(endpoint, {credentials:"omit", signal:controller ? controller.signal : undefined});
    if (!response || !response.ok) return null;
    const data = await response.json();
    const pages = data && data.query && data.query.pages;
    if (!pages) return null;
    for (const page of Object.values(pages)) {
      const source = page && page.thumbnail && page.thumbnail.source;
      if (typeof source === "string" && source) return source;
    }
    return null;
  } catch (error) {
    console.warn("İlaç görseli alınamadı:", error);
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
async function requestMedicineImage(name) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  const term = medicineSearchName(name);
  if (!term) return null;
  for (const lang of ["tr", "en"]) {
    const url = await fetchWikipediaThumb(lang, term);
    if (url) return url;
  }
  return null;
}
async function lookupMedicineImage(name) {
  if (!settings.webImages) return null;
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
// Görünür satırlar için görseli arka planda yükler; hata/eksik sonuçta yer tutucuyu kaldırır.
async function loadMedicineImages(entries) {
  if (!settings.webImages) return;
  await Promise.all(entries.map(async entry => {
    const holder = entry && entry.holder;
    if (!holder || !holder.isConnected) return;
    const url = await lookupMedicineImage(entry.name);
    if (!holder.isConnected) return;
    if (!url) { holder.remove(); return; }
    const image = document.createElement("img");
    image.className = "medicine-image";
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    image.src = url;
    image.addEventListener("error", () => { image.remove(); holder.remove(); });
    holder.append(image);
  }));
}
// ---- Prospektüs okuyucusu ------------------------------------------------
// İki kaynak: (1) cihaza eklenen resmî PDF (IndexedDB + PDF.js), (2) Wikipedia özeti.
// Özet bilgilendirme amaçlıdır; resmî kullanma talimatı yerine geçmez.
const PROSPEKTUS_CACHE_STORE = "ilac-takip-prospektus-cache-v1";
const PROSPEKTUS_TTL = 30 * 86400000;
const PROSPEKTUS_CACHE_LIMIT = 40;
const PROSPEKTUS_TEXT_LIMIT = 12000;
const FILE_DB = "ilac-takip-dosya-v1";
const FILE_STORE = "dosyalar";
let prospektusMedicine = null, prospektusPdf = null, prospektusPage = 1, prospektusPageCount = 0;

function readProspektusCache() {
  try {
    const value = JSON.parse(localStorage.getItem(PROSPEKTUS_CACHE_STORE) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
function writeProspektusCache(key, entry) {
  const cache = readProspektusCache();
  cache[key] = entry;
  const keys = Object.keys(cache);
  if (keys.length > PROSPEKTUS_CACHE_LIMIT) {
    keys.sort((a, b) => Number(cache[a].at || 0) - Number(cache[b].at || 0));
    for (const stale of keys.slice(0, keys.length - PROSPEKTUS_CACHE_LIMIT)) delete cache[stale];
  }
  try { localStorage.setItem(PROSPEKTUS_CACHE_STORE, JSON.stringify(cache)); }
  catch (error) { console.warn("Prospektüs önbelleği yazılamadı:", error); }
}
async function fetchProspektusSummary(name) {
  if (!settings.webProspectus || typeof fetch !== "function") return null;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  const key = normalizeMedicineName(name);
  if (!key) return null;
  const cache = readProspektusCache();
  const cached = cache[key];
  if (cached && Date.now() - Number(cached.at || 0) < PROSPEKTUS_TTL) return cached;
  const term = medicineSearchName(name);
  for (const lang of ["tr", "en"]) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = window.setTimeout(() => { if (controller) controller.abort(); }, 8000);
    try {
      const endpoint = "https://" + lang + ".wikipedia.org/w/api.php?action=query&format=json&origin=*"
        + "&generator=search&gsrsearch=" + encodeURIComponent(term) + "&gsrlimit=1"
        + "&prop=extracts&explaintext=1&exsectionformat=wiki&exlimit=1";
      const response = await fetch(endpoint, {credentials:"omit", signal:controller ? controller.signal : undefined});
      if (!response || !response.ok) continue;
      const data = await response.json();
      const pages = data && data.query && data.query.pages;
      if (!pages) continue;
      for (const page of Object.values(pages)) {
        const extract = page && typeof page.extract === "string" ? page.extract.trim() : "";
        if (!extract) continue;
        const entry = {
          title: String(page.title || term),
          lang,
          text: extract.slice(0, PROSPEKTUS_TEXT_LIMIT),
          truncated: extract.length > PROSPEKTUS_TEXT_LIMIT,
          at: Date.now()
        };
        writeProspektusCache(key, entry);
        return entry;
      }
    } catch (error) {
      console.warn("Prospektüs özeti alınamadı:", error);
    } finally {
      window.clearTimeout(timer);
    }
  }
  writeProspektusCache(key, {title:"", lang:"", text:"", at:Date.now()});
  return null;
}
function renderProspektusText(entry) {
  const container = $("prospektusText");
  container.innerHTML = "";
  if (!entry || !entry.text) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = settings.webProspectus
      ? "Bu ilaç için web özeti bulunamadı. Resmî kullanma talimatını aşağıdaki bağlantıdan açabilir veya PDF olarak cihaza ekleyebilirsiniz."
      : "Web özeti ayarlardan kapalı. Resmî kaynak bağlantısını kullanabilir veya PDF ekleyebilirsiniz.";
    container.append(empty);
    $("prospektusSource").textContent = "";
    return;
  }
  const lines = entry.text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const heading = line.match(/^=+\s*(.+?)\s*=+$/);
    if (heading) {
      const h = document.createElement("h3");
      h.textContent = heading[1];
      container.append(h);
    } else {
      const p = document.createElement("p");
      p.textContent = line;
      container.append(p);
    }
  }
  if (entry.truncated) {
    const note = document.createElement("p");
    note.className = "hint";
    note.textContent = "Özet kısaltıldı; tamamı için resmî kaynağı kullanın.";
    container.append(note);
  }
  $("prospektusSource").textContent = (entry.lang === "en" ? "İngilizce Wikipedia" : "Wikipedia")
    + " özeti — " + (entry.title || "") + ". Resmî kullanma talimatı değildir.";
}
function renderProspektusBody(entry) {
  $("prospektusLoading").classList.add("hidden");
  renderProspektusText(entry);
}
// --- Cihazdaki PDF (IndexedDB) ---
function openFileDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("Bu ortamda dosya deposu yok.")); return; }
    const request = window.indexedDB.open(FILE_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FILE_STORE)) db.createObjectStore(FILE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Dosya deposu açılamadı."));
  });
}
async function putProspektusFile(id, file) {
  const db = await openFileDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(FILE_STORE, "readwrite");
    tx.objectStore(FILE_STORE).put({name:file.name, type:file.type, size:file.size, at:Date.now(), blob:file}, "prospektus:" + id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("PDF kaydedilemedi."));
  });
  db.close();
}
async function getProspektusFile(id) {
  const db = await openFileDb();
  const value = await new Promise((resolve, reject) => {
    const tx = db.transaction(FILE_STORE, "readonly");
    const request = tx.objectStore(FILE_STORE).get("prospektus:" + id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("PDF okunamadı."));
  });
  db.close();
  return value;
}
async function deleteProspektusFile(id) {
  const db = await openFileDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(FILE_STORE, "readwrite");
    tx.objectStore(FILE_STORE).delete("prospektus:" + id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("PDF silinemedi."));
  });
  db.close();
}
async function drawProspektusPage() {
  const canvas = $("prospektusCanvas");
  if (!prospektusPdf || !canvas) return;
  const page = await prospektusPdf.getPage(prospektusPage);
  const base = page.getViewport({scale:1});
  const available = Math.max(260, canvas.parentElement.clientWidth || 320);
  const viewport = page.getViewport({scale: Math.min(2, available / base.width)});
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({canvasContext: canvas.getContext("2d"), viewport}).promise;
  $("prospektusPageInfo").textContent = prospektusPage + " / " + prospektusPageCount;
  $("pdfPrev").disabled = prospektusPage <= 1;
  $("pdfNext").disabled = prospektusPage >= prospektusPageCount;
}
async function showProspektusPdf(file) {
  if (!window.pdfjsLib) {
    $("status").textContent = "PDF okuyucu yüklenemedi; internet bağlantısını kontrol edin.";
    return false;
  }
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const data = file instanceof Blob ? await file.arrayBuffer() : file;
    prospektusPdf = await pdfjsLib.getDocument({data}).promise;
    prospektusPageCount = prospektusPdf.numPages;
    prospektusPage = 1;
    $("prospektusAttach").classList.remove("hidden");
    $("prospektusText").classList.add("hidden");
    await drawProspektusPage();
    return true;
  } catch (error) {
    console.warn("PDF gösterilemedi:", error);
    $("status").textContent = "PDF açılamadı: " + (error.message || error);
    return false;
  }
}
function resetProspektusPdf() {
  if (prospektusPdf) { try { prospektusPdf.destroy(); } catch {} }
  prospektusPdf = null; prospektusPage = 1; prospektusPageCount = 0;
  $("prospektusAttach").classList.add("hidden");
  $("prospektusText").classList.remove("hidden");
  const canvas = $("prospektusCanvas");
  if (canvas) { canvas.width = 0; canvas.height = 0; }
  $("prospektusPageInfo").textContent = "";
}
async function openProspektus(id) {
  const medicine = medicines.find(item => item.id === id);
  if (!medicine) return;
  prospektusMedicine = medicine;
  const dialog = $("prospektusDialog");
  resetProspektusPdf();
  $("prospektusTitle").textContent = "Prospektüs — " + medicine.name;
  $("prospektusMedicine").textContent = "Bu ekran bilgilendirme amaçlıdır; doz ve tedavi için hekiminize veya eczacınıza danışın.";
  $("prospektusText").innerHTML = "";
  $("prospektusLoading").classList.remove("hidden");
  $("prospektusRemove").classList.add("hidden");
  $("prospektusOfficial").dataset.query = medicine.name;
  if (typeof dialog.showModal === "function") dialog.showModal();
  try {
    const stored = await getProspektusFile(medicine.id);
    if (stored && stored.blob) {
      $("prospektusRemove").classList.remove("hidden");
      const shown = await showProspektusPdf(stored.blob);
      if (shown) { $("prospektusLoading").classList.add("hidden"); return; }
    }
  } catch (error) {
    console.warn("Kayıtlı prospektüs okunamadı:", error);
  }
  const entry = await fetchProspektusSummary(medicine.name);
  if (prospektusMedicine && prospektusMedicine.id === medicine.id) renderProspektusBody(entry);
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
function notificationIdFor(key) {
  let hash = 7;
  for (let index = 0; index < key.length; index++) hash = (hash * 31 + key.charCodeAt(index)) % 2147483647;
  return hash || 1;
}
async function syncNativeNotifications(force = false) {
  const plugin = nativeNotificationsPlugin();
  if (!plugin) return 0;
  if (!force && (nativeSyncRunning || Date.now() - nativeSyncAt < NATIVE_SYNC_INTERVAL)) return 0;
  nativeSyncRunning = true;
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
    const alerts=activeMedicineAlerts(),panel=$("medicineAlerts");
    if(panel) {
      panel.innerHTML="";panel.classList.toggle("hidden",alerts.length===0);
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
function render() {
  const root = $("medicineList"); root.innerHTML = "";
  const visible = medicines.filter(m => Boolean(m.archived) === showingArchive);
  if (sortKey) {
    const dateForSort = m => sortKey === "actualEnd" ? actualEnd(m) : parseDateValue(m[sortKey]);
    visible.sort((a,b) => {
      const da=dateForSort(a), db=dateForSort(b);
      if(!da&&!db)return 0;
      if(!da)return 1;
      if(!db)return -1;
      return da.getTime()-db.getTime();
    });
  }
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, currentPage), pageCount);
  const pageItems = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  selectedIds = new Set([...selectedIds].filter(id => visible.some(m => m.id === id)));
  $("archiveView").textContent = showingArchive ? "Aktif" : "Arşiv (" + medicines.filter(m => m.archived).length + ")";
  $("archiveView").title = showingArchive ? "Aktif ilaçlara dön" : "Arşivlenmiş ilaçları göster";
  $("archiveView").setAttribute("aria-label", showingArchive ? "Aktif ilaçlara dön" : "Arşivlenmiş ilaçları göster");
  $("bulkArchive").textContent = showingArchive ? "Geri al" : "Arşivle";
  $("bulkArchive").title = showingArchive ? "Seçili ilaçları arşivden çıkar" : "Seçili ilaçları arşive kaldır";
  $("bulkArchive").setAttribute("aria-label", showingArchive ? "Seçili ilaçları arşivden çıkar" : "Seçili ilaçları arşive kaldır");
  $("bulkDelete").disabled = selectedIds.size === 0;
  $("bulkArchive").disabled = selectedIds.size === 0;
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
    root.innerHTML = '<p class="status">'+(showingArchive?'Arşivde ilaç bulunmuyor.':'Henüz ilaç kaydı yok. “İlaç Ekle” menüsünü kullanın.')+'</p>';
    return;
  }
  const thumbs = [];
  pageItems.forEach(m => {
    const row = document.createElement("article"); row.className = "medicine-row";
    const actual = actualEnd(m),isExpanded=expandedMedicineId===m.id;
    row.innerHTML = '<div class="row-head"><label class="medicine-select"><input type="checkbox" class="medicine-check" '+(selectedIds.has(m.id)?'checked':'')+' aria-label="'+esc(m.name)+' seç"></label><div style="min-width:0;flex:1"><div class="medicine-title-line"><button type="button" class="medicine-title medicine-title-toggle" aria-expanded="'+isExpanded+'">İlaç Adı　'+esc(m.name)+'</button>'+(settings.webImages?'<span class="medicine-thumb" aria-hidden="true"></span>':'')+'</div><div class="medicine-meta">Reçete Tarihi　'+esc(m.prescriptionDate||"—")+'</div><div class="medicine-meta end">Doz Bitiş Tarihi　'+esc(m.prescribedEndDate||"—")+'</div><div class="medicine-meta actual">Mevcut Doz Bitiş Tarihi　'+fmt(actual)+'</div><div class="medicine-meta stock-line">Mevcut İlaç Miktarı　'+esc(m.stock??0)+'</div></div><button type="button" class="expand" aria-label="İlaç ayrıntıları" aria-expanded="'+isExpanded+'">⌄</button></div><div class="details '+(isExpanded?'':'hidden')+'"><div><span>Mevcut ilaç miktarı</span><strong>'+esc(m.stock??0)+'</strong></div><div><span>Günlük kullanım miktarı</span><strong>'+esc(m.dailyUse??0)+'</strong></div><div><span>Stok tahmini</span><strong>'+(actual?fmt(actual):"Hesaplanamadı")+'</strong></div><div class="medicine-full-name"><span>İlaç adı (tam)</span><strong>'+esc(m.name)+'</strong></div><div class="medicine-actions"><button type="button" class="prospektus secondary">Prospektüs</button><button type="button" class="edit secondary">Düzenle</button>'+(showingArchive?'<button type="button" class="restore secondary">Arşivden çıkar</button>':'<button type="button" class="delete danger">Sil</button>')+'</div></div>';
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
      toggleDetails();
    });
    row.querySelector(".medicine-check").addEventListener("change", event => {
      if (event.target.checked) selectedIds.add(m.id); else selectedIds.delete(m.id);
      render();
    });
    row.querySelector(".prospektus").addEventListener("click", () => openProspektus(m.id));
    row.querySelector(".edit").addEventListener("click", () => openMedicine(m.id));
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
    if (holder) thumbs.push({name:m.name, holder});
  });
  if (thumbs.length) loadMedicineImages(thumbs);
}
$("selectAll").addEventListener("change", event => {
  const visible = medicines.filter(m => Boolean(m.archived) === showingArchive);
  const pageItems=visible.slice((currentPage-1)*PAGE_SIZE,currentPage*PAGE_SIZE);
  if(event.target.checked) pageItems.forEach(m => selectedIds.add(m.id));
  else pageItems.forEach(m => selectedIds.delete(m.id));
  render();
});
$("sortMedicines").addEventListener("change", event => {
  sortKey = event.target.value;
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
  medicines = medicines.filter(m => !selectedIds.has(m.id));
  currentPage = Math.min(currentPage, Math.max(1, Math.ceil(medicines.filter(m => Boolean(m.archived) === showingArchive).length / PAGE_SIZE)));
  selectedIds.clear(); save();
  $("status").textContent = chosen.length+" ilaç silindi.";
});
$("bulkArchive").addEventListener("click", () => {
  const chosen = medicines.filter(m => selectedIds.has(m.id));
  if(!chosen.length) return;
  const nextArchived = !showingArchive;
  currentPage = 1;
  medicines = medicines.map(m => selectedIds.has(m.id) ? {...m,archived:nextArchived} : m);
  selectedIds.clear(); save();
  $("status").textContent = chosen.length+(nextArchived?" ilaç arşive kaldırıldı.":" ilaç arşivden çıkarıldı.");
});
function openMedicine(id = null) {
  editingId=id;
  const m=medicines.find(x=>x.id===id)||{name:"",prescriptionDate:"",prescribedEndDate:"",stock:0,dailyUse:0};
  const form=$("medicineForm");
  form.elements.name.value=m.name;form.elements.prescriptionDate.value=m.prescriptionDate;
  form.elements.prescribedEndDate.value=m.prescribedEndDate;form.elements.stock.value=m.stock;form.elements.dailyUse.value=m.dailyUse;
  $("dialogTitle").textContent=id?"İlaç bilgilerini düzenle":"İlaç ekle";$("medicineDialog").showModal();
}
function positionAddMenu() {
  const menu = $("addMenu"), trigger = $("addMedicine");
  if (!menu || !trigger || menu.classList.contains("hidden")) return;
  const rect = trigger.getBoundingClientRect();
  const margin = 12;
  const width = Math.min(270, Math.max(180, window.innerWidth - margin * 2));
  menu.style.width = width + "px";
  menu.style.maxHeight = Math.max(140, Math.min(window.innerHeight * 0.7, 480)) + "px";
  const menuHeight = menu.offsetHeight;
  const left = Math.max(margin, Math.min(rect.right - width, window.innerWidth - width - margin));
  let top = rect.bottom + 8;
  if (top + menuHeight > window.innerHeight - margin) {
    top = Math.max(margin, rect.top - menuHeight - 8);
  }
  menu.style.left = left + "px";
  menu.style.top = top + "px";
}
function hideAddMenu() {
  $("addMenu").classList.add("hidden");
  $("addMedicine").setAttribute("aria-expanded","false");
}
$("addMedicine").addEventListener("click", event => {
  event.preventDefault();
  event.stopPropagation();
  const menu = $("addMenu");
  const willOpen = menu.classList.contains("hidden");
  if (willOpen) {
    menu.classList.remove("hidden");
    $("addMedicine").setAttribute("aria-expanded","true");
    positionAddMenu();
  } else hideAddMenu();
});
window.addEventListener("resize", positionAddMenu);
window.addEventListener("scroll", positionAddMenu, true);
document.addEventListener("keydown", event => { if (event.key === "Escape") hideAddMenu(); });
$("addMenu").addEventListener("click", event => event.stopPropagation());
document.addEventListener("click", event => {
  if (!event.target.closest(".add-menu-wrap")) hideAddMenu();
});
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
    medicines=medicines.map(m=>m.id===editingId?{...m,...data,stockUpdatedAt:changed?todayKey():(m.stockUpdatedAt||todayKey())}:m);
  } else {
    medicines.push({id:uid(),...data,stockUpdatedAt:todayKey(),archived:false});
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
  valid.forEach(m=>medicines.push({id:uid(),name:String(m.name).trim(),prescriptionDate:String(m.prescriptionDate||"").trim(),prescribedEndDate:String(m.prescribedEndDate||"").trim(),stock:Number(m.stock)||0,dailyUse:Number(m.dailyUse)||0,stockUpdatedAt:todayKey(),archived:false}));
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
  $("settingImages").checked=settings.webImages;
  $("settingProspectus").checked=settings.webProspectus;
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
    webProspectus:$("settingProspectus").checked
  });
  persistSettings();
  applyTextScale();
  renderSettingsDialog();
  $("settingsDialog").close();
  // Görsel ayarı değiştiyse yer tutucuları temizle; açıldıysa yeniden yüklenir.
  if(previousImages!==settings.webImages) document.querySelectorAll(".medicine-thumb").forEach(el=>el.remove());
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

// ---- Prospektüs okuyucusu ekranı ----------------------------------------
$("prospektusDialog").addEventListener("click", event => {
  if (event.target === $("prospektusDialog")) $("prospektusDialog").close();
});
$("closeProspektus").addEventListener("click", () => $("prospektusDialog").close());
$("prospektusOfficial").addEventListener("click", event => {
  const query = (event.currentTarget.dataset.query || "").trim();
  if (!query) return;
  const url = "https://www.google.com/search?q=" + encodeURIComponent(query + " kullanma talimatı pdf titck");
  window.open(url, "_blank", "noopener");
});
$("pdfPrev").addEventListener("click", async () => {
  if (!prospektusPdf || prospektusPage <= 1) return;
  prospektusPage -= 1; await drawProspektusPage();
});
$("pdfNext").addEventListener("click", async () => {
  if (!prospektusPdf || prospektusPage >= prospektusPageCount) return;
  prospektusPage += 1; await drawProspektusPage();
});
$("prospektusFile").addEventListener("change", async event => {
  const file = event.target.files && event.target.files[0];
  event.target.value = "";
  if (!file || !prospektusMedicine) return;
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
    $("status").textContent = "Yalnızca PDF ekleyebilirsiniz.";
    return;
  }
  if (file.size > 25 * 1024 * 1024) {
    $("status").textContent = "PDF 25 MB sınırını aşıyor.";
    return;
  }
  try {
    await putProspektusFile(prospektusMedicine.id, file);
    $("prospektusRemove").classList.remove("hidden");
    $("prospektusLoading").classList.add("hidden");
    await showProspektusPdf(file);
    $("status").textContent = "Prospektüs PDF'i bu cihaza kaydedildi.";
  } catch (error) {
    console.warn("PDF kaydedilemedi:", error);
    $("status").textContent = "PDF kaydedilemedi: " + (error.message || error);
  }
});
$("prospektusRemove").addEventListener("click", async () => {
  if (!prospektusMedicine) return;
  if (!window.confirm("Bu ilacın kayıtlı PDF prospektüsü silinsin mi?")) return;
  try {
    await deleteProspektusFile(prospektusMedicine.id);
    resetProspektusPdf();
    $("prospektusRemove").classList.add("hidden");
    $("status").textContent = "Kayıtlı prospektüs silindi.";
    const entry = await fetchProspektusSummary(prospektusMedicine.name);
    renderProspektusBody(entry);
  } catch (error) {
    $("status").textContent = "PDF silinemedi: " + (error.message || error);
  }
});
$("pasteImage").addEventListener("click",async()=>{
  hideAddMenu();
  try{
    if(!navigator.clipboard?.read)throw new Error("Bu tarayıcı panodan görsel okumayı desteklemiyor.");
    const items=await navigator.clipboard.read();
    for(const item of items){const type=item.types.find(t=>t.startsWith("image/"));if(type){await recognizeImage(await item.getType(type));return;}}
    $("status").textContent="Panoda görsel bulunamadı.";
  }catch(error){$("status").textContent="Pano erişimi sağlanamadı: "+(error.message||error);}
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
// Dosya deposu (IndexedDB) yoksa PDF ekleme seçeneği gösterilmez.
if (!("indexedDB" in window)) {
  const fileLabel = $("prospektusFile") && $("prospektusFile").closest("label");
  if (fileLabel) fileLabel.classList.add("hidden");
}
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
document.addEventListener("visibilitychange",()=>{if(!document.hidden){reconcileStock();render();checkMedicineAlerts();syncNativeNotifications();}});
window.setInterval(checkMedicineAlerts,60000);
})();