// Ortak yardımcılar — Tur 47 (#98), inceleme raporu Aşama 5 / 7.1 ilk dilim.
// Rapor: "app.js modüllere ayrılmalı… Bu işlem tek seferde yapılmamalı; her modül
// ayrıldıktan sonra mevcut testler çalıştırılmalı." İlk dilim: tümüyle SAF, DOM'suz
// tarih/saat ve metin yardımcıları. Klasik betik olarak app.js'ten ÖNCE yüklenir
// (index.html sırası: common.js → app.js); test yürüteci de aynı sırayla birleştirir
// (test/boot.cjs). Sonraki dilimler: ui.js, reminders.js, alarms.js, history.js.
//
// Hepsi üst düzey tanım: klasik betiklerde genel sözcüksel kapsam oluşurur, app.js
// (IIFE) bunlara erişir. app.js bu tanımları YENIDEN tanımlamaz; yalnızca çağırır
// (test/structure-modules.test.cjs bunu korur).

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
function dateKey(date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
function daysUntil(date) {
  const today=new Date(); today.setHours(0,0,0,0);
  const target=new Date(date); target.setHours(0,0,0,0);
  return Math.round((target-today)/86400000);
}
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
function normalizeImportText(value) {
  return String(value||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i").toUpperCase().replace(/[^A-Z0-9./-]+/g," ").trim();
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

const uid=()=>crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random());
