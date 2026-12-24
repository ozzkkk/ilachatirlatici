// Cihazdan ve webden eklenen kutu fotoğrafı: fotoğraf penceresi, IndexedDB'ye yazma,
// yeniden çizimde geri gelme, kaldırma.
//
//   npm install && node test/photo.test.cjs
const { createApp, medicine } = require("./boot.cjs");
const { indexedDB } = require("fake-indexeddb");

const results = [];
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); results.push(ok); console.log((ok?"PASS  ":"FAIL  ")+l+" → "+JSON.stringify(a)+(ok?"":" (beklenen "+JSON.stringify(e)+")")); };
const tick = (ms = 60) => new Promise(r => setTimeout(r, ms));
const WEB_PHOTO_STORE = "ilac-takip-foto-web-v1";

const idbStub = window => {
  window.indexedDB = indexedDB;
  window.console.warn = () => {};
  window.URL.createObjectURL = () => "blob:test-foto";
  window.URL.revokeObjectURL = () => {};
  window.fetch = async () => { throw new Error("ağ yok"); };
};

const readStore = () => new Promise(res => {
  const req = indexedDB.open("ilac-takip-foto-v1", 1);
  req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("foto")) req.result.createObjectStore("foto"); };
  req.onsuccess = () => {
    const db = req.result;
    const tx = db.transaction("foto", "readonly");
    const get = tx.objectStore("foto").getAllKeys();
    get.onsuccess = () => { const keys = get.result; db.close(); res(keys); };
  };
});

const chooseFile = async (app, name = "kutu.png") => {
  const input = app.document.getElementById("photoFile");
  const file = new app.window.File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new app.window.Event("change"));
  await tick();
};

(async () => {
  const app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: "Parol 500 mg Film Kaplı Tablet" })],
    storage: { "ilac-takip-settings-v1": { webImages: false } },
    stub: idbStub
  });
  await tick();
  const doc = app.document;
  check("başta fotoğraf yok", doc.querySelector(".medicine-thumb img"), null);
  check("kaldır düğmesi gizli", doc.querySelector(".photo-remove").classList.contains("hidden"), true);

  // Boş görsel alanına dokun → fotoğraf penceresi
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  check("fotoğraf penceresi açıldı", doc.getElementById("photoDialog").open, true);

  await chooseFile(app);
  check("fotoğraf kaydedildi mesajı", /Kutu fotoğrafı bu cihaza kaydedildi/.test(app.statusText()), true);
  check("pencere kapandı", doc.getElementById("photoDialog").open, false);
  check("görsel yerleşti", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "blob:test-foto");
  check("kaldır düğmesi göründü", doc.querySelector(".photo-remove").classList.contains("hidden"), false);
  check("fotoğraf varken alan dokunmaya kapalı", doc.querySelector(".medicine-thumb").disabled, true);
  check("IndexedDB'ye yazıldı", await readStore(), ["foto:m1"]);

  // Yeniden çizimde fotoğraf IndexedDB'den geri gelir
  doc.querySelector(".medicine-check").click();
  await tick();
  check("yeniden çizimden sonra fotoğraf duruyor", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "blob:test-foto");

  // Kaldır
  doc.querySelector(".medicine-title-toggle").click();
  await tick(10);
  doc.querySelector(".photo-remove").click();
  await tick();
  check("silindi mesajı", /Kutu fotoğrafı silindi/.test(app.statusText()), true);
  check("görsel kalktı", doc.querySelector(".medicine-thumb img"), null);
  check("kaldırınca ＋ yer tutucusu geri geldi", doc.querySelector(".medicine-thumb .thumb-plus")?.textContent, "＋");
  check("alan yeniden dokunulabilir", doc.querySelector(".medicine-thumb").disabled, false);
  check("IndexedDB boş", await readStore(), []);
  check("hata kaydı yok", app.errors.length, 0);

  // --- Webde arama: sonuçlardan seçilen fotoğraf ilaca bağlanır ------------
  const calls = [];
  app.window.fetch = async url => {
    calls.push(String(url));
    return { ok: true, status: 200, json: async () => ({ query: { pages: {
      1: { title: "File:Parol kutu.jpg", imageinfo: [{ thumburl: "https://upload.test/parol-kutu.jpg" }] },
      2: { title: "File:Parol structure.svg", imageinfo: [{ thumburl: "https://upload.test/parol.svg" }] }
    } } }) };
  };
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  doc.getElementById("photoQuery").value = "Parol ilaç kutusu";
  doc.getElementById("photoSearch").click();
  await tick();
  check("Commons'a origin=* ile istek", /origin=\*/.test(calls[0] || "") && /gsrnamespace=6/.test(calls[0] || ""), true);
  check("iki sonuç listelendi (svg elendi)", doc.querySelectorAll(".photo-result").length, 1);
  doc.querySelector(".photo-result").click();
  await tick();
  check("seçilen web fotoğrafı görsel alanında", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "https://upload.test/parol-kutu.jpg");
  check("seçim kaydedildi", JSON.parse(app.window.localStorage.getItem(WEB_PHOTO_STORE) || "{}").m1, "https://upload.test/parol-kutu.jpg");
  check("pencere kapandı (seçim sonrası)", doc.getElementById("photoDialog").open, false);

  doc.querySelector(".medicine-check").click();
  await tick();
  check("yeniden çizimde web fotoğrafı korunuyor", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "https://upload.test/parol-kutu.jpg");
  app.close();

  const failed = results.filter(o => !o).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
