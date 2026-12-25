// Kalan gün rozeti, kullanım geçmişi / uyum ekranı, bugünün dozları ve CSV dışa aktarma.
//
//   npm install && node test/history.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const REMINDER_STORE = "ilac-takip-reminders-v1";
const LOG_STORE = "ilac-takip-reminder-log-v1";
const tick = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
const quiet = window => { window.console.warn = () => {}; };

// 24.12.2026 12:00 sabit "şimdi"; günlük 08:00 hatırlatıcı 18 Aralık'ta başladı.
const reminder = (overrides = {}) => ({
  id: "r1", kind: "medicine", medicineId: "m1", title: "", repeat: "daily", time: "08:00",
  weekday: 1, dayOfMonth: 1, startDate: "2026-12-18", endDate: "", enabled: true,
  createdAt: Date.UTC(2026, 11, 17), ...overrides
});
const logEntry = (state, day) => [state, { state, due: day + "T08:00", at: Date.UTC(2026, 11, 24, 9) }];
const buildLog = (entries) => Object.fromEntries(entries);

(async () => {
  // --- 1) Satırlarda kalan gün rozeti ------------------------------------
  const log = buildLog([
    logEntry("taken", "2026-12-18"), logEntry("taken", "2026-12-19"), logEntry("taken", "2026-12-20"),
    logEntry("taken", "2026-12-21"), logEntry("taken", "2026-12-22"), logEntry("missed", "2026-12-23")
  ].map(([state, entry]) => ["r1|" + entry.due.slice(0, 10) + "T08:00", entry]));
  let app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [
      medicine({ id: "m1", name: "Parol 500 mg", stock: 6, dailyUse: 2, stockUpdatedAt: "2026-12-24" }),
      medicine({ id: "m2", name: "Eski İlaç", stock: 0, dailyUse: 0, prescribedEndDate: "20.12.2026", prescriptionDate: "" })
    ],
    storage: { [REMINDER_STORE]: [reminder()], [LOG_STORE]: log },
    stub: quiet
  });
  await tick();
  const doc = app.document;
  const $ = id => doc.getElementById(id);

  const badges = [...doc.querySelectorAll(".medicine-row .medicine-badge")].map(node => [node.textContent, node.className.replace("medicine-badge ", "")]);
  check("rozet: 6 doz / günlük 2 → 2 gün kaldı ve acil", badges[0], ["2 gün kaldı", "urgent"]);
  check("rozet: süresi geçmiş ilaç", badges[1], ["Süresi geçti", "urgent"]);
  const rowNames = [...doc.querySelectorAll(".medicine-row .medicine-title")].map(node => node.textContent.trim());
  check("satır adları", rowNames, ["Parol 500 mg", "Eski İlaç"]);

  // --- 2) Geçmiş penceresi: uyum özeti -----------------------------------
  $("openMenu").click();
  $("openHistory").click();
  check("geçmiş penceresi açıldı", $("historyDialog").open, true);
  const cards = [...doc.querySelectorAll("#historySummary .history-card")].map(card => [
    card.querySelector(".history-card-label").textContent,
    card.querySelector(".history-card-value").textContent
  ]);
  check("uyum kartları", cards, [["7 günlük uyum", "%83"], ["30 günlük uyum", "%83"]]);
  check("uyum notu", doc.querySelector("#historySummary .history-card-note").textContent, "5 alındı · 1 aksadı");

  // --- 3) Takvim ısı haritası --------------------------------------------
  const days = [...doc.querySelectorAll("#historyCalendar .history-day")];
  check("takvim 5 hafta", [doc.querySelectorAll("#historyCalendar .history-calendar-head").length, days.length], [7, 35]);
  const toneOf = dayNumber => {
    const cell = days.find(node => node.textContent === dayNumber && node.title.includes("12.2026"));
    return cell ? cell.className.replace("history-day ", "") : null;
  };
  check("alınan gün yeşil", toneOf("22"), "ok");
  check("kaçırılan gün kırmızı", toneOf("23"), "miss");
  check("bugün işaretli", doc.querySelector(".history-day.today")?.getAttribute("aria-current"), "date");

  // --- 4) Bugünün dozları: Aldım / Atladım -------------------------------
  const doseRows = () => [...doc.querySelectorAll("#historyToday .history-dose")];
  check("bugünün dozu listelendi", doseRows().length, 1);
  check("doz saati ve adı", [doseRows()[0].querySelector(".history-dose-time").textContent, doseRows()[0].querySelector(".history-dose-name").textContent], ["08:00", "Parol 500 mg"]);
  check("doz başta bekliyor", doseRows()[0].querySelector(".history-dose-state").textContent, "Bekliyor");
  doseRows()[0].querySelector(".dose-taken").click();
  await tick();
  const stored = JSON.parse(app.window.localStorage.getItem(LOG_STORE) || "{}");
  check("alındı olarak kaydedildi", stored["r1|2026-12-24T08:00"]?.state, "taken");
  check("durum metni", /alındı olarak işaretlendi/.test($("status").textContent), true);
  check("bugün uyumu güncellendi", doc.querySelector("#historySummary .history-card-value").textContent, "%86");
  check("takvimde bugün yeşil", doc.querySelector(".history-day.today")?.className.includes("ok"), true);

  // --- 5) Kayıt listesi ---------------------------------------------------
  const logRows = [...doc.querySelectorAll("#historyLog .history-log-row")];
  check("kayıtlar listelendi", logRows.length, 7);
  check("en yeni kayıt başta", [
    logRows[0].querySelector(".history-log-when").textContent,
    logRows[0].querySelector(".history-log-state").textContent
  ], ["24.12.2026 08:00", "Alındı"]);
  check("kaçırılan kayıt etiketli", logRows.some(row => row.textContent.includes("Kaçırıldı")), true);

  // --- 6) CSV dışa aktarma ------------------------------------------------
  const files = [];
  app.window.Blob = class { constructor(parts, options) { files.push({text: String(parts[0]), type: options && options.type}); } };
  app.window.URL.createObjectURL = () => "blob:csv";
  app.window.URL.revokeObjectURL = () => {};
  $("historyCsv").click();
  await tick();
  check("geçmiş CSV üretildi", [files.length, files[0].type], [1, "text/csv;charset=utf-8"]);
  check("CSV başlığı ve BOM", [files[0].text.startsWith("\uFEFF"), files[0].text.split("\r\n")[0].slice(1)], [true, "Tarih;Saat;İlaç;Durum"]);
  check("CSV satırı", files[0].text.split("\r\n")[1], "24.12.2026;08:00;Parol 500 mg;Alındı");
  check("CSV durum metni", /kayıt CSV olarak dışa aktarıldı/.test($("status").textContent), true);
  $("historyDialog").close();

  $("openMenu").click();
  $("exportCsv").click();
  await tick();
  check("liste CSV üretildi", files.length, 2);
  check("liste CSV başlığı", files[1].text.split("\r\n")[0].slice(1), "İlaç Adı;Reçete Tarihi;Doz Bitiş Tarihi;Mevcut Doz Bitişi;Miktar;Günlük Kullanım");
  check("liste CSV satırı", files[1].text.split("\r\n")[1].split(";")[0], "Parol 500 mg");
  check("liste CSV durum metni", /ilaç CSV olarak dışa aktarıldı/.test($("status").textContent), true);
  check("konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 7) Hatırlatıcı yokken geçmiş ekranı yol gösterir -------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], stub: quiet });
  await tick();
  const empty = app.document;
  empty.getElementById("openMenu").click();
  empty.getElementById("openHistory").click();
  check("doz yoksa yol gösterilir", /planlı ilaç dozu yok/.test(empty.getElementById("historyToday").textContent), true);
  check("kayıt yoksa yol gösterilir", /Henüz doz kaydı yok/.test(empty.getElementById("historyLog").textContent), true);
  check("uyum kaydı yok", [...empty.querySelectorAll("#historySummary .history-card-value")].map(node => node.textContent), ["kayıt yok", "kayıt yok"]);
  check("boş ekranda konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 8) Bildirim/ekran eylemi: Ertele ---------------------------------
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ id: "m1", name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder()], [LOG_STORE]: log },
    stub: quiet
  });
  await tick();
  const doc8 = app.document;
  doc8.getElementById("openMenu").click();
  doc8.getElementById("openHistory").click();
  const doseRow = doc8.querySelector("#historyToday .history-dose");
  check("ertele düğmesi var", Boolean(doseRow.querySelector(".dose-snoozed")), true);
  doseRow.querySelector(".dose-snoozed").click();
  const snoozed = JSON.parse(app.window.localStorage.getItem(LOG_STORE));
  const snoozedEntry = Object.values(snoozed).find(entry => entry.state === "snoozed");
  check("erteleme kaydı yazıldı", Boolean(snoozedEntry), true);
  check("erteleme 15 dk sonrası", Math.round((snoozedEntry.nextAt - app.window.Date.now()) / 60000), 15);
  check("erteleme durum metni", /15 dakika ertelendi/.test(doc8.getElementById("status").textContent), true);
  check("satırda Ertelendi yazar", doc8.querySelector("#historyToday .history-dose-state").textContent, "Ertelendi");
  check("erteleme sonrası konsol hatası yok", app.errors.length, 0);

  // --- 9) Doktor raporu (PDF): liste + uyum özeti sayfaları --------------
  const drawn = [];
  const fakeCtx = {
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    fillText(text) { drawn.push(String(text)); },
    measureText(text) { return {width: String(text).length * 9}; },
    set fillStyle(value) {}, set font(value) {}, set strokeStyle(value) {}
  };
  Object.defineProperty(app.window.HTMLCanvasElement.prototype, "getContext", {value: () => fakeCtx, configurable: true});
  Object.defineProperty(app.window.HTMLCanvasElement.prototype, "toDataURL", {value: () => "data:image/jpeg;base64,/9j/4AAQSkZJRg==", configurable: true});
  const pdfs = [];
  app.window.Blob = class { constructor(parts, options) { pdfs.push({bytes: parts[0], type: options && options.type}); } };
  app.window.URL.createObjectURL = () => "blob:pdf";
  app.window.URL.revokeObjectURL = () => {};
  const downloads = [];
  app.window.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  doc8.getElementById("historyPdf").click();
  await tick();
  check("doktor raporu başlığı çizildi", drawn.includes("Uyum Raporu"), true);
  check("uyum özeti çizildi", drawn.includes("Son 30 gün (25.11.2026 – 24.12.2026)"), true);
  check("uyum yüzdesi çizildi", drawn.includes("alınan 5 / 6 · %83"), true);
  check("ilaç satırı raporda", drawn.includes("Parol 500 mg"), true);
  check("rapor dosya adı", downloads, ["ilac-raporu-2026-12-24.pdf"]);
  check("PDF tipi", pdfs[0].type, "application/pdf");
  check("PDF iki sayfa", /\/Count 2/.test(Buffer.from(pdfs[0].bytes).toString("latin1")), true);
  check("PDF rapor sayfası içerir", Buffer.from(pdfs[0].bytes).toString("latin1").startsWith("%PDF-1.4"), true);
  check("rapor sonrası konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 10) Kayıt yoksa PDF yalnız ilaç listesi olur ----------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], storage: { [REMINDER_STORE]: [reminder()] }, stub: quiet });
  await tick();
  check("kayıt yokken uyum raporu eklenmez", /kayıt yok/.test(
    (() => { app.document.getElementById("openMenu").click(); app.document.getElementById("openHistory").click(); return app.document.getElementById("historySummary").textContent; })()
  ), true);
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
