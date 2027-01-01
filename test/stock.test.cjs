// Günlük stok düşümü: her ilacın kendi "düşüm saati"nde, günde en fazla bir kez.
//
//   npm install --no-save jsdom@26 && node test/stock.test.cjs
//
// Tur 19: düşüm artık gün sonu (23:59) değil, ilacın ilk hatırlatıcı saati (yoksa
// Ayarlar → Stok düşümü saati, varsayılan 09:00). Ayrıca "Belirli saat" modu vardır.
const { createApp, medicine } = require("./boot.cjs");

const SETTINGS_STORE = "ilac-takip-settings-v1";
const REMINDER_STORE = "ilac-takip-reminders-v1";
const seed = () => [medicine()];
const stockOf = app => app.saved()[0].stock;
const stampOf = app => app.saved()[0].stockUpdatedAt;
const results = [];

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const reminder = overrides => ({
  id: "r1", kind: "medicine", medicineId: "m1", repeat: "daily", time: "21:30",
  startDate: "2026-12-20", endDate: "", enabled: true, ...overrides
});

// --- 1) Varsayılan mod: hatırlatıcı yoksa 09:00 ---------------------------
let app = createApp({ when: [2026, 12, 24, 8, 59], records: seed() });
check("08:59 — saat gelmedi, stok değişmez", stockOf(app), 30);
check("işaret bugünde kalır", stampOf(app), "2026-12-24");
app.close();

app = createApp({ when: [2026, 12, 24, 9, 0], records: seed() });
check("09:00 — günlük doz düşer (30 - 2)", stockOf(app), 28);
check("işaret bir sonraki güne taşınır", stampOf(app), "2026-12-25");
check("liste stoğu gösteriyor", /Mevcut İlaç Miktarı　28/.test(app.listText()), true);
check("çalışma sırasında hata yok", app.errors, []);

// --- 2) Aynı gün tekrar açılış: idempotent -------------------------------
let next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 24, 12, 0], records: next });
check("aynı gün öğlen: değişmez", stockOf(app), 28);
next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 24, 23, 59], records: next });
check("aynı gün 23:59: değişmez (gün sonu beklemesi kalktı)", stockOf(app), 28);

// --- 3) Ertesi gün saatten önce / sonra ---------------------------------
next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 25, 8, 30], records: next });
check("25 Aralık 08:30: henüz düşmez", stockOf(app), 28);
next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 25, 9, 0], records: next });
check("25 Aralık 09:00: 28 - 2", stockOf(app), 26);
check("işaret 26 Aralık", stampOf(app), "2026-12-26");

// --- 4) Hatırlatıcı saati esas alınır (21:30) ---------------------------
next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 26, 18, 0], records: [medicine({stockUpdatedAt: "2026-12-26"})], storage: {[REMINDER_STORE]: [reminder()]} });
check("hatırlatıcı 21:30 → 18:00'de düşmez", stockOf(app), 30);
check("işaret bugünde", stampOf(app), "2026-12-26");
next = app.saved(); app.close();
app = createApp({ when: [2026, 12, 26, 21, 30], records: next, storage: {[REMINDER_STORE]: [reminder()]} });
check("hatırlatıcı 21:30 → o saatte düşer", stockOf(app), 28);
check("işaret 27 Aralık", stampOf(app), "2026-12-27");

// Kapalı hatırlatıcı dikkate alınmaz → 09:00'a döner.
app.close();
app = createApp({ when: [2026, 12, 26, 10, 0], records: [medicine({stockUpdatedAt: "2026-12-26"})], storage: {[REMINDER_STORE]: [reminder({enabled: false})]} });
check("kapalı hatırlatıcı yok sayılır (09:00)", stockOf(app), 28);
app.close();

// Randevu hatırlatıcısı stoğu etkilemez.
app = createApp({ when: [2026, 12, 26, 18, 0], records: [medicine({stockUpdatedAt: "2026-12-26"})],
  storage: {[REMINDER_STORE]: [reminder({kind: "appointment", medicineId: "", title: "Kontrol", time: "21:30"})]} });
check("randevu hatırlatıcısı stok saati değildir (09:00 geçerli)", stockOf(app), 28);
app.close();

// --- 5) Sabit saat modu (Ayarlar → Belirli saat 13:00) -------------------
const fixedStorage = {[SETTINGS_STORE]: {stockTimeMode: "fixed", stockTime: "13:00"}};
app = createApp({ when: [2026, 12, 24, 12, 59], records: seed(), storage: fixedStorage });
check("sabit 13:00 → 12:59'da düşmez", stockOf(app), 30);
app.close();
app = createApp({ when: [2026, 12, 24, 13, 0], records: seed(), storage: fixedStorage });
check("sabit 13:00 → 13:00'de düşer", stockOf(app), 28);
app.close();

// Hatırlatıcı olsa bile sabit modda hatırlatıcı saati kullanılmaz.
app = createApp({ when: [2026, 12, 24, 13, 0], records: seed(),
  storage: {...fixedStorage, [REMINDER_STORE]: [reminder()]} });
check("sabit mod hatırlatıcı saatini yok sayar", stockOf(app), 28);
app.close();

// --- 6) Uygulama kapalı kaldı: kaçırılan günler toplu sayılır ------------
app = createApp({ when: [2026, 12, 28, 10, 0], records: seed() });
check("kapalıyken geçen günler: 30 - 5*2", stockOf(app), 20);
check("işaret 29 Aralık", stampOf(app), "2026-12-29");
app.close();

// --- 7) Stok 0'ın altına inmez ------------------------------------------
app = createApp({ when: [2026, 12, 28, 10, 0], records: [medicine({stock: 3})] });
check("stok 0'ın altına inmiyor", stockOf(app), 0);
app.close();

// --- 8) Günlük kullanım 0 ise stok sabit kalır --------------------------
app = createApp({ when: [2026, 12, 28, 10, 0], records: [medicine({dailyUse: 0})] });
check("günlük kullanım 0: stok sabit", stockOf(app), 30);
check("sayım işareti yine ilerler", stampOf(app), "2026-12-29");
app.close();

// --- 9) "Aldım" ile işaretlenen doz çift düşülmez -----------------------
app = createApp({ when: [2026, 12, 25, 9, 0], records: [medicine({stockUpdatedAt: "2026-12-25", stockDoses: {"2026-12-25": 2}})] });
check("işaretli gün tekrar düşülmez", stockOf(app), 30);
check("işaret ilerler", stampOf(app), "2026-12-26");
app.close();

// --- 10) Stok yenilenince geçmiş günler topluca düşülmez -----------------
app = createApp({ when: [2026, 12, 28, 10, 0], records: [medicine({stock: 0, stockUpdatedAt: "2026-12-20"})] });
check("stok 0 iken biriken gün yok", stockOf(app), 0);
check("işaret bugüne çekilir", stampOf(app), "2026-12-29");
app.close();

// --- 11) Stok bitti: gelecek tarih uydurulmaz (denetim B4) ---------------
app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine({ stock: 0, stockZeroAt: "2026-12-20" })] });
const alerts11 = app.document.getElementById("medicineAlerts").textContent;
check("stok 0: stok bitişi tarihi gösterilmez", /Stok Bitişi \(tahmini\)[\s\u3000]*—/.test(app.listText()), true);
check("stok 0: \"gün kaldı\" uyarısı yok", /kaldı/.test(alerts11), false);
check("stok 0: \"bitti\" uyarısı duruyor", /bitti \(stok 0\)/.test(alerts11), true);
app.close();

app = createApp({ when: [2026, 12, 24, 12, 0], records: [
  medicine({ id: "m1", name: "Bitti", stock: 0, stockZeroAt: "2026-12-20" }),
  medicine({ id: "m2", name: "Azalan", stock: 10, dailyUse: 2 })
] });
check("stok 0 ilaç sıralamada en üstte kalır", [...app.document.querySelectorAll(".medicine-row .medicine-title")].map(n => n.textContent.trim()), ["Bitti", "Azalan"]);
app.close();

// --- 12) Form doğrulamaları: ters tarih / boş miktar (denetim B5, B6) -----
app = createApp({ when: [2026, 12, 24, 12, 0], records: [] });
const form12 = app.document.getElementById("medicineForm");
const submit12 = () => form12.dispatchEvent(new app.window.Event("submit", { bubbles: true, cancelable: true }));
app.document.getElementById("manualAdd").click();
form12.elements.name.value = "Ters Tarih";
form12.elements.prescriptionDate.value = "30.12.2026";
form12.elements.prescribedEndDate.value = "20.12.2026";
form12.elements.stock.value = "10";
form12.elements.dailyUse.value = "2";
submit12();
check("ters tarih kaydedilmez", app.saved().length, 0);
check("ters tarih uyarısı", app.statusText(), "Doz bitiş tarihi reçete tarihinden önce olamaz.");
form12.elements.prescriptionDate.value = "24.12.2026";
form12.elements.prescribedEndDate.value = "30.12.2026";
form12.elements.stock.value = "";
submit12();
check("boş miktar kaydedilmez", app.saved().length, 0);
check("boş miktar uyarısı", app.statusText(), "Mevcut miktar boş bırakılamaz.");
app.close();

const LOG_STORE = "ilac-takip-reminder-log-v1";
const openHistory = target => {
  const doc = target.document;
  doc.getElementById("openMenu").click();
  doc.getElementById("openHistory").click();
  return doc;
};
// --- 14) Geçmiş kayıtlar silinen hatırlatıcıdan/ad değişiminden etkilenmez (B1/B2) ---
const takenEntry = { state: "taken", due: "2026-12-20T08:00:00.000Z", at: Date.UTC(2026, 11, 20, 8), name: "Eski Ad 500 mg", medicineId: "m1" };
app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine({ name: "Yeni Ad 500 mg" })],
  storage: { [REMINDER_STORE]: [], [LOG_STORE]: { "r1|2026-12-20T08:00": takenEntry } } });
let doc14 = openHistory(app);
check("silinen hatırlatıcının kaydı listede kalır", [...doc14.querySelectorAll("#historyLog .history-log-name")].map(n => n.textContent), ["Eski Ad 500 mg"]);
check("silinen kayıt uyum yüzdesine sayılır", [...doc14.querySelectorAll("#historySummary .history-card-value")].map(n => n.textContent)[0], "%100");
app.close();

app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine({ name: "Yeni Ad 500 mg" })],
  storage: { [REMINDER_STORE]: [reminder({ time: "08:00", createdAt: Date.UTC(2026, 11, 17) })], [LOG_STORE]: { "r1|2026-12-20T08:00": takenEntry } } });
doc14 = openHistory(app);
check("ilaç adı değişse de geçmiş adı korunur", [...doc14.querySelectorAll("#historyLog .history-log-name")].map(n => n.textContent), ["Eski Ad 500 mg"]);
app.close();

app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()],
  storage: { [REMINDER_STORE]: [], [LOG_STORE]: { "r1|2026-12-20T08:00": { state: "taken", due: "2026-12-20T08:00:00.000Z", at: Date.UTC(2026, 11, 20, 8) } } } });
doc14 = openHistory(app);
check("adsız eski kayıt etiketle görünür", [...doc14.querySelectorAll("#historyLog .history-log-name")].map(n => n.textContent), ["Silinmiş hatırlatıcı"]);
app.close();

// --- 15) "Aldım" kaydı ilaç adını damgalar (B1/B2 yazma tarafı) ----------
app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine({ name: "Parol 500 mg" })],
  storage: { [REMINDER_STORE]: [reminder({ time: "08:00", createdAt: Date.UTC(2026, 11, 17) })] } });
doc14 = openHistory(app);
doc14.querySelector("#historyToday .dose-taken").click();
const stamped15 = JSON.parse(app.window.localStorage.getItem(LOG_STORE) || "{}")["r1|2026-12-24T08:00"];
check("kayda ilaç adı yazılır", [stamped15?.name, stamped15?.medicineId], ["Parol 500 mg", "m1"]);
app.close();

// --- 16) Arşivli/silinmiş ilacın hatırlatıcısı canlı değil (denetim B3) ---
// "Kullanılmadı" bandı açılıştan sonra çizildiği için bu bölüm asenkron çalışır.
(async () => {
  await new Promise(resolve => setTimeout(resolve, 80));
  const tick = () => new Promise(resolve => setTimeout(resolve, 80));
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine({ archived: true })],
    storage: { [REMINDER_STORE]: [reminder({ time: "08:00", createdAt: Date.UTC(2026, 11, 17) })] } });
  await tick();
  check("arşivdeki ilacın kaçırılan dozu uyarı üretmez", /Kullanılmadı/.test(app.document.getElementById("reminderBanner").textContent), false);
  app.close();

  app = createApp({ when: [2026, 12, 24, 12, 0], records: [],
    storage: { [REMINDER_STORE]: [reminder({ time: "08:00", createdAt: Date.UTC(2026, 11, 17) })] } });
  await tick();
  check("silinen ilacın hatırlatıcısı uyarı üretmez", /Kullanılmadı/.test(app.document.getElementById("reminderBanner").textContent), false);
  app.close();

  // Denetim kontrolü: aynı hatırlatıcı AKTİF ilaçta uyarı üretmeli (test boş olmasın).
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()],
    storage: { [REMINDER_STORE]: [reminder({ time: "08:00", createdAt: Date.UTC(2026, 11, 17) })] } });
  await tick();
  check("aktif ilacın kaçırılan dozu uyarı üretir", /Kullanılmadı/.test(app.document.getElementById("reminderBanner").textContent), true);

  // Silme sonrası üst uyarı bir sonraki tazelemeyi beklemeden kalkar (denetim B3).
  const banner = () => app.document.getElementById("reminderBanner").textContent;
  const before = /Kullanılmadı/.test(banner());
  const swipe = (type, x) => new app.window.MouseEvent(type, { clientX: x, clientY: 300, bubbles: true });
  const row = app.document.querySelector(".medicine-row .medicine-title");
  row.dispatchEvent(swipe("pointerdown", 320));
  row.dispatchEvent(swipe("pointermove", 220));
  row.dispatchEvent(swipe("pointerup", 220));
  check("silme sonrası üst uyarı hemen kalkar", [before, /Kullanılmadı/.test(banner())], [true, false]);
  app.close();
  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
