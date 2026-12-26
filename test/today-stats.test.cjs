// Tur 35: OCR / görselden ilaç ekleme ve barkod-karekod kaldırıldı; PDF metin
// katmanından okunuyor. Ayrıca ana sayfadaki "Alındı · Bekliyor · Alınmadı"
// kartları dokunulabilir: ilgili ilaç listesini açıyor.
//
//   npm install && node test/today-stats.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const tick = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));
const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const REMINDER_STORE = "ilac-takip-reminders-v1";
const REMINDER_LOG_STORE = "ilac-takip-reminder-log-v1";
const NOW = [2026, 12, 24, 10, 30]; // 24.12.2026 10:30

const reminder = overrides => ({
  id: "r1", kind: "medicine", title: "", medicineId: "m1", repeat: "daily", time: "09:00",
  weekday: 4, dayOfMonth: 1, startDate: "2026-12-01", endDate: "", enabled: true,
  createdAt: new Date(2026, 11, 20, 8, 0).getTime(), ...overrides
});

// --- 1) Kaynak temizliği (OCR · görsel · barkod/karekod) -------------------
const appJs = read("app.js");
const indexHtml = read("index.html");
const stylesCss = read("styles.css");
const swJs = read("sw.js");
const manifest = read("android/app/src/main/AndroidManifest.xml");
const gradle = read("android/app/build.gradle");
const mainActivity = read("android/app/src/main/java/com/ozzkkk/ilactakip/MainActivity.java");

check("OCR/Tesseract kodu kalmadı", [
  /Tesseract|tesseract/.test(appJs + indexHtml + swJs),
  /recognizeImage|createOcrWorker|extractMedicinesFromCanvas|resizeCanvasFromImage|findMedicineAnchors/.test(appJs)
], [false, false]);
check("görselden ilaç ekleme kaldırıldı", [
  /id="importImage"/.test(indexHtml),
  /image\/\*/.test(appJs),
  /\.scan-frame/.test(stylesCss)
], [false, false, false]);
check("barkod/karekod kodu kalmadı", [
  /BarcodeDetector|scanSupported|openScanner|barcodeScannerPlugin/.test(appJs),
  /id="scanDialog"|id="scanBarcode"|id="medicineBarcode"|id="medicineScan"/.test(indexHtml),
  /barcode_ui|code-scanner/.test(manifest + gradle),
  /BarcodePlugin/.test(mainActivity),
  fs.existsSync(path.join(__dirname, "..", "android/app/src/main/java/com/ozzkkk/ilactakip/barcode"))
], [false, false, false, false, false]);
check("PDF ve Excel içe aktarma duruyor", [
  /function recognizePdf/.test(appJs),
  /function importSpreadsheet/.test(appJs),
  /pdf\.min\.js/.test(indexHtml),
  /id="importDocument"/.test(indexHtml),
  /getTextContent\(\)/.test(appJs)
], [true, true, true, true, true]);

(async () => {
  // --- 2) "Alındı · Bekliyor · Alınmadı" kartları dokunulabilir ------------
  // 09:00 alındı · 12:00 bekliyor · 08:00 atlandı (alınmadı)
  const app = createApp({
    when: NOW,
    records: [
      medicine({ id: "m1", name: "Parol 500 mg", doseAmount: 1, doseUnit: "tablet" }),
      medicine({ id: "m2", name: "Majezik 100 mg" })
    ],
    storage: {
      [REMINDER_STORE]: [
        reminder({ id: "r1", medicineId: "m1", time: "09:00" }),
        reminder({ id: "r2", medicineId: "m1", time: "12:00" }),
        reminder({ id: "r3", medicineId: "m2", time: "08:00" })
      ],
      [REMINDER_LOG_STORE]: {
        "r1|2026-12-24T09:00": { state: "taken", at: Date.parse("2026-12-24T09:03:00") },
        "r3|2026-12-24T08:00": { state: "skipped", at: Date.parse("2026-12-24T08:20:00") }
      }
    },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick(120);
  const doc = app.document;
  const $ = id => doc.getElementById(id);
  const tiles = () => [...doc.querySelectorAll(".today-stat")];
  const panel = () => $("todayStatPanel");

  check("kartlar düğme oldu", tiles().map(node => [node.tagName, node.dataset.state, node.getAttribute("aria-expanded")]),
    [["BUTTON", "taken", "false"], ["BUTTON", "waiting", "false"], ["BUTTON", "missed", "false"]]);
  check("sayaçlar", [textOf($("todayTaken")), textOf($("todayWaiting")), textOf($("todayMissed"))], ["1", "1", "1"]);
  check("liste başta kapalı", panel().classList.contains("hidden"), true);

  // Alındı → alınan ilaçlar
  tiles()[0].click();
  await tick(40);
  check("alındı listesi açıldı", [panel().classList.contains("hidden"), tiles()[0].getAttribute("aria-expanded")], [false, "true"]);
  check("liste başlığı + satır", [panel().querySelector(".today-stat-panel-title").textContent,
    [...panel().querySelectorAll(".today-stat-row")].map(row => [
      row.querySelector(".today-stat-row-time").textContent,
      row.querySelector(".today-stat-row-name").textContent])],
    ["Alınan ilaçlar · 1 doz", [["09:00", "Parol 500 mg"]]]);
  check("satırda doz miktarı", panel().querySelector(".today-stat-row-dose").textContent, "1 tablet");

  // Aynı karta ikinci dokunuş → kapanır
  tiles()[0].click();
  await tick(30);
  check("tekrar dokununca kapandı", [panel().classList.contains("hidden"), tiles()[0].getAttribute("aria-expanded")], [true, "false"]);

  // Bekliyor → bekleyen ilaç
  tiles()[1].click();
  await tick(40);
  check("bekleyen listesi", [panel().querySelector(".today-stat-panel-title").textContent,
    [...panel().querySelectorAll(".today-stat-row-name")].map(node => node.textContent)],
    ["Bekleyen ilaçlar · 1 doz", ["Parol 500 mg"]]);
  check("bekleyen satırında doz rozeti", panel().querySelector(".today-stat-row-dose").textContent, "1 tablet");

  // Alınmadı → atlanan ilaç
  tiles()[2].click();
  await tick(40);
  check("alınmayan listesi", [panel().querySelector(".today-stat-panel-title").textContent,
    [...panel().querySelectorAll(".today-stat-row")].map(row => [row.querySelector(".today-stat-row-time").textContent,
      row.querySelector(".today-stat-row-name").textContent])], ["Alınmayan ilaçlar · 1 doz", [["08:00", "Majezik 100 mg"]]]);
  check("grup değişince tek kart açık", tiles().map(node => node.getAttribute("aria-expanded")), ["false", "false", "true"]);

  // Kapat düğmesi
  panel().querySelector(".today-stat-panel-close").click();
  await tick(30);
  check("Kapat listeyi kapatır", panel().classList.contains("hidden"), true);

  // Doz işaretlenince liste ve sayaç tazelenir
  $("historySummary") && doc.getElementById("openHistory") && doc.getElementById("openHistory").click();
  await tick(60);
  const takenButton = doc.querySelector('#historyToday .history-dose .dose-taken');
  takenButton.click();
  await tick(80);
  // İlk satır 08:00 (Majezik) → o doz alındı sayılır: 2 alındı · 1 bekliyor · 0 alınmadı.
  check("Aldım sonrası sayaç güncellendi", [textOf($("todayTaken")), textOf($("todayWaiting")), textOf($("todayMissed"))],
    ["2", "1", "0"]);
  check("alınmayan listesi boş kalınca uyarı", (() => { tiles()[2].click(); return /alınmayan doz yok/i.test(panel().textContent); })(), true);
  check("konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 3) PDF metin katmanından ilaç aktarma ------------------------------
  const pdfLines = (rows, y = 700) => rows.map((cells, index) => cells.map(cell => ({
    str: cell.text, transform: [1, 0, 0, 1, cell.x, y - index * 20]
  }))).flat();
  const tableItems = pdfLines([
    [{text: "İlaç Adı", x: 40}, {text: "Reçete Tarihi", x: 240}, {text: "Doz Bitiş Tarihi", x: 340}, {text: "Mevcut Miktar", x: 470}, {text: "Günlük Kullanım", x: 560}],
    [{text: "PANTPAS 40 MG.ENTERIK KAPLI TABLET", x: 40}, {text: "01.12.2026", x: 240}, {text: "30.12.2026", x: 340}, {text: "28", x: 470}, {text: "2", x: 560}],
    [{text: "PAROL 500 MG TABLET", x: 40}, {text: "05.12.2026", x: 240}, {text: "20.12.2026", x: 340}, {text: "10", x: 470}, {text: "1", x: 560}]
  ]);
  const blockItems = pdfLines([
    [{text: "İlaç Adı", x: 40}, {text: "Majezik 100 mg", x: 120}],
    [{text: "Reçete Tarihi", x: 40}, {text: "03.12.2026", x: 160}],
    [{text: "Doz Bitiş Tarihi", x: 40}, {text: "18.12.2026", x: 170}]
  ]);

  async function importPdf(items) {
    const pdfApp = createApp({
      when: NOW,
      records: [],
      stub: window => {
        window.console.warn = () => {};
        window.pdfjsLib = {
          GlobalWorkerOptions: {},
          // pdf.js API'si: getDocument().promise → PDF belgesi
          getDocument: () => ({
            promise: Promise.resolve({
              numPages: 1,
              getPage: async () => ({getTextContent: async () => ({items})}),
              destroy: async () => {}
            })
          })
        };
      }
    });
    await tick(60);
    const input = pdfApp.document.getElementById("fileInput");
    const file = new pdfApp.window.File(["%PDF-1.4"], "recete.pdf", {type: "application/pdf"});
    // jsdom File nesnesinde arrayBuffer yok: PDF akışını taklit etmek için ekliyoruz.
    file.arrayBuffer = async () => new pdfApp.window.ArrayBuffer(8);
    Object.defineProperty(input, "files", {value: [file], configurable: true});
    input.dispatchEvent(new pdfApp.window.Event("change"));
    await tick(200);
    return pdfApp;
  }

  const tableApp = await importPdf(tableItems);
  const rows = [...tableApp.document.querySelectorAll("#reviewRows .import-row")];
  const values = key => rows.map(row => row.querySelector('input[data-k="' + key + '"]').value);
  check("PDF tablosu okundu (2 kayıt)", rows.length, 2);
  check("PDF: ilaç adları", values("name"), ["PANTPAS 40 MG.ENTERIK KAPLI TABLET", "PAROL 500 MG TABLET"]);
  check("PDF: tarihler ve miktarlar", [values("prescriptionDate"), values("prescribedEndDate"), values("stock"), values("dailyUse")],
    [["01.12.2026", "05.12.2026"], ["30.12.2026", "20.12.2026"], ["28", "10"], ["2", "1"]]);
  check("PDF: onay ekranı göründü", tableApp.document.getElementById("review").classList.contains("hidden"), false);
  tableApp.close();

  const blockApp = await importPdf(blockItems);
  const blockRows = [...blockApp.document.querySelectorAll("#reviewRows .import-row")];
  check("PDF blok düzeni okundu", [blockRows.length, blockRows[0] && blockRows[0].querySelector('input[data-k="name"]').value],
    [1, "Majezik 100 mg"]);
  blockApp.close();

  // Taranmış (metinsiz) PDF: kullanıcı bilgilendirilir, kayıt açılmaz
  const emptyApp = await importPdf([]);
  check("metinsiz PDF uyarısı", [
    /okunabilir metin yok/.test(emptyApp.statusText()),
    emptyApp.document.getElementById("review").classList.contains("hidden")
  ], [true, true]);
  emptyApp.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})();

function textOf(node) {
  return node ? node.textContent : "";
}
