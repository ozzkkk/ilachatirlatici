// Günlük stok düşümünün günde en fazla bir kez uygulandığını doğrular (regresyon testi).
//
//   npm install --no-save jsdom@26 && node test/stock.test.cjs
//
// Uygulama kodunda build adımı yok; test gerçek index.html + app.js dosyalarını jsdom
// içinde çalıştırır ve sahte bir "şimdi" vererek gün sonu davranışını inceler.
const path = require("node:path");
const fs = require("node:fs");
let JSDOM;
try {
  ({ JSDOM } = require("jsdom"));
} catch {
  console.error("Bu test için jsdom gerekli: npm install --no-save jsdom@26");
  process.exit(1);
}

const ROOT = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const appJs = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
const STORE = "ilac-hatirlatici-v1";

// Verilen tarihte uygulamayı açar, stok düşümünü localStorage'a yazar ve sonucu döndürür.
function boot(when, records) {
  const dom = new JSDOM(html, {
    url: "http://localhost/ilachatirlatici/",
    runScripts: "outside-only",
    pretendToBeVisual: true
  });
  const { window } = dom;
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
  window.localStorage.setItem(STORE, JSON.stringify(records));
  const errors = [];
  window.addEventListener("error", event => errors.push(event.error || event.message));
  window.eval(appJs);
  const saved = JSON.parse(window.localStorage.getItem(STORE));
  const rendered = window.document.getElementById("medicineList").textContent;
  window.close();
  return { saved, rendered, errors };
}

const seed = () => [{
  id: "a1",
  name: "Parol 500 mg",
  prescriptionDate: "20.12.2026",
  prescribedEndDate: "30.12.2026",
  stock: 30,
  dailyUse: 2,
  stockUpdatedAt: "2026-12-24",
  archived: false
}];

const stockOf = result => result.saved[0].stock;
const stampOf = result => result.saved[0].stockUpdatedAt;
const results = [];

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

// 1) 24 Aralık 23:59 — bugünün dozu düşülür, sayılan gün işareti ileri taşınır.
let r = boot([2026, 12, 24, 23, 59], seed());
check("23:59 ilk çalıştırma: 30 - 2", stockOf(r), 28);
check("işaret bir sonraki güne taşındı", stampOf(r), "2026-12-25");
check("liste stoğu gösteriyor", /Mevcut İlaç Miktarı　28/.test(r.rendered), true);
check("çalışma sırasında hata yok", r.errors, []);

// 2) Aynı gün yeniden açılış — eski hata burada stoğu ikinci kez düşürüyordu.
r = boot([2026, 12, 24, 23, 59], r.saved);
check("aynı gün tekrar açılış: değişmez", stockOf(r), 28);

// 3) Aynı gün üçüncü kez — hâlâ değişmemeli (idempotent).
r = boot([2026, 12, 24, 23, 59], r.saved);
check("aynı gün üçüncü çalıştırma: değişmez", stockOf(r), 28);

// 4) Ertesi sabah — gün zaten sayıldığı için düşmemeli.
r = boot([2026, 12, 25, 9, 0], r.saved);
check("25 Aralık 09:00: değişmez", stockOf(r), 28);

// 5) 25 Aralık 23:59 — o günün dozu düşer.
r = boot([2026, 12, 25, 23, 59], r.saved);
check("25 Aralık 23:59: 28 - 2", stockOf(r), 26);
check("işaret 26 Aralık", stampOf(r), "2026-12-26");

// 6) Uygulama kapalı kaldı: 27 Aralık 10:00 — her kaçırılan gün bir kez sayılır.
r = boot([2026, 12, 27, 10, 0], seed());
check("kapalıyken geçen günler: 30 - 3*2", stockOf(r), 24);
check("işaret 27 Aralık", stampOf(r), "2026-12-27");

// 7) Stok 0'ın altına inmez.
r = boot([2026, 12, 27, 10, 0], [{ ...seed()[0], stock: 3 }]);
check("stok 0'ın altına inmiyor", stockOf(r), 0);

// 8) Günlük kullanım 0 ise stok sabit kalır.
r = boot([2026, 12, 27, 10, 0], [{ ...seed()[0], dailyUse: 0 }]);
check("günlük kullanım 0: stok sabit", stockOf(r), 30);

const failed = results.filter(ok => !ok).length;
console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
process.exit(failed ? 1 : 0);
