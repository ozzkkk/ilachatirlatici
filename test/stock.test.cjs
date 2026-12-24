// Günlük stok düşümünün günde en fazla bir kez uygulandığını doğrular (regresyon testi).
//
//   npm install --no-save jsdom@26 && node test/stock.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const seed = () => [medicine()];
const stockOf = app => app.saved()[0].stock;
const stampOf = app => app.saved()[0].stockUpdatedAt;
const results = [];

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

// 1) 24 Aralık 23:59 — bugünün dozu düşülür, sayılan gün işareti ileri taşınır.
let app = createApp({ when: [2026, 12, 24, 23, 59], records: seed() });
check("23:59 ilk çalıştırma: 30 - 2", stockOf(app), 28);
check("işaret bir sonraki güne taşındı", stampOf(app), "2026-12-25");
check("liste stoğu gösteriyor", /Mevcut İlaç Miktarı　28/.test(app.listText()), true);
check("çalışma sırasında hata yok", app.errors, []);

// 2) Aynı gün yeniden açılış — eski hata burada stoğu ikinci kez düşürüyordu.
let next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 24, 23, 59], records: next });
check("aynı gün tekrar açılış: değişmez", stockOf(app), 28);

// 3) Aynı gün üçüncü kez — hâlâ değişmemeli (idempotent).
next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 24, 23, 59], records: next });
check("aynı gün üçüncü çalıştırma: değişmez", stockOf(app), 28);

// 4) Ertesi sabah — gün zaten sayıldığı için düşmemeli.
next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 25, 9, 0], records: next });
check("25 Aralık 09:00: değişmez", stockOf(app), 28);

// 5) 25 Aralık 23:59 — o günün dozu düşer.
next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 25, 23, 59], records: next });
check("25 Aralık 23:59: 28 - 2", stockOf(app), 26);
check("işaret 26 Aralık", stampOf(app), "2026-12-26");

// 6) Uygulama kapalı kaldı: 27 Aralık 10:00 — her kaçırılan gün bir kez sayılır.
app.close();
app = createApp({ when: [2026, 12, 27, 10, 0], records: seed() });
check("kapalıyken geçen günler: 30 - 3*2", stockOf(app), 24);
check("işaret 27 Aralık", stampOf(app), "2026-12-27");

// 7) Stok 0'ın altına inmez.
app.close();
app = createApp({ when: [2026, 12, 27, 10, 0], records: [medicine({ stock: 3 })] });
check("stok 0'ın altına inmiyor", stockOf(app), 0);

// 8) Günlük kullanım 0 ise stok sabit kalır.
app.close();
app = createApp({ when: [2026, 12, 27, 10, 0], records: [medicine({ dailyUse: 0 })] });
check("günlük kullanım 0: stok sabit", stockOf(app), 30);
app.close();

const failed = results.filter(ok => !ok).length;
console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
process.exit(failed ? 1 : 0);
