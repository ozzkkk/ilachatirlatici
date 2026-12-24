// Cihazdan eklenen kutu fotoğrafı: IndexedDB'ye yazma, yeniden çizimde geri gelme, kaldırma.
// Gerçek bir IndexedDB uygulaması (fake-indexeddb) ile jsdom içinde çalışır.
//
//   npm install && node test/photo.test.cjs
const { createApp, medicine } = require("./boot.cjs");
const { indexedDB } = require("fake-indexeddb");
const results = [];
const check = (l, a, e) => { const ok = JSON.stringify(a) === JSON.stringify(e); results.push(ok); console.log((ok?"PASS  ":"FAIL  ")+l+" → "+JSON.stringify(a)+(ok?"":" (beklenen "+JSON.stringify(e)+")")); };
const tick = (ms=60) => new Promise(r => setTimeout(r, ms));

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
    const tx = db.transaction("foto","readonly");
    const get = tx.objectStore("foto").getAllKeys();
    get.onsuccess = () => { const keys = get.result; db.close(); res(keys); };
  };
});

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

  doc.querySelector(".medicine-title-toggle").click();
  await tick(10);
  const input = doc.querySelector(".medicine-photo-input");
  const file = new app.window.File([new Uint8Array([137,80,78,71])], "kutu.png", { type: "image/png" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new app.window.Event("change"));
  await tick();
  check("fotoğraf kaydedildi mesajı", /kutu fotoğrafı bu cihaza kaydedildi/.test(app.statusText()), true);
  check("görsel yerleşti", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "blob:test-foto");
  check("kaldır düğmesi göründü", doc.querySelector(".photo-remove").classList.contains("hidden"), false);
  check("fotoğraf varken alan dokunmaya kapalı", doc.querySelector(".medicine-thumb").disabled, true);
  check("fotoğraf varken \"+\" yer tutucusu yok", doc.querySelector(".medicine-thumb .thumb-plus"), null);
  check("IndexedDB'ye yazıldı", await readStore(), ["foto:m1"]);

  // Yeniden çizimde (onay kutusuna tıklama) fotoğraf IndexedDB'den geri gelir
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
  check("kaldırınca \"+\" yer tutucusu geri geldi", doc.querySelector(".medicine-thumb .thumb-plus")?.textContent, "＋");
  check("alan yeniden dokunulabilir", doc.querySelector(".medicine-thumb").disabled, false);
  check("IndexedDB boş", await readStore(), []);
  check("hata kaydı yok", app.errors.length, 0);
  app.close();
  const failed = results.filter(o => !o).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
