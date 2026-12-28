// Test yardımcısı: gerçek index.html + app.js dosyalarını jsdom içinde çalıştırır.
//
//   npm install --no-save jsdom@26
//
// Sahte bir "şimdi" verilebilir, localStorage önceden doldurulabilir ve <dialog>
// metotları (jsdom'da yok) basitçe taklit edilir.
const path = require("node:path");
const fs = require("node:fs");

let JSDOM;
try {
  ({ JSDOM } = require("jsdom"));
} catch {
  console.error("Bu testler için jsdom gerekli: npm install --no-save jsdom@26");
  process.exit(1);
}

const ROOT = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
// Tur 47 (#98): app.js modüllere bölünüyor — klasik betik yükleme sırasını taklit
// etmek için dosyalar aynı sırayla tek eval'de birleştirilir (common.js → app.js).
const APP_FILES = ["common.js", "settings.js", "theme.js", "lock.js", "reminders.js", "app.js"];
const appJs = APP_FILES.map(file => fs.readFileSync(path.join(ROOT, file), "utf8")).join("\n;\n");

const STORE = "ilac-hatirlatici-v1";
const SNAPSHOT_STORE = "ilac-takip-snapshots-v1";

function createApp({ when = [2026, 12, 24, 12, 0], records = [], storage = {}, stub } = {}) {
  const dom = new JSDOM(html, {
    url: "http://localhost/ilachatirlatici/",
    runScripts: "outside-only",
    pretendToBeVisual: true
  });
  const { window } = dom;

  // Sabit saat
  const fixed = new window.Date(when[0], when[1] - 1, when[2], when[3] || 0, when[4] || 0, 0).getTime();
  const NativeDate = window.Date;
  class FakeDate extends NativeDate {
    constructor(...args) {
      if (args.length === 0) super(fixed);
      else super(...args);
    }
    static now() { return fixed; }
  }
  window.Date = FakeDate;

  // jsdom <dialog> metotlarını (showModal/close) taklit et
  for (const dialog of window.document.querySelectorAll("dialog")) {
    dialog.open = false;
    dialog.show = function () { this.open = true; };
    dialog.showModal = function () { this.open = true; };
    dialog.close = function () {
      this.open = false;
      this.dispatchEvent(new window.Event("close"));
    };
  }
  window.confirm = () => true;

  window.localStorage.setItem(STORE, JSON.stringify(records));
  for (const [key, value] of Object.entries(storage)) {
    window.localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  }
  if (typeof stub === "function") stub(window);

  const errors = [];
  window.addEventListener("error", event => errors.push(event.error || event.message));
  window.eval(appJs);

  return {
    window,
    document: window.document,
    errors,
    saved: () => JSON.parse(window.localStorage.getItem(STORE) || "[]"),
    snapshots: () => JSON.parse(window.localStorage.getItem(SNAPSHOT_STORE) || "[]"),
    listText: () => window.document.getElementById("medicineList").textContent,
    statusText: () => window.document.getElementById("status").textContent,
    close: () => dom.window.close()
  };
}

const medicine = overrides => ({
  id: "m1",
  name: "Parol 500 mg",
  prescriptionDate: "20.12.2026",
  prescribedEndDate: "30.12.2026",
  stock: 30,
  dailyUse: 2,
  stockUpdatedAt: "2026-12-24",
  archived: false,
  ...overrides
});

module.exports = { createApp, medicine, STORE, SNAPSHOT_STORE };
