// İlaç Fotoğrafı penceresi: "Ekle" menüsü (kameradan/galeriden/dosyalardan), IndexedDB'ye yazma,
// yeniden çizimde geri gelme, kaldırma ve webde arama (Commons → Openverse yedeği).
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

// Menüdeki düğmeye basınca hangi dosya girişinin tetiklendiğini izler.
const watchClick = (app, id) => {
  let count = 0;
  app.document.getElementById(id).addEventListener("click", () => { count += 1; });
  return () => count;
};

const chooseFile = async (app, inputId, name = "kutu.png", type = "image/png") => {
  const input = app.document.getElementById(inputId);
  const file = new app.window.File([new Uint8Array([137, 80, 78, 71])], name, { type });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new app.window.Event("change"));
  await tick();
};

(async () => {
  const app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine({ name: "PROGRAF 1 MG 50 KAPSUL", dailyUse: 2 })],
    storage: { "ilac-takip-settings-v1": { webImages: false } },
    stub: idbStub
  });
  await tick();
  const doc = app.document;
  const $ = id => doc.getElementById(id);
  check("başta fotoğraf yok", doc.querySelector(".medicine-thumb img"), null);
  check("kaldır düğmesi gizli", $("photoRemove").classList.contains("hidden"), true);

  // --- 1) Görsel alanına dokun → İlaç Fotoğrafı penceresi ------------------
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  check("fotoğraf penceresi açıldı", $("photoDialog").open, true);
  check("pencere adı İlaç Fotoğrafı", $("photoTitle").textContent, "İlaç Fotoğrafı");
  check("arama metni marka adıyla doldu", $("photoQuery").value, "PROGRAF");
  check("telefondan seç etiketi kalktı", doc.querySelector(".file-button"), null);

  // --- 2) "Ekle" menüsü: kameradan / galeriden / dosyalardan ---------------
  check("ekle menüsü başta kapalı", $("photoAddMenu").classList.contains("hidden"), true);
  check("ekle düğmesi metni", $("photoAdd").textContent.replace(/\s+/g, " ").trim(), "Ekle ▾");
  $("photoAdd").click();
  check("ekle menüsü açıldı", $("photoAddMenu").classList.contains("hidden"), false);
  check("ekle menüsü öğeleri", [...$("photoAddMenu").querySelectorAll("button")].map(b => b.textContent), ["Kameradan çek", "Galeriden seç", "Dosyalardan seç"]);
  check("kamera girişi arka kamerayı ister", [$("photoCamera").getAttribute("capture"), $("photoCamera").getAttribute("accept")], ["environment", "image/*"]);
  check("galeri girişi resim kabul eder", $("photoFile").getAttribute("accept"), "image/*");
  check("dosya girişi her dosyayı kabul eder (sonra doğrulanır)", $("photoFiles").getAttribute("accept"), null);

  const cameraClicks = watchClick(app, "photoCamera");
  const galleryClicks = watchClick(app, "photoFile");
  const filesClicks = watchClick(app, "photoFiles");
  $("photoFromCamera").click();
  check("kameradan çek kamerayı açar", cameraClicks(), 1);
  check("menü seçimden sonra kapandı", $("photoAddMenu").classList.contains("hidden"), true);
  $("photoAdd").click();
  $("photoFromFiles").click();
  check("dosyalardan seç dosya girişini açar", filesClicks(), 1);
  $("photoAdd").click();
  $("photoFromGallery").click();
  check("galeriden seç galeri girişini açar", galleryClicks(), 1);

  // --- 3) Galeriden seçilen fotoğraf kaydedilir ---------------------------
  await chooseFile(app, "photoFile");
  check("fotoğraf kaydedildi mesajı", /İlaç fotoğrafı bu cihaza kaydedildi/.test(app.statusText()), true);
  check("pencere kapandı", $("photoDialog").open, false);
  check("görsel yerleşti", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "blob:test-foto");
  check("IndexedDB'ye yazıldı", await readStore(), ["foto:m1"]);
  check("fotoğraf varken alan yine dokunulabilir", doc.querySelector(".medicine-thumb").disabled, false);

  // Yeniden çizimde fotoğraf IndexedDB'den geri gelir
  doc.querySelector(".medicine-check").click();
  await tick();
  check("yeniden çizimden sonra fotoğraf duruyor", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "blob:test-foto");

  // --- 4) Fotoğrafı değiştir / kaldır ------------------------------------
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  check("fotoğraflı alana dokununca pencere açıldı", $("photoDialog").open, true);
  check("kaldır düğmesi göründü", $("photoRemove").classList.contains("hidden"), false);
  $("photoRemove").click();
  await tick();
  check("silindi mesajı", /İlaç fotoğrafı kaldırıldı/.test(app.statusText()), true);
  check("kaldır düğmesi yine gizli", $("photoRemove").classList.contains("hidden"), true);
  check("görsel kalktı", doc.querySelector(".medicine-thumb img"), null);
  check("kaldırınca ＋ yer tutucusu geri geldi", doc.querySelector(".medicine-thumb .thumb-plus")?.textContent, "＋");
  check("IndexedDB boş", await readStore(), []);
  $("photoDialog").close();
  check("hata kaydı yok", app.errors.length, 0);

  // --- 5) Webde arama: marka sorgusu + sonuçların tekilleştirilmesi -------
  const calls = [];
  let commonsCalls = 0;
  app.window.fetch = async url => {
    calls.push(String(url));
    if (!String(url).includes("commons.wikimedia.org")) return { ok: true, status: 200, json: async () => ({ results: [] }) };
    commonsCalls += 1;
    // İlk sorgu boş döner, sonrakiler aynı dosyayı verir (yinelenen sonuç elenmeli).
    if (commonsCalls === 1) return { ok: true, status: 200, json: async () => ({ query: { pages: {} } }) };
    return { ok: true, status: 200, json: async () => ({ query: { pages: {
      1: { title: "File:Prograf kutu.jpg", imageinfo: [{ thumburl: "https://upload.test/prograf-kutu.jpg" }] },
      2: { title: "File:Prograf structure.svg", imageinfo: [{ thumburl: "https://upload.test/prograf.svg" }] }
    } } }) };
  };
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  $("photoSearch").click();
  await tick(200);
  check("ilk sorgu boş, sonraki sorgu denendi", commonsCalls >= 2, true);
  const commonsCall = calls.find(url => url.includes("commons.wikimedia.org")) || "";
  check("önce Wikipedia madde görseli soruldu", calls[0].includes("tr.wikipedia.org"), true);
  check("Commons'a origin=* ve dosya ad alanı", /origin=\*/.test(commonsCall) && /gsrnamespace=6/.test(commonsCall), true);
  check("svg elendi, tek sonuç listelendi", doc.querySelectorAll(".photo-result").length, 1);
  check("sonuç sayısı ve sorgu gösterildi", /1 kutu fotoğrafı/.test($("photoStatus").textContent) && /«/.test($("photoStatus").textContent), true);

  doc.querySelector(".photo-result").click();
  await tick();
  check("seçilen web fotoğrafı görsel alanında", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "https://upload.test/prograf-kutu.jpg");
  check("seçim kaydedildi", JSON.parse(app.window.localStorage.getItem(WEB_PHOTO_STORE) || "{}").m1, "https://upload.test/prograf-kutu.jpg");
  check("pencere kapandı (seçim sonrası)", $("photoDialog").open, false);

  doc.querySelector(".medicine-check").click();
  await tick();
  check("yeniden çizimde web fotoğrafı korunuyor", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "https://upload.test/prograf-kutu.jpg");

  // --- 5b) İlgisiz sonuçlar (eski gazete/kitap sayfaları) elenir ----------
  app.window.fetch = async url => {
    const link = String(url);
    if (link.includes("commons.wikimedia.org")) {
      return { ok: true, status: 200, json: async () => ({ query: { pages: {
        1: { title: "File:Brelauer Zeitung 1896 seite 4.jpg", imageinfo: [{ thumburl: "https://upload.test/zeitung-1896.jpg" }] },
        2: { title: "File:Pantpas 40 mg kutu.jpg", imageinfo: [{ thumburl: "https://upload.test/pantpas-kutu.jpg" }] }
      } } }) };
    }
    return { ok: true, status: 200, json: async () => ({ query: { pages: {} }, results: [] }) };
  };
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  $("photoQuery").value = "PANTPAS";
  $("photoSearch").click();
  await tick(200);
  check("ilgisiz görsel elendi, kutu fotoğrafı listelendi", doc.querySelectorAll(".photo-result").length, 1);
  check("kutu fotoğrafı gösterildi", doc.querySelector(".photo-result img").getAttribute("src"), "https://upload.test/pantpas-kutu.jpg");
  check("elenen sonuç sayısı bildirildi", /ilgisiz sonuç elendi/.test($("photoStatus").textContent), true);

  // --- 5c) Commons/Openverse boşsa arama motoru görselleri denenir --------
  const ddgCalls = [];
  app.window.fetch = async url => {
    const link = String(url);
    ddgCalls.push(link);
    if (link.includes("commons.wikimedia.org")) return { ok: true, status: 200, json: async () => ({ query: { pages: {} } }) };
    if (link.includes("api.openverse.org")) return { ok: true, status: 200, json: async () => ({ results: [] }) };
    if (decodeURIComponent(link).includes("duckduckgo.com/i.js")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ results: [
        { title: "Brelauer Zeitung 1896 Seite 4", thumbnail: "https://ddg.test/zeitung-1896.jpg" },
        { title: "PANTPAS 40 mg enterik kaplı tablet kutu", thumbnail: "https://ddg.test/pantpas-kutu.jpg" }
      ] }) };
    }
    if (decodeURIComponent(link).includes("duckduckgo.com/?q=")) return { ok: true, status: 200, text: async () => '<a class="btn" vqd="4-99887766" href="#">Görseller</a>' };
    return { ok: true, status: 200, json: async () => ({}) };
  };
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  $("photoQuery").value = "PANTPAS";
  $("photoSearch").click();
  await tick(250);
  check("CORS köprüsü kullanıldı", ddgCalls.some(url => /allorigins\.win|api\.codetabs\.com/.test(url)), true);
  check("vqd ile görsel araması yapıldı", ddgCalls.some(url => decodeURIComponent(url).includes("vqd=4-99887766")), true);
  check("arama motorundan yalnızca ilaç kutusu listelendi", doc.querySelectorAll(".photo-result").length, 1);
  check("kutu fotoğrafı adresi", doc.querySelector(".photo-result img").getAttribute("src"), "https://ddg.test/pantpas-kutu.jpg");
  check("kaynak etiketi", doc.querySelector(".photo-result").title.includes("DuckDuckGo"), true);

  // --- 6) Commons boşsa Openverse denenir --------------------------------
  const openverseCalls = [];
  app.window.fetch = async url => {
    const link = String(url);
    if (link.includes("commons.wikimedia.org")) return { ok: true, status: 200, json: async () => ({ query: { pages: {} } }) };
    if (link.includes("api.openverse.org")) {
      openverseCalls.push(link);
      return { ok: true, status: 200, json: async () => ({ results: [
        { title: "Prograf box", thumbnail: "https://openverse.test/prograf-1.jpg", url: "https://openverse.test/prograf-1-full.jpg" },
        { title: "Prograf package", thumbnail: "https://openverse.test/prograf-2.jpg", url: "https://openverse.test/prograf-2-full.jpg" }
      ] }) };
    }
    return { ok: true, status: 200, json: async () => ({ results: [] }) };
  };
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  $("photoSearch").click();
  await tick(200);
  check("Openverse'ye soruldu", openverseCalls.length >= 1 && /api\.openverse\.org\/v1\/images\/\?q=/.test(openverseCalls[0] || ""), true);
  check("Openverse sonuçları listelendi", doc.querySelectorAll(".photo-result").length, 2);
  check("Openverse küçük görseli kullanıldı", doc.querySelector(".photo-result img").getAttribute("src"), "https://openverse.test/prograf-1.jpg");

  // --- 7) Hiç sonuç yoksa yol gösterilir --------------------------------
  app.window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ query: { pages: {} }, results: [] }) });
  $("photoSearch").click();
  await tick(200);
  check("sonuç yok mesajı", /Webde sonuç bulunamadı/.test($("photoStatus").textContent), true);
  check("sonuç yok: liste boş", doc.querySelectorAll(".photo-result").length, 0);

  // --- 7b) Bing görselleri: CORS köprüsü + m="{...}" çözümlemesi ---------
  const bingCalls = [];
  const bingHtml = '<a class="iusc" m="{&quot;murl&quot;:&quot;https://cdn.test/pantpas-kutu.jpg&quot;,'
    + '&quot;turl&quot;:&quot;https://tse.test/pantpas-kutu.jpg&quot;,&quot;t&quot;:&quot;PANTPAS 40 mg kutu&quot;}"></a>'
    + '<a class="iusc" m="{&quot;murl&quot;:&quot;https://cdn.test/gazete.jpg&quot;,'
    + '&quot;turl&quot;:&quot;https://tse.test/gazete.jpg&quot;,&quot;t&quot;:&quot;1896 gazete sayfası&quot;}"></a>';
  app.window.fetch = async url => {
    const link = decodeURIComponent(String(url));
    if (link.includes("commons.wikimedia.org")) return { ok: true, status: 200, json: async () => ({ query: { pages: {} } }) };
    if (link.includes("bing.com/images/search")) {
      bingCalls.push(link);
      return { ok: true, status: 200, text: async () => bingHtml };
    }
    return { ok: true, status: 200, json: async () => ({ results: [] }) };
  };
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  $("photoQuery").value = "PANTPAS";
  $("photoSearch").click();
  await tick(250);
  check("Bing'e CORS köprüsüyle soruldu", bingCalls.length >= 1 && /^https:\/\/api\.(codetabs\.com|allorigins\.win|cors\.lol)/.test(bingCalls[0]), true);
  check("Türkçe kutu sorgusu kullanıldı", bingCalls.some(link => /ilaç kutusu|ila%C3%A7%20kutusu/.test(link)), true);
  check("Bing küçük görseli listelendi", doc.querySelectorAll(".photo-result").length, 1);
  check("Bing görsel adresi", doc.querySelector(".photo-result img").getAttribute("src"), "https://tse.test/pantpas-kutu.jpg");
  check("kaynak etiketi Bing", doc.querySelector(".photo-result").title.includes("Bing"), true);

  // --- 7c) Süzgeç hiçbir şeyi beğenmezse "süzgeci atla" sunulur ----------
  app.window.fetch = async url => {
    const link = decodeURIComponent(String(url));
    if (link.includes("commons.wikimedia.org")) return { ok: true, status: 200, json: async () => ({ query: { pages: {
      1: { title: "File:Headache pills on table.jpg", imageinfo: [{ thumburl: "https://upload.test/pills.jpg" }] }
    } } }) };
    return { ok: true, status: 200, json: async () => ({ query: { pages: {} }, results: [] }) };
  };
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  $("photoQuery").value = "PANTPAS";
  $("photoSearch").click();
  await tick(250);
  check("süzgeç sonucu eledi", doc.querySelectorAll(".photo-result").length, 0);
  check("süzgeci atla düğmesi çıktı", [$("photoForce").classList.contains("hidden"), $("photoForce").textContent], [false, "Süzgeci atla · 1 sonucu göster"]);
  $("photoForce").click();
  await tick(20);
  check("ham sonuç gösterildi", doc.querySelector(".photo-result img").getAttribute("src"), "https://upload.test/pills.jpg");
  check("düğme tekrar gizlendi", $("photoForce").classList.contains("hidden"), true);

  // --- 7d) Bağlantıdan ekleme -------------------------------------------
  doc.querySelector(".medicine-thumb").click();
  await tick(10);
  check("arama bağlantısı markayı taşır", /tbm=isch&q=PROGRAF/.test($("photoOpenSearch").getAttribute("href")), true);
  $("photoQuery").value = "PANTPAS kutu";
  $("photoQuery").dispatchEvent(new app.window.Event("input", { bubbles: true }));
  check("bağlantı yazarken güncellenir", /tbm=isch&q=PANTPAS%20kutu/.test($("photoOpenSearch").getAttribute("href")), true);
  $("photoUrl").value = "kutu.png";
  $("photoUrlAdd").click();
  check("geçersiz bağlantı reddedildi", [/http:\/\/ veya https:\/\//.test($("photoStatus").textContent), $("photoDialog").open], [true, true]);
  $("photoUrl").value = "https://cdn.test/dis-ticaret/pantpas.png";
  $("photoUrlAdd").click();
  await tick();
  check("bağlantıdan eklenen fotoğraf kaydedildi", JSON.parse(app.window.localStorage.getItem(WEB_PHOTO_STORE) || "{}").m1, "https://cdn.test/dis-ticaret/pantpas.png");
  check("bağlantı sonrası pencere kapandı", $("photoDialog").open, false);
  check("bağlantı sonrası alan doldu", doc.querySelector(".medicine-thumb img")?.getAttribute("src"), "https://cdn.test/dis-ticaret/pantpas.png");

  // --- 8) Resim olmayan dosya reddedilir -------------------------------
  await chooseFile(app, "photoFiles", "belge.pdf", "application/pdf");
  check("resim olmayan dosya reddedildi", /Yalnızca resim dosyası/.test($("photoStatus").textContent), true);
  $("photoDialog").close();
  app.close();

  const failed = results.filter(o => !o).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
