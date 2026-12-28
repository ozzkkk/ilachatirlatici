// Tur 45 (#94): rapor 9.5 (içe aktarma önizleme özeti) ve 9.3 (stok filtreleri).
//   • İçe aktarmada kaydetmeden önce özet: kaç kayıt okundu, kaçı kaydedilecek,
//     kaç tekrar/eksik ad/geçersiz tarih var — her düzenlemede tazelenir.
//   • Stok filtresi: Tümü · Stoku biten · Azalan stok (≤7 gün) · Yakında biten (≤7 gün).
//     Tur 26'da kaldırılan DURUM filtresi geri gelmez (ayrı anahtar, ayrı seçmelik).
//
//   npm install --no-save jsdom@26 && node test/filter-import.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const appJs = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const tick = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
const STORE = "ilac-hatirlatici-v1";
const FILTER_STORE = "ilac-takip-stock-filter-v1";
const quiet = window => { window.console.warn = () => {}; };

// ---------------------------------------------------------------------------
// Kaynak sözleşmeleri
// ---------------------------------------------------------------------------
check("filtre seçmeliliği ekranda", [/id="filterMedicines"/.test(html), /Stoku biten/.test(html),
  /Azalan stok/.test(html), /Yakında biten/.test(html)], [true, true, true, true]);
check("filtre deposu ayrı (Tur 26 durum filtresi anahtarı kullanılmaz)",
  [/ilac-takip-stock-filter-v1/.test(appJs), /ilac-takip-filter-v1/.test(appJs.replace("ilac-takip-stock-filter-v1", ""))], [true, false]);
check("eski durum filtresi işlevleri hâlâ yok", [/statusFilter/.test(appJs), /matchesStatusFilter/.test(appJs)], [false, false]);
check("filtre gün eşiği 7", /const FILTER_DAYS = 7;/.test(appJs), true);
check("render filtre uygular", /matchesSearch\(m\) && matchesFilter\(m\)/.test(appJs), true);
check("tümünü seç filtreyle uyumlu",
  /showingArchive && matchesSearch\(m\) && matchesFilter\(m\)/.test(appJs), true);
check("filtre tercihi cihazda saklanır",
  [/readStoredChoice\(FILTER_STORE, FILTER_KEYS, ""\)/.test(appJs), /writeStoredChoice\(FILTER_STORE, filterKey\)/.test(appJs)], [true, true]);
check("filtre değişince sayfa 1'e döner",
  /filterKey = FILTER_KEYS\.includes[\s\S]{0,120}currentPage = 1;/.test(appJs), true);
check("boş sonuç filtre için ayrı mesaj verir", /Bu filtreyle eşleşen ilaç yok\./.test(appJs), true);
check("önizleme özeti ekranda ve canlı",
  [/id="importSummary" class="hint import-summary" aria-live="polite"/.test(html),
    /function renderImportSummary\(\)/.test(appJs)], [true, true]);
check("özet kaydedilecek/tekrar/eksik/geçersiz sayar",
  [/ kayıt okundu/.test(appJs), / tanesi yeni olarak kaydedilecek/.test(appJs),
    / tekrar \(kaydedilmez\)/.test(appJs), / geçersiz tarih/.test(appJs),
    / kayıtta ilaç adı eksik/.test(appJs)], [true, true, true, true, true]);
check("satır uyarısı geçersiz tarihı da yakalar",
  [/prescriptionDate&&!parseDateValue\(m\.prescriptionDate\)\)missing\.push\("reçete tarihi geçersiz"\)/.test(appJs),
    /prescribedEndDate&&!parseDateValue\(m\.prescribedEndDate\)\)missing\.push\("doz bitiş tarihi geçersiz"\)/.test(appJs)], [true, true]);
check("düzenlemede özet tazelenir",
  /pending\[i\]\[k\]=\["stock","dailyUse"\]\.includes\(k\)\?Number\(el\.value\):el\.value;renderImportSummary\(\);/.test(appJs), true);
check("CSV başlığı tahmini etiketle uyumlu", /"Stok Bitişi \(tahmini\)"/.test(appJs), true);
check("filter-control stilleri paylaşıldı",
  [/\.sort-control,\.filter-control\{display:flex/.test(css), /\.search-row \.sort-control,\.search-row \.filter-control\{/.test(css)], [true, true]);

// ---------------------------------------------------------------------------
// Davranış: filtreler
// ---------------------------------------------------------------------------
(async () => {
  const records = [
    medicine({ id: "m1", name: "Bitti Parol", stock: 0, dailyUse: 2 }),
    medicine({ id: "m2", name: "Azalan Aspirin", stock: 10, dailyUse: 2, stockUpdatedAt: "2026-12-24" }),  // 5 gün
    medicine({ id: "m3", name: "Bol Majezik", stock: 60, dailyUse: 2, prescribedEndDate: "30.06.2027", stockUpdatedAt: "2026-12-24" }), // stok bitişi uzak
    medicine({ id: "m4", name: "Reçete Yakın", stock: 100, dailyUse: 1, prescribedEndDate: "28.12.2026", stockUpdatedAt: "2026-12-24" })
  ];
  const app = createApp({ when: [2026, 12, 24, 12, 0], records, stub: quiet });
  await tick();
  const doc = app.document;
  const $ = id => doc.getElementById(id);
  const names = () => [...doc.querySelectorAll(".medicine-row .medicine-title")].map(n => n.textContent.trim());

  check("Tümü: dört ilaç", names(), ["Bitti Parol", "Azalan Aspirin", "Bol Majezik", "Reçete Yakın"]);
  check("varsayılan tercih boş", app.window.localStorage.getItem(FILTER_STORE), null);

  $("filterMedicines").value = "outOfStock";
  $("filterMedicines").dispatchEvent(new app.window.Event("change", { bubbles: true }));
  await tick();
  check("Stoku biten: yalnız stok 0", names(), ["Bitti Parol"]);

  $("filterMedicines").value = "lowStock";
  $("filterMedicines").dispatchEvent(new app.window.Event("change", { bubbles: true }));
  await tick();
  check("Azalan stok: ≤7 gün", names(), ["Azalan Aspirin"]);

  $("filterMedicines").value = "endingSoon";
  $("filterMedicines").dispatchEvent(new app.window.Event("change", { bubbles: true }));
  await tick();
  check("Yakında biten: stok/reçete bitişi ≤7 gün", names().sort(), ["Azalan Aspirin", "Reçete Yakın"]);

  check("tercih kaydedildi", app.window.localStorage.getItem(FILTER_STORE), "endingSoon");
  $("filterMedicines").value = "outOfStock";
  $("filterMedicines").dispatchEvent(new app.window.Event("change", { bubbles: true }));
  await tick();
  // Arama ile birlikte: filtre + arama kesişir
  $("searchInput").value = "azalan";
  $("searchInput").dispatchEvent(new app.window.Event("input", { bubbles: true }));
  await tick();
  check("arama + filtre kesişimi", names(), []);
  check("birleşik boş sonuç mesajı", doc.querySelector(".empty-title").textContent, "Bu filtre ve aramayla eşleşen ilaç yok.");
  $("searchInput").value = "";
  $("searchInput").dispatchEvent(new app.window.Event("input", { bubbles: true }));
  await tick();
  check("arama temizlenince filtre kalır", names(), ["Bitti Parol"]);
  check("filtre tek başına boşsa mesaj", (() => {
    $("filterMedicines").value = "lowStock";
    $("filterMedicines").dispatchEvent(new app.window.Event("change", { bubbles: true }));
    $("searchInput").value = "parol";
    $("searchInput").dispatchEvent(new app.window.Event("input", { bubbles: true }));
    return doc.querySelector(".empty-title").textContent;
  })(), "Bu filtre ve aramayla eşleşen ilaç yok.");
  $("searchInput").value = "";
  $("searchInput").dispatchEvent(new app.window.Event("input", { bubbles: true }));
  $("filterMedicines").value = "";
  $("filterMedicines").dispatchEvent(new app.window.Event("change", { bubbles: true }));
  await tick();
  check("Tümü: liste döner", names().length, 4);
  check("tercih sıfırlandı", app.window.localStorage.getItem(FILTER_STORE), "");
  app.close();

  // Tercih yeni oturumda geri gelir
  const app2 = createApp({ when: [2026, 12, 24, 12, 0], records,
    storage: { [FILTER_STORE]: "lowStock" }, stub: quiet });
  await tick();
  check("yeni oturumda filtre tercihi geri gelir",
    [app2.document.getElementById("filterMedicines").value,
      [...app2.document.querySelectorAll(".medicine-row .medicine-title")].map(n => n.textContent.trim())],
    ["lowStock", ["Azalan Aspirin"]]);
  app2.close();

  // ---------------------------------------------------------------------------
  // Davranış: içe aktarma önizleme özeti (gerçek dosya akışı: sahte XLSX köprüsü)
  // ---------------------------------------------------------------------------
  const app3 = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine({ name: "Parol 500 mg" })],
    stub: window => {
      quiet(window); window.prompt = () => "5";
      window.XLSX = {
        read: () => ({ Sheets: { Sheet1: {} }, SheetNames: ["Sheet1"] }),   // app await etmez
        utils: { sheet_to_json: () => [
          ["İlaç Adı", "Reçete Tarihi", "Doz Bitiş Tarihi", "Mevcut Miktar", "Günlük Kullanım"],
          ["Yeni İlaç", "01.01.2027", "31.01.2027", 5, 1],
          ["Parol 500 mg", "01.01.2027", "31.01.2027", 3, 1],
          ["", "02.01.2027", "", 0, 0],
          ["Tarihli İlaç", "32.01.2027", "", 0, 0]
        ] }
      };
    } });
  await tick();
  const doc3 = app3.document;
  // Sahte dosya seçimi: fileInput change → importSpreadsheet → finishImport → showReview
  const input3 = doc3.getElementById("fileInput");
  Object.defineProperty(input3, "files", { value: [{ name: "ilaclar.xlsx", type: "application/vnd.ms-excel",
    arrayBuffer: async () => new ArrayBuffer(0) }], configurable: true });
  input3.dispatchEvent(new app3.window.Event("change", { bubbles: true }));
  await tick(150);
  const summary = doc3.getElementById("importSummary").textContent;
  check("özet: okunan ve kaydedilecek", /4 kayıt okundu · 2 tanesi yeni olarak kaydedilecek/.test(summary), true);
  check("özet: tekrar sayısı", /1 tekrar \(kaydedilmez\)/.test(summary), true);
  check("özet: eksik ad", /1 kayıtta ilaç adı eksik/.test(summary), true);
  check("özet: geçersiz tarih", /1 geçersiz tarih/.test(summary), true);
  const rows3 = [...doc3.querySelectorAll("#reviewRows .import-row")];
  check("bütün satırlar önizlemede (tekrar dahil)", rows3.length, 4);
  check("tekrar satırı işaretli", /tekrar: kaydedilmez/.test(rows3[1].textContent), true);
  check("eksik ad satırı işaretli", /ilaç adı/.test(rows3[2].textContent), true);
  check("geçersiz tarih satır uyarısı", /reçete tarihi geçersiz/.test(rows3[3].textContent), true);
  // Düzenleme özeti tazeler: tekrar satırının adını benzersiz yap → kaydedilebilir olur
  const dupNameInput = rows3[1].querySelector('input[data-k="name"]');
  dupNameInput.value = "Parol Extra";
  dupNameInput.dispatchEvent(new app3.window.Event("input", { bubbles: true }));
  await tick();
  check("düzenlemede özet tazelendi", /3 tanesi yeni olarak kaydedilecek/.test(doc3.getElementById("importSummary").textContent), true);
  // Geçersiz tarih düzeltilir
  const dateInput = rows3[3].querySelector('input[data-k="prescriptionDate"]');
  dateInput.value = "05.01.2027";
  dateInput.dispatchEvent(new app3.window.Event("input", { bubbles: true }));
  await tick();
  check("geçersiz tarih düzelince özetten düşer", /geçersiz tarih/.test(doc3.getElementById("importSummary").textContent), false);
  // Onayla ve kaydet: adı boş satır düşer, geri kalanlar yazılır
  doc3.getElementById("saveReview").click();
  await tick();
  check("kayıt: tekrarlar atlandı, yeniler yazıldı",
    app3.saved().map(m => m.name), ["Parol 500 mg", "Yeni İlaç", "Parol Extra", "Tarihli İlaç"]);
  check("kayıt durum metni", /1 tekrar kayıt atlandı/.test(doc3.getElementById("status").textContent), true);
  app3.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
