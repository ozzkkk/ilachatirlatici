// Kalan gün rozeti, kullanım geçmişi / uyum ekranı, bugünün dozları ve CSV dışa aktarma.
//
//   npm install && node test/history.test.cjs
const fs = require("node:fs");
const path = require("node:path");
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
// PDF artık metin tabanlı: gömülü TTF fetch ile yüklenir.
const FONT_BYTES = fs.readFileSync(path.join(__dirname, "..", "assets", "fonts", "DejaVuSans-TR.ttf"));
const fontStub = window => {
  const buffer = FONT_BYTES.buffer.slice(FONT_BYTES.byteOffset, FONT_BYTES.byteOffset + FONT_BYTES.byteLength);
  window.fetch = async () => ({ok: true, arrayBuffer: async () => buffer});
};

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
  check("rozet: 6 doz / günlük 2 → 2 günlük kaldı ve acil", badges[0], ["2 günlük kaldı", "urgent"]);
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
  check("uyum kartları", cards, [["7 günlük uyum", "%83"], ["30 günlük uyum", "%83"], ["Geçen hafta", "%100"]]);
  const medRows = [...doc.querySelectorAll("#historyMedicines .history-medicine-row")].map(row => [
    row.querySelector(".history-medicine-name").textContent,
    row.querySelector(".history-medicine-stats").textContent,
    row.querySelector(".history-medicine-percent").textContent
  ]);
  check("ilaç bazında uyum listesi", medRows, [["Parol 500 mg", "5/6 doz", "%83"]]);
  check("uyum notu", doc.querySelector("#historySummary .history-card-note").textContent, "5 alındı · 1 aksadı");
  // Tur 12: uyum yüzdesi halka olarak çizilir; halka dekoratif (aria-hidden),
  // renk eşiği kartın data-tone'unda, doluluk --pct'de.
  const rings = [...doc.querySelectorAll("#historySummary .history-ring")].map(ring => [
    ring.getAttribute("aria-hidden"),
    ring.closest(".history-card").dataset.tone,
    Number(ring.style.getPropertyValue("--pct"))
  ]);
  check("uyum halkaları", rings, [["true", "orta", 83], ["true", "orta", 83], ["true", "iyi", 100]]);
  check("halka yüzdesi metinle aynı", [...doc.querySelectorAll("#historySummary .history-card")].map(card =>
    card.querySelector(".history-ring strong").textContent === "%" + card.querySelector(".history-ring").style.getPropertyValue("--pct")), [true, true, true]);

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
  const doseName0 = doseRows()[0].querySelector(".history-dose-name");
  check("doz saati ve adı", [doseRows()[0].querySelector(".history-dose-time").textContent, doseName0.firstChild.textContent], ["08:00", "Parol 500 mg"]);
  check("doz rozeti günlük miktarı gösterir", doseName0.querySelector(".history-dose-dose")?.textContent, "2 tablet");
  check("doz başta bekliyor", doseRows()[0].querySelector(".history-dose-state").textContent, "Bekliyor");
  doseRows()[0].querySelector(".dose-taken").click();
  await tick();
  const stored = JSON.parse(app.window.localStorage.getItem(LOG_STORE) || "{}");
  check("alındı olarak kaydedildi", stored["r1|2026-12-24T08:00"]?.state, "taken");
  check("durum metni", /alındı olarak işaretlendi/.test($("status").textContent), true);
  check("bugün uyumu güncellendi", doc.querySelector("#historySummary .history-card-value").textContent, "%86");
  check("takvimde bugün yeşil", doc.querySelector(".history-day.today")?.className.includes("ok"), true);

  // --- 4b) Tur 41 (#86): takvimden gün seçimi → o günün kayıtları ---------
  check("takvim günleri düğme oldu", [...new Set(days.map(node => node.tagName))], ["BUTTON"]);
  const futureCell = days.find(node => node.className.includes("future"));
  check("gelecek günler pasif", [futureCell?.disabled, Boolean(futureCell?.getAttribute("aria-pressed"))], [true, false]);
  const cell22 = () => [...doc.querySelectorAll("#historyCalendar .history-day")]
    .find(node => node.textContent === "22" && node.title.includes("12.2026"));
  const panel = $("historyDayPanel");
  check("panel başta gizli", panel.classList.contains("hidden"), true);
  cell22().click();
  check("gün seçilince panel açıldı", [panel.classList.contains("hidden"), panel.querySelector("h3").textContent],
    [false, "22.12.2026 kayıtları"]);
  check("seçili gün işaretli", [cell22().className.includes("selected"), cell22().getAttribute("aria-pressed")], [true, "true"]);
  const dayRows = [...panel.querySelectorAll(".history-day-row")].map(row => [
    row.querySelector(".history-day-time").textContent, row.querySelector(".history-day-state").textContent]);
  check("günün kayıtları listelendi", dayRows, [["08:00", "Alındı"]]);
  check("gün sayacı", panel.querySelector(".history-day-count").textContent, "1/1 doz alındı");
  cell22().click();
  check("aynı güne tekrar dokunmak kapatır", [panel.classList.contains("hidden"), cell22().className.includes("selected")], [true, false]);
  cell22().click();
  panel.querySelector(".history-day-close").click();
  check("Kapat paneli kapatır", [panel.classList.contains("hidden"), cell22().className.includes("selected")], [true, false]);
  const missCell = [...doc.querySelectorAll("#historyCalendar .history-day")]
    .find(node => node.textContent === "23" && node.title.includes("12.2026"));
  missCell.click();
  check("aksayan günün kaydı", [...panel.querySelectorAll(".history-day-row")].map(row => row.querySelector(".history-day-state").textContent), ["Kaçırıldı"]);
  check("aksayan gün sayacı", panel.querySelector(".history-day-count").textContent, "0/1 doz alındı · 1 aksadı");
  check("depolama sınırı ipucu", /20\.000 doz kaydı/.test(doc.querySelector("#historyDialog .page-hint").textContent), true);
  panel.querySelector(".history-day-close").click();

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
  check("CSV başlığı ve BOM", [files[0].text.startsWith("\uFEFF"), files[0].text.split("\r\n")[0].slice(1)], [true, "Tarih;Saat;İlaç;Durum;Sebep;Not"]);
  check("CSV satırı", files[0].text.split("\r\n")[1], "24.12.2026;08:00;Parol 500 mg;Alındı;;");
  check("CSV durum metni", /kayıt CSV olarak dışa aktarıldı/.test($("status").textContent), true);
  $("historyDialog").close();

  $("openMenu").click();
  $("exportCsv").click();
  await tick();
  check("liste CSV üretildi", files.length, 2);
  check("liste CSV başlığı", files[1].text.split("\r\n")[0].slice(1), "İlaç Adı;Reçete Tarihi;Doz Bitiş Tarihi;Stok Bitişi (tahmini);Miktar;Günlük Kullanım");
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
  check("uyum kaydı yok", [...empty.querySelectorAll("#historySummary .history-card-value")].map(node => node.textContent), ["kayıt yok", "kayıt yok", "kayıt yok"]);
  check("kayıt yokken halka gri kalır", [...empty.querySelectorAll("#historySummary .history-ring")].map(ring =>
    [ring.dataset.empty, ring.closest(".history-card").dataset.tone]), [["1", ""], ["1", ""], ["1", ""]]);
  check("ilaç bazında kayıt yok", /işaretlenmiş doz yok/.test(empty.getElementById("historyMedicines").textContent), true);
  check("boş ekranda konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 8) Bildirim/ekran eylemi: Ertele ---------------------------------
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ id: "m1", name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder()], [LOG_STORE]: log },
    stub: window => { quiet(window); fontStub(window); }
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

  // --- 9) Doktor raporu (PDF): metin tabanlı, gömülü TTF ---------------
  // doc8 hâlâ açık: PDF dışa aktarmayı onun üzerinden tetikliyoruz.
  const pdfs = [];
  doc8.defaultView.Blob = class { constructor(parts, options) { pdfs.push({bytes: parts[0], type: options && options.type}); } };
  doc8.defaultView.URL.createObjectURL = () => "blob:pdf";
  doc8.defaultView.URL.revokeObjectURL = () => {};
  const downloads = [];
  doc8.defaultView.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  doc8.getElementById("historyPdf").click();
  for (let attempt = 0; attempt < 40 && !pdfs.length; attempt += 1) await tick(25);
  const pdfBytes = Buffer.from(pdfs[0].bytes);
  const pdfText = pdfBytes.toString("latin1");
  check("rapor dosya adı", downloads, ["ilac-raporu-2026-12-24.pdf"]);
  check("PDF tipi", pdfs[0].type, "application/pdf");
  check("PDF başlığı", pdfText.startsWith("%PDF-1.4"), true);
  check("PDF gömülü yazı tipi", [pdfText.includes("/FontFile2"), pdfText.includes("/ToUnicode"), pdfText.includes("/Identity-H")], [true, true, true]);
  check("PDF iki sayfa", /\/Count 2/.test(pdfText), true);
  check("PDF metin akışı (hex glifler)", /BT \/F1 [\d.]+ Tf [\d. ]+ rg [\d. ]+ Td <[0-9A-F]+> Tj ET/.test(pdfText), true);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const parsed = await pdfjs.getDocument({data: new Uint8Array(pdfBytes), isEvalSupported: false, useSystemFonts: false}).promise;
  check("pdf.js sayfa sayısı", parsed.numPages, 2);
  const page1 = (await (await parsed.getPage(1)).getTextContent()).items.map(item => item.str).join("");
  const page2 = (await (await parsed.getPage(2)).getTextContent()).items.map(item => item.str).join("");
  check("liste sayfası metni", page1.includes("İlaç Listesi") && page1.includes("Parol 500 mg"), true);
  check("rapor sayfası metni", page2.includes("Uyum Raporu") && page2.includes("alınan 5 / 6 · %83"), true);
  check("rapor sayfasında ilaç uyumu", page2.includes("Parol 500 mg") && page2.includes("%83"), true);
  check("rapor sonrası konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 10) Kayıt yoksa PDF yalnız ilaç listesi olur ----------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], storage: { [REMINDER_STORE]: [reminder()] }, stub: quiet });
  await tick();
  check("kayıt yokken uyum raporu eklenmez", /kayıt yok/.test(
    (() => { app.document.getElementById("openMenu").click(); app.document.getElementById("openHistory").click(); return app.document.getElementById("historySummary").textContent; })()
  ), true);
  app.close();

  // --- 11) Stok: "Aldım" stoktan düşer ----------------------------------
  // Tur 19: stok düşümü artık hatırlatıcı saatinde (08:00) yapılıyor; bu blok
  // "Aldım" davranışını ölçtüğü için hatırlatıcı 21:00'e alınır (günlük düşüm henüz olmadı).
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ id: "m1", name: "Parol 500 mg", stock: 10, dailyUse: 2, stockUpdatedAt: "2026-12-24" })],
    storage: { [REMINDER_STORE]: [reminder({ time: "21:00" })] },
    stub: quiet
  });
  await tick();
  const doc11 = app.document;
  doc11.getElementById("openMenu").click();
  doc11.getElementById("openHistory").click();
  doc11.querySelector("#historyToday .dose-taken").click();
  await tick();
  const saved11 = app.saved();
  check("aldım → stok 1 azaldı", [saved11[0].stock, saved11[0].stockDoses["2026-12-24"]], [9, 1]);
  check("satır rozeti güncellendi", doc11.querySelector(".medicine-row .medicine-badge").textContent, "4 günlük kaldı");
  doc11.querySelector("#historyToday .dose-taken").click();
  await tick();
  check("ikinci aldım sayılmaz (tek doz)", app.saved()[0].stock, 9);
  doc11.querySelector("#historyToday .dose-skipped").click();
  await tick();
  check("atladım'a çevirince stok geri geldi", app.saved()[0].stock, 10);
  check("atlandı kaydı yazıldı", doc11.querySelector("#historyToday .history-dose-state").textContent, "Atlandı");
  check("stok akışı konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 12) Günlük düşüm, işaretlenen dozu tekrar düşmez ------------------
  // Tur 19: düşüm 09:00'da (varsayılan) yapılır; dünün işareti bugüne taşınır.
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ id: "m1", name: "Parol 500 mg", stock: 10, dailyUse: 2, stockUpdatedAt: "2026-12-24", stockDoses: { "2026-12-24": 2 } })],
    stub: quiet
  });
  await tick();
  check("işaretlenen doz günlük düşümde sayılmaz", app.saved()[0].stock, 10);
  check("eski doz sayaçları temizlendi", Object.keys(app.saved()[0].stockDoses || {}), ["2026-12-24"]);
  app.close();

  // --- 13) Hızlı stok ekleme ve stokta kalmayan uyarısı ------------------
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ id: "m1", name: "Parol 500 mg", stock: 0, dailyUse: 2, stockUpdatedAt: "2026-12-24" })],
    stub: window => { quiet(window); window.prompt = () => "30"; }
  });
  await tick();
  const doc13 = app.document;
  check("stokta kalmayan uyarısı", /bitti \(stok 0\)/.test(doc13.getElementById("medicineAlerts").textContent), true);
  const row13 = doc13.querySelector('.medicine-row[data-medicine-id="m1"]');
  row13.querySelector(".kebab").click();
  row13.querySelector(".menu-stock-add").click();
  await tick();
  check("menüden stok ekle çalıştı", app.saved()[0].stock, 30);
  check("stok ekleme durum metni", /stoğuna 30 eklendi/.test(doc13.getElementById("status").textContent), true);
  row13.querySelector(".kebab").click();
  row13.querySelector(".menu-stock-minus").click();
  await tick();
  check("1 doz düş düğmesi çalıştı", app.saved()[0].stock, 29);
  check("stok düğmeleri konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 14) Doz notu ve sebep --------------------------------------------
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ id: "m1", name: "Parol 500 mg" })],
    storage: { [REMINDER_STORE]: [reminder()], [LOG_STORE]: log },
    stub: quiet
  });
  await tick();
  const doc14 = app.document;
  doc14.getElementById("openMenu").click();
  doc14.getElementById("openHistory").click();
  doc14.querySelector("#historyToday .dose-skipped").click();
  await tick();
  doc14.querySelector("#historyToday .dose-note").click();
  check("not penceresi açıldı", doc14.getElementById("noteDialog").open, true);
  check("not başlığı dozu gösterir", /Parol 500 mg · 24.12.2026 08:00/.test(doc14.getElementById("noteDose").textContent), true);
  doc14.getElementById("noteReason").value = "ac";
  doc14.getElementById("noteText").value = "Aç karnına içemedim";
  doc14.getElementById("noteSave").click();
  await tick();
  const notes = JSON.parse(app.window.localStorage.getItem("ilac-takip-dose-notes-v1"));
  check("not kaydedildi", notes["r1|2026-12-24T08:00"], {note: "Aç karnına içemedim", reason: "ac", at: app.window.Date.now()});
  const logRow = doc14.querySelector("#historyLog .history-log-row");
  check("kayıt listesinde sebep+not", logRow.querySelector(".history-log-note").textContent, "Tok/aç değildim · Aç karnına içemedim");
  check("kayıt durumu atlandı", logRow.querySelector(".history-log-state").textContent, "Atlandı");
  check("doz satırında not rozeti", doc14.querySelector("#historyToday .history-dose-note").textContent, "Tok/aç değildim · Aç karnına içemedim");
  check("not sonrası konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 15) Elle (ekstra) doz kaydı --------------------------------------
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ id: "m1", name: "Parol 500 mg", stock: 10, dailyUse: 2, stockUpdatedAt: "2026-12-24" })],
    // Tur 19: hatırlatıcı 21:00 → 12:00'de günlük düşüm olmadı, "ekstra doz" etkisi ölçülür.
    storage: { [REMINDER_STORE]: [reminder({ time: "21:00" })] },
    stub: quiet
  });
  await tick();
  const doc15 = app.document;
  doc15.getElementById("openMenu").click();
  doc15.getElementById("openHistory").click();
  doc15.getElementById("addDoseEntry").click();
  check("doz kaydı penceresi açıldı", doc15.getElementById("doseDialog").open, true);
  check("ilaç seçenekleri", [...doc15.getElementById("doseMedicine").options].map(o => o.textContent), ["Parol 500 mg"]);
  check("varsayılan tarih/saat", doc15.getElementById("doseTime").value, "2026-12-24T12:00");
  doc15.getElementById("doseTime").value = "2026-12-24T21:30";
  doc15.getElementById("doseNote").value = "Ekstra doz";
  doc15.getElementById("doseSave").click();
  await tick();
  const manualLog = JSON.parse(app.window.localStorage.getItem(LOG_STORE));
  const manualKey = Object.keys(manualLog).find(key => key.startsWith("manual|m1|"));
  check("elle kayıt yazıldı", [Boolean(manualKey), manualLog[manualKey].state, manualLog[manualKey].note], [true, "taken", "Ekstra doz"]);
  check("ekstra doz stoktan düştü", app.saved()[0].stock, 9);
  const manualRow = [...doc15.querySelectorAll("#historyLog .history-log-row")].find(row => /elle eklendi/.test(row.textContent));
  check("elle kayıt listede görünür", Boolean(manualRow), true);
  check("elle kayıt durum metni", /21:30 dozu alındı olarak kaydedildi/.test(doc15.getElementById("status").textContent), true);
  check("elle kayıt sonrası konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 16) Saat dilimi değişimi -----------------------------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], stub: quiet });
  await tick();
  const doc16 = app.document;
  app.window.localStorage.setItem("ilac-takip-timezone-v1", "Europe/Berlin");
  Object.defineProperty(doc16, "hidden", { value: false, configurable: true });
  doc16.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick();
  check("saat dilimi değişimi bildirildi", /Saat dilimi değişti \(Europe\/Berlin → UTC\)/.test(doc16.getElementById("status").textContent), true);
  check("yeni saat dilimi saklandı", app.window.localStorage.getItem("ilac-takip-timezone-v1"), "UTC");
  check("saat dilimi konsol hatası yok", app.errors.length, 0);
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
