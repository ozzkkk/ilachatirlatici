// Hatırlatıcı ve alarm şeması modülü — Tur 50, inceleme raporu Aşama 5 / 7.1 beşinci dilim.
// Hatırlatıcı/alarm sabitleri, bildirim eylem kaydı, normalizeReminder ve readReminders.
// DOM ($) gerektiren writeReminders, çizim ve ses/alarm akışı app.js içinde kalır.
//
// Yükleme sırası: common.js → settings.js → theme.js → lock.js → reminders.js → app.js.

const REMINDER_STORE = "ilac-takip-reminders-v1";
const REMINDER_LOG_STORE = "ilac-takip-reminder-log-v1";
// Doz geçmişinin teknik üst sınırı (Faz 4 / #129 S2). Yedek doğrulamasındaki logKeys
// sınırı bu sabitten türetilir ve geri yükleme artık kırpma yapmaz; iki taraf aynı
// olmak zorunda, aksi hâlde yedekten gelen kayıtlar sessizce düşer.
const REMINDER_LOG_LIMIT = 20000;
const ALARM_TECH_LOG_STORE = "ilac-takip-alarm-tech-log-v1";
const ALARM_TECH_LOG_LIMIT = 100;
function readAlarmTechLog() {
  try {
    const raw = JSON.parse(localStorage.getItem(ALARM_TECH_LOG_STORE) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}
function logAlarmEvent(type, detail = "") {
  try {
    const entries = readAlarmTechLog();
    entries.push({at: Date.now(), type: String(type || "event"), detail: String(detail || "").slice(0, 200)});
    const trimmed = entries.length > ALARM_TECH_LOG_LIMIT ? entries.slice(-ALARM_TECH_LOG_LIMIT) : entries;
    localStorage.setItem(ALARM_TECH_LOG_STORE, JSON.stringify(trimmed));
  } catch { /* depo doluysa sessiz geç */ }
}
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

const WEEKDAY_LABELS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const REPEAT_LABELS = {hourly:"Saatlik", daily:"Günlük", weekly:"Haftalık", monthly:"Aylık"};

function readReminders() {
  try {
    const value = JSON.parse(localStorage.getItem(REMINDER_STORE) || "[]");
    return Array.isArray(value) ? value.filter(item => item && typeof item === "object").map(normalizeReminder) : [];
  } catch { return []; }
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
  const rawDose = Number(String(raw.dose === undefined || raw.dose === null ? "" : raw.dose).replace(",", "."));
  const dose = kind === "medicine" && Number.isFinite(rawDose) && rawDose > 0
    ? Math.min(100, Math.round(rawDose * 100) / 100) : 0;
  return {
    id: String(raw.id || uid()),
    kind,
    title: String(raw.title || "").trim(),
    medicineId: raw.medicineId ? String(raw.medicineId) : "",
    dose,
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
