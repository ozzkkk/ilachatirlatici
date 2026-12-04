(() => {
"use strict";
const $ = id => document.getElementById(id);
const STORE = "ilac-hatirlatici-v1";
let medicines = [];
let pending = [];
let editingId = null;

try { medicines = JSON.parse(localStorage.getItem(STORE) || "[]"); } catch { medicines = []; }
const save = () => { localStorage.setItem(STORE, JSON.stringify(medicines)); render(); };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()+Math.random()));
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = d => d ? [String(d.getDate()).padStart(2,"0"),String(d.getMonth()+1).padStart(2,"0"),d.getFullYear()].join(".") : "—";
function actualEnd(m) {
  const stock = Number(m.stock), daily = Number(m.dailyUse);
  if (!(stock > 0 && daily > 0)) return null;
  const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()+Math.ceil(stock/daily)-1); return d;
}
function render() {
  const root = $("medicineList"); root.innerHTML = "";
  if (!medicines.length) {
    root.innerHTML = '<p class="status">Henüz ilaç kaydı yok. “İlaç Ekle” menüsünü kullanın.</p>'; return;
  }
  medicines.forEach(m => {
    const row = document.createElement("article"); row.className = "medicine-row";
    const actual = actualEnd(m);
    row.innerHTML = '<div class="row-head"><div style="min-width:0;flex:1"><div class="medicine-title">İlaç Adı　'+esc(m.name)+'</div><div class="medicine-meta">Reçete Tarihi　'+esc(m.prescriptionDate||"—")+'</div><div class="medicine-meta end">Doz Bitiş Tarihi　'+esc(m.prescribedEndDate||"—")+'</div><div class="medicine-meta actual">Fiili Doz Bitiş Tarihi　'+fmt(actual)+'</div></div><button type="button" class="expand" aria-label="İlaç ayrıntıları">⌄</button></div><div class="details hidden"><div><span>Mevcut miktar</span><strong>'+esc(m.stock??0)+'</strong></div><div><span>Günlük kullanım</span><strong>'+esc(m.dailyUse??0)+'</strong></div><div><span>Stok tahmini</span><strong>'+(actual?fmt(actual):"Hesaplanamadı")+'</strong></div><div><span></span><button type="button" class="edit secondary">Düzenle</button></div></div>';
    const details = row.querySelector(".details");
    row.querySelector(".expand").addEventListener("click", () => details.classList.toggle("hidden"));
    row.querySelector(".edit").addEventListener("click", () => openMedicine(m.id));
    root.append(row);
  });
}
function openMedicine(id = null) {
  editingId = id;
  const m = medicines.find(x => x.id === id) || {name:"",prescriptionDate:"",prescribedEndDate:"",stock:0,dailyUse:0};
  const form = $("medicineForm");
  form.elements.name.value = m.name;
  form.elements.prescriptionDate.value = m.prescriptionDate;
  form.elements.prescribedEndDate.value = m.prescribedEndDate;
  form.elements.stock.value = m.stock;
  form.elements.dailyUse.value = m.dailyUse;
  $("dialogTitle").textContent = id ? "İlaç bilgilerini düzenle" : "İlaç ekle";
  $("medicineDialog").showModal();
}
function hideAddMenu() {
  $("addMenu").classList.add("hidden");
  $("addMedicine").setAttribute("aria-expanded","false");
}
$("addMedicine").addEventListener("click", event => {
  event.preventDefault();
  event.stopPropagation();
  const menu = $("addMenu");
  const willOpen = menu.classList.contains("hidden");
  menu.classList.toggle("hidden", !willOpen);
  $("addMedicine").setAttribute("aria-expanded", String(willOpen));
});
$("addMenu").addEventListener("click", event => event.stopPropagation());
document.addEventListener("click", event => {
  if (!event.target.closest(".add-menu-wrap")) hideAddMenu();
});
$("manualAdd").addEventListener("click", () => { hideAddMenu(); openMedicine(); });
$("cancelMedicine").addEventListener("click", () => {
  $("medicineDialog").close(); $("medicineForm").reset(); editingId = null;
});
$("medicineDialog").addEventListener("click", event => {
  if (event.target === $("medicineDialog")) $("medicineDialog").close();
});
$("medicineForm").addEventListener("submit", event => {
  if (event.submitter && event.submitter.value !== "save") return;
  event.preventDefault();
  const form = event.currentTarget;
  const data = {
    name: form.elements.name.value.trim(),
    prescriptionDate: form.elements.prescriptionDate.value.trim(),
    prescribedEndDate: form.elements.prescribedEndDate.value.trim(),
    stock: Number(form.elements.stock.value),
    dailyUse: Number(form.elements.dailyUse.value)
  };
  if (!data.name) { form.elements.name.focus(); return; }
  if (editingId) medicines = medicines.map(m => m.id === editingId ? {...m,...data} : m);
  else medicines.push({id:uid(),...data});
  save(); $("medicineDialog").close(); form.reset(); editingId = null;
});
function extractRows(text) {
  const lines = text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const records=[]; let current=null;
  const datePattern=/\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/g;
  for (const line of lines) {
    if (/İlaç\s*Adı/i.test(line)) {
      if (current) records.push(current);
      current={name:line.replace(/.*?İlaç\s*Adı\s*/i,"").trim(),prescriptionDate:"",prescribedEndDate:""};
    }
    const dates=line.match(datePattern)||[];
    if (/Reçete\s*Tarihi/i.test(line) && dates.length) {
      current ||= {name:"",prescriptionDate:"",prescribedEndDate:""}; current.prescriptionDate=dates[0];
    } else if (/Doz\s*Bitiş\s*Tarihi/i.test(line) && dates.length) {
      current ||= {name:"",prescriptionDate:"",prescribedEndDate:""}; current.prescribedEndDate=dates[0];
    }
  }
  if (current) records.push(current);
  return records.filter(r=>r.name || r.prescriptionDate || r.prescribedEndDate);
}
function showReview() {
  $("review").classList.remove("hidden"); $("ocrCount").textContent=pending.length+" kayıt"; $("reviewRows").innerHTML="";
  pending.forEach((m,i)=>{
    const item=document.createElement("div"); item.className="ocr-row";
    item.innerHTML='<label>İlaç adı<input data-i="'+i+'" data-k="name" value="'+esc(m.name)+'"></label><label>Reçete tarihi<input data-i="'+i+'" data-k="prescriptionDate" value="'+esc(m.prescriptionDate)+'" placeholder="GG.AA.YYYY"></label><label>Doz bitiş tarihi<input data-i="'+i+'" data-k="prescribedEndDate" value="'+esc(m.prescribedEndDate)+'" placeholder="GG.AA.YYYY"></label>';
    $("reviewRows").append(item);
  });
}
$("reviewRows").addEventListener("input",event=>{
  const el=event.target; if(el.dataset.i!==undefined) pending[Number(el.dataset.i)][el.dataset.k]=el.value;
});
$("cancelReview").addEventListener("click",()=>{$("review").classList.add("hidden");pending=[];});
$("saveReview").addEventListener("click",()=>{
  const valid=pending.filter(m=>m.name.trim());
  if(!valid.length){$("status").textContent="Kaydetmek için en az bir ilaç adı gerekli.";return;}
  valid.forEach(m=>medicines.push({id:uid(),name:m.name.trim(),prescriptionDate:m.prescriptionDate.trim(),prescribedEndDate:m.prescribedEndDate.trim(),stock:0,dailyUse:0}));
  save(); pending=[]; $("review").classList.add("hidden"); $("status").textContent=valid.length+" ilaç kaydedildi.";
});
async function recognizeImage(file) {
  $("status").textContent="Görsel okunuyor…";
  if (!window.Tesseract) {$("status").textContent="OCR motoru yüklenemedi. İnternet bağlantısını kontrol edin.";return;}
  let worker;
  try {
    worker=await Tesseract.createWorker("tur+eng",1,{logger:m=>{if(m.status==="recognizing text")$("status").textContent="Metin okunuyor: %"+Math.round((m.progress||0)*100);}});
    const result=await worker.recognize(file); pending=extractRows(result.data.text);
    if(!pending.length){$("status").textContent="İlaç satırları bulunamadı. Daha net bir görsel deneyin.";return;}
    showReview(); $("status").textContent="OCR tamamlandı. "+pending.length+" olası kayıt bulundu.";
  } catch(error) {$("status").textContent="OCR hatası: "+(error.message||error);}
  finally {if(worker) await worker.terminate();}
}
$("fileInput").addEventListener("change",async event=>{
  hideAddMenu(); const file=event.target.files[0]; if(!file)return;
  if(file.type==="application/pdf") {$("status").textContent="PDF OCR henüz etkin değil. PDF sayfasını JPG/PNG olarak dışa aktarıp yükleyin.";event.target.value="";return;}
  await recognizeImage(file); event.target.value="";
});
$("pasteImage").addEventListener("click",async()=>{
  hideAddMenu();
  try {
    const items=await navigator.clipboard.read();
    for(const item of items){const type=item.types.find(t=>t.startsWith("image/"));if(type){await recognizeImage(await item.getType(type));return;}}
    $("status").textContent="Panoda görsel bulunamadı.";
  } catch(error) {$("status").textContent="Pano erişimi için tarayıcı izni gerekir.";}
});
if ("serviceWorker" in navigator) {
  window.addEventListener("load",async()=>{
    try {const registration=await navigator.serviceWorker.register("./sw.js?v=3",{updateViaCache:"none"});await registration.update();}
    catch(error){console.warn("Service Worker güncellenemedi",error);}
  });
}
render();
})();