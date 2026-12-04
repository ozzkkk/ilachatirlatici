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
function normalizeOcrText(value) {
  return String(value||"").normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/ı/g,"i").toUpperCase().replace(/[^A-Z0-9./-]+/g," ").trim();
}
function findMedicineAnchors(data, imageWidth) {
  const words = data.words || [];
  const anchors = [];
  for (let i=0;i<words.length;i++) {
    const current=words[i], next=words[i+1];
    if (!current || !next) continue;
    const a=normalizeOcrText(current.text), b=normalizeOcrText(next.text);
    const sameLine=Math.abs((current.bbox?.y0||0)-(next.bbox?.y0||0))<Math.max(18,(current.bbox?.y1-current.bbox?.y0||18));
    if (a==="ILAC" && b==="ADI" && (current.bbox?.x0||0)<imageWidth*0.25 && sameLine) {
      anchors.push(Math.max(0,current.bbox.y0-14));
    }
  }
  return [...new Set(anchors)].sort((a,b)=>a-b);
}
function parseMedicineCrop(text) {
  const lines=String(text||"").split(/\\r?\\n/).map(s=>s.trim()).filter(Boolean);
  const joined=lines.join(" ");
  const normalized=normalizeOcrText(joined);
  const nameMatch=joined.match(/İ?la[cç]?\\s+Ad[ıi]\\s+(.+?)(?=\\s+Re[cç]ete\\s+Tarihi|$)/i);
  let name=nameMatch?nameMatch[1].replace(/[vV][vV]$/,"").trim():"";
  if (!name) {
    const header=lines.find(line=>/ILAC\\s+ADI/.test(normalizeOcrText(line)));
    if(header) name=header.replace(/^.*?ILAC\\s+ADI\\s*/i,"").trim();
  }
  const datePattern=/\\b\\d{1,2}[./-]\\d{1,2}[./-]\\d{4}\\b/g;
  let prescriptionDate="",prescribedEndDate="";
  for(const line of lines){
    const n=normalizeOcrText(line), dates=line.match(datePattern)||[];
    if(n.includes("RECETE") && n.includes("TARIHI") && dates.length) prescriptionDate=dates[0].replace(/[/-]/g,".");
    else if(n.includes("DOZ") && n.includes("BITIS") && n.includes("TARIHI") && dates.length) prescribedEndDate=dates[0].replace(/[/-]/g,".");
  }
  if(!name && !prescriptionDate && !prescribedEndDate) return null;
  return {name:name.replace(/\\s+/g," ").trim(),prescriptionDate,prescribedEndDate};
}
function showReview() {
  $("review").classList.remove("hidden");
  $("ocrCount").textContent=pending.length+" kayıt";
  $("reviewRows").innerHTML="";
  pending.forEach((m,i)=>{
    const item=document.createElement("div"); item.className="ocr-row";
    const missing=[];
    if(!m.name) missing.push("ilaç adı");
    if(!m.prescriptionDate) missing.push("reçete tarihi");
    if(!m.prescribedEndDate) missing.push("doz bitiş tarihi");
    item.innerHTML='<label>İlaç adı<input data-i="'+i+'" data-k="name" value="'+esc(m.name)+'"></label><label>Reçete tarihi<input data-i="'+i+'" data-k="prescriptionDate" value="'+esc(m.prescriptionDate)+'" placeholder="GG.AA.YYYY"></label><label>Doz bitiş tarihi<input data-i="'+i+'" data-k="prescribedEndDate" value="'+esc(m.prescribedEndDate)+'" placeholder="GG.AA.YYYY"></label>'+(missing.length?'<p class="hint ocr-warning">Kontrol gerekli: '+esc(missing.join(", "))+' okunamadı. Bu satırı kaydetmeden önce doğrulayın.</p>':"");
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
  $("status").textContent="Görsel hazırlanıyor; ilaç satırları ayrı ayrı incelenecek…";
  if (!window.Tesseract) {$("status").textContent="OCR motoru yüklenemedi. İnternet bağlantısını kontrol edin.";return;}
  let worker,objectUrl;
  try {
    // Tesseract.js tarayıcı sürümüne File/Blob veya ImageBitmap yerine
    // HTMLCanvasElement veriyoruz; bu, 'Error attempting to read image' hatasını önler.
    objectUrl=URL.createObjectURL(file);
    const image=new Image();
    image.decoding="async";
    await new Promise((resolve,reject)=>{
      image.onload=resolve;
      image.onerror=()=>reject(new Error("Görsel tarayıcıda açılamadı. PNG veya JPG olarak tekrar deneyin."));
      image.src=objectUrl;
    });
    const sourceCanvas=document.createElement("canvas");
    sourceCanvas.width=image.naturalWidth;
    sourceCanvas.height=image.naturalHeight;
    const sourceCtx=sourceCanvas.getContext("2d",{willReadFrequently:true});
    if(!sourceCtx) throw new Error("Görsel işleme alanı oluşturulamadı.");
    sourceCtx.drawImage(image,0,0);
    worker=await Tesseract.createWorker("tur+eng",1,{logger:m=>{
      if(m.status==="recognizing text") $("status").textContent="Görsel taranıyor: %"+Math.round((m.progress||0)*100);
    }});
    await worker.setParameters({tessedit_pageseg_mode:"6"});
    const full=await worker.recognize(sourceCanvas);
    const anchors=findMedicineAnchors(full.data,sourceCanvas.width);
    if(!anchors.length) {
      $("status").textContent="Görsel okunabildi ancak 'İlaç Adı' satır başlıkları bulunamadı. Daha net ve tam ekran görüntüsü deneyin.";
      return;
    }
    pending=[];
    for(let i=0;i<anchors.length;i++) {
      const top=Math.max(0,anchors[i]);
      const bottom=i+1<anchors.length?Math.max(top+40,anchors[i+1]-8):sourceCanvas.height;
      const cropCanvas=document.createElement("canvas");
      cropCanvas.width=sourceCanvas.width*2;
      cropCanvas.height=Math.max(1,(bottom-top)*2);
      const cropCtx=cropCanvas.getContext("2d");
      if(!cropCtx) throw new Error("Satır kırpma alanı oluşturulamadı.");
      cropCtx.imageSmoothingEnabled=true;
      cropCtx.imageSmoothingQuality="high";
      cropCtx.drawImage(sourceCanvas,0,top,sourceCanvas.width,bottom-top,0,0,cropCanvas.width,cropCanvas.height);
      const rowResult=await worker.recognize(cropCanvas);
      const parsed=parseMedicineCrop(rowResult.data.text);
      if(parsed) pending.push(parsed);
      $("status").textContent="İlaç satırları okunuyor: "+(i+1)+"/"+anchors.length;
    }
    if(!pending.length) {
      $("status").textContent=anchors.length+" ilaç başlığı bulundu ancak satır bilgileri çözümlenemedi. Daha net bir görsel deneyin.";
      return;
    }
    showReview();
    const incomplete=pending.filter(m=>!m.name||!m.prescriptionDate||!m.prescribedEndDate).length;
    $("status").textContent=anchors.length+" ilaç satırı bulundu; "+pending.length+" kayıt hazır."+(incomplete?" "+incomplete+" kayıtta eksik alan var, lütfen kontrol edin.":"");
  } catch(error) {
    console.error("OCR image processing failed:",error);
    $("status").textContent="OCR hatası: "+(error.message||error);
  } finally {
    if(worker) await worker.terminate();
    if(objectUrl) URL.revokeObjectURL(objectUrl);
  }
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
    try {const registration=await navigator.serviceWorker.register("./sw.js?v=5",{updateViaCache:"none"});await registration.update();}
    catch(error){console.warn("Service Worker güncellenemedi",error);}
  });
}
render();
})();