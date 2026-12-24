// Prospektüs okuyucusu: Wikipedia özeti, önbellek, hata/kapalı durumlar, PDF eklentisi görünürlüğü.
//
//   npm install && node test/prospektus.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const tick = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));
const SETTINGS_STORE = "ilac-takip-settings-v1";
const CACHE_STORE = "ilac-takip-prospektus-cache-v1";

const EXTRACT = [
  "== Endikasyon == ",
  "Hafif ve orta şiddetli ağrıların tedavisinde kullanılır.",
  "",
  "== Yan etkiler == ",
  "Nadiren karaciğer enzimlerinde yükselme görülebilir."
].join("\n");

function wikiStub(calls, { extract = EXTRACT, fail = false } = {}) {
  return window => {
    window.console.warn = () => {};
    window.fetch = async url => {
      calls.urls.push(String(url));
      if (fail) throw new Error("ağ hatası");
      return {
        ok: true,
        json: async () => ({ query: { pages: { 1: { title: "Parasetamol", extract } } } })
      };
    };
  };
}

// İlaç görseli istekleri testi bulandırmasın: yalnızca prospektüs özeti çağrıları sayılır.
const extractCalls = calls => calls.urls.filter(url => /prop=extracts/.test(url));
const OFF_IMAGES = { "ilac-takip-settings-v1": { webImages: false } };

const openProspektus = async app => {
  app.document.querySelector(".medicine-row .prospektus").click();
  await tick();
};

(async () => {
  // --- 1) Özet çekilir ve okuyucuda gösterilir ------------------------------
  const calls = { urls: [] };
  let app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: "Parol 500 mg" })],
    storage: OFF_IMAGES,
    stub: wikiStub(calls)
  });
  await tick();
  check("satırda prospektüs düğmesi var", Boolean(app.document.querySelector(".medicine-row .prospektus")), true);
  await openProspektus(app);
  check("pencere açıldı", app.document.getElementById("prospektusDialog").open, true);
  check("başlıkta ilaç adı", /Parol 500 mg/.test(app.document.getElementById("prospektusTitle").textContent), true);
  check("etken madde ile arandı", /gsrsearch=Parasetamol/.test(extractCalls(calls)[0] || ""), true);
  check("özet isteği extract içeriyor", extractCalls(calls).length, 1);
  check("yükleniyor göstergesi kapandı", app.document.getElementById("prospektusLoading").classList.contains("hidden"), true);
  const headings = [...app.document.querySelectorAll("#prospektusText h3")].map(h => h.textContent);
  check("başlıklar ayrıştırıldı", headings, ["Endikasyon", "Yan etkiler"]);
  check("metin göründü", /Hafif ve orta şiddetli ağrıların/.test(app.document.getElementById("prospektusText").textContent), true);
  check("kaynak bilgisi", /Wikipedia özeti/.test(app.document.getElementById("prospektusSource").textContent), true);
  check("uyarı metni var", /hekiminize veya eczacınıza/.test(app.document.getElementById("prospektusMedicine").textContent), true);
  check("önbelleğe yazıldı", Boolean(JSON.parse(app.window.localStorage.getItem(CACHE_STORE) || "{}")["parol 500 mg"]), true);

  // --- 2) İkinci açılışta ağa çıkılmaz -------------------------------------
  app.document.getElementById("closeProspektus").click();
  check("kapat düğmesi çalışıyor", app.document.getElementById("prospektusDialog").open, false);
  const cachedCalls = { urls: [] };
  const carry = { [CACHE_STORE]: JSON.parse(app.window.localStorage.getItem(CACHE_STORE) || "{}") };
  app.close();
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine({ name: "Parol 500 mg" })], storage: { ...OFF_IMAGES, ...carry }, stub: wikiStub(cachedCalls) });
  await tick();
  await openProspektus(app);
  check("önbellekten geldi, istek yok", extractCalls(cachedCalls).length, 0);
  check("önbellekteki metin gösterildi", /Nadiren karaciğer enzimlerinde/.test(app.document.getElementById("prospektusText").textContent), true);
  app.close();

  // --- 3) Ağ hatasında bilgilendirme ---------------------------------------
  const failCalls = { urls: [] };
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], storage: OFF_IMAGES, stub: wikiStub(failCalls, { fail: true }) });
  await tick();
  await openProspektus(app);
  check("hata: yükleniyor kapandı", app.document.getElementById("prospektusLoading").classList.contains("hidden"), true);
  check("hata: yönlendirme metni", /Resmî kullanma talimatını/.test(app.document.getElementById("prospektusText").textContent), true);
  check("hata: resmî kaynak düğmesi ilaç adını taşıyor", app.document.getElementById("prospektusOfficial").dataset.query, "Parol 500 mg");
  check("hata: çalışma hatasız", app.errors.length, 0);
  app.close();

  // --- 4) Ayar kapalıyken istek yok ----------------------------------------
  const offCalls = { urls: [] };
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    storage: { [SETTINGS_STORE]: { webImages: false, webProspectus: false } },
    stub: wikiStub(offCalls)
  });
  await tick();
  await openProspektus(app);
  check("kapalı: istek yok", extractCalls(offCalls).length, 0);
  check("kapalı: bilgilendirme metni", /ayarlardan kapalı/.test(app.document.getElementById("prospektusText").textContent), true);
  app.close();

  // --- 5) Uzun metin kısaltılır -------------------------------------------
  const longExtract = "A".repeat(30000);
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    storage: OFF_IMAGES,
    stub: wikiStub({ urls: [] }, { extract: longExtract })
  });
  await tick();
  await openProspektus(app);
  const stored = JSON.parse(app.window.localStorage.getItem(CACHE_STORE))["parol 500 mg"];
  check("önbellekteki metin 12000 karakteri aşmaz", stored.text.length <= 12000, true);
  check("kısaltma uyarısı gösterildi", /Özet kısaltıldı/.test(app.document.getElementById("prospektusText").textContent), true);
  app.close();

  // --- 6) PDF eklentisi yalnızca dosya deposu olan ortamda ------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], storage: { [SETTINGS_STORE]: { webImages: false, webProspectus: false } } });
  await tick();
  const fileLabel = app.document.getElementById("prospektusFile").closest("label");
  check("jsdom (IndexedDB yok): PDF düğmesi gizli", fileLabel.classList.contains("hidden"), true);
  check("PDF kaldır düğmesi gizli", app.document.getElementById("prospektusRemove").classList.contains("hidden"), true);
  app.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
