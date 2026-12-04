(() => {
const $=id=>document.getElementById(id);
const STORE="ilac-hatirlatici-v1";
let medicines=load(), pending=[], editingId=null;
function load(){try{return JSON.parse(localStorage.getItem(STORE)||"[]")}catch{return[]}}
function persist(){localStorage.setItem(STORE,JSON.stringify(medicines));render()}
function uid(){return crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())}
function parseDate(s){const m=String(s||"").trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);if(!m)return null;const d=new Date(+m[3],+m[2]-1,+m[1]);return d.getFullYear()===+m[3]&&d.getMonth()===+m[2]-1&&d.getDate()===+m[1]?d:null}
function fmt(d){return d?String(d.getDate()).padStart(2,"0")+"."+String(d.getMonth()+1).padStart(2,"0")+"."+d.getFullYear():"—"}
function actualEnd(m){const stock=Number(m.stock),daily=Number(m.dailyUse);if(!(stock>0&&daily>0))return null;const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()+Math.ceil(stock/daily)-1);return d}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function render(){
 const root=$("medicineList");root.innerHTML="";
 if(!medicines.length){root.innerHTML='<p class="status">Henüz ilaç kaydı yok. Görsel yükleyin veya “İlaç Ekle” seçeneğini kullanın.</p>';return}
 medicines.forEach(m=>{
  const actual=actualEnd(m),row=document.createElement("article");row.className="medicine-row";
  row.innerHTML='<div class="row-head"><div style="min-width:0;flex:1"><div class="medicine-title">İlaç Adı　'+esc(m.name)+'</div><div class="medicine-meta">Reçete Tarihi　'+esc(m.prescriptionDate||"—")+'</div><div class="medicine-meta end">Doz Bitiş Tarihi　'+esc(m.prescribedEndDate||"—")+'</div><div class="medicine-meta actual">Fiili Doz Bitiş Tarihi　'+fmt(actual)+'</div></div><button class="expand" aria-label="İlaç ayrıntıları">⌄</button></div><div class="details hidden"><div><span>Mevcut miktar</span><strong>'+esc(m.stock??0)+'</strong></div><div><span>Günlük kullanım</span><strong>'+esc(m.dailyUse??0)+'</strong></div><div><span>Stok tahmini</span><strong>'+(actual?fmt(actual):"Hesaplanamadı")+'</strong></div><div><span></span><button class="edit secondary">Düzenle</button></div></div>';
  const details=row.querySelector(".details");row.querySelector(".expand").addEventListener("click",()=>{details.classList.toggle("hidden")});row.querySelector(".edit").addEventListener("click",()=>openMedicine(m.id));root.append(row);
 });
}
function cleanName(s){return String(s||"").replace(/^İlaç\s*Adı\s*/i,"").replace(/\s+/g," ").replace(/[▾⌄▼]+$/g,"").trim()}
function extractRows(text){
 const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),out=[];let current=null;
 const dateRe=/\b(\d{1,2}[./-]\d{1,2}[./-]\d{4})\b/g;
 for(const line of lines){
  if(/İlaç\s*Adı/i.test(line)||/^[A-ZÇĞİÖŞÜ0-9][A-ZÇĞİÖŞÜa-zçğıöşü0-9 .()\/-]{4,}$/.test(line)&&!/(Tarih|Liste|Hizmeti)/i.test(line)){
   const name=cleanName(line.replace(/İlaç\s*Adı/i,""));if(name&&name.length>3){if(current)out.push(current);current={name,prescriptionDate:"",prescribedEndDate:""}}
  }
  const dates=[...line.matchAll(dateRe)].map(m=>m[1]);
  if(dates.length){
   if(/Reçete\s*Tarihi/i.test(line)){current??={name:"",prescriptionDate:"",prescribedEndDate:""};current.prescriptionDate=dates[0]}
   else if(/Doz\s*Bitiş\s*Tarihi/i.test(line)){current??={name:"",prescriptionDate:"",prescribedEndDate:""};current.prescribedEndDate=dates[0]}
   else if(current){if(!current.prescriptionDate)current.prescriptionDate=dates[0];else if(!current.prescribedEndDate)current.prescribedEndDate=dates[0]}
  }
 }
 if(current)out.push(current);
 return out.filter(x=>x.name||x.prescriptionDate||x.prescribedEndDate);
}
async function recognizeImage(file){
 $("status").textContent="Görsel hazırlanıyor ve OCR çalıştırılıyor…";
 if(!window.Tesseract){$("status").textContent="OCR motoru yüklenemedi. İnternet bağlantısını kontrol edip tekrar deneyin.";return}
 try{
  const worker=await Tesseract.createWorker("tur+eng",1,{logger:m=>{if(m.status==="recognizing text")$("status").textContent="Metin okunuyor: %"+Math.round((m.progress||0)*100)}});
  const result=await worker.recognize(file);await worker.terminate();
  pending=extractRows(result.data.text);
  if(!pending.length){$("status").textContent="İlaç satırları güvenilir biçimde bulunamadı. Daha net veya yakınlaştırılmış bir ekran görüntüsü deneyin.";return}
  showReview();$("status").textContent="OCR tamamlandı. "+pending.length+" olası kayıt bulundu.";
 }catch(e){console.error(e);$("status").textContent="OCR sırasında hata oluştu: "+(e.message||e)}
}
function showReview(){
 $("review").classList.remove("hidden");$("ocrCount").textContent=pending.length+" kayıt";
 $("reviewRows").innerHTML="";
 pending.forEach((m,i)=>{
  const el=document.createElement("div");el.className="ocr-row";
  el.innerHTML='<label>İlaç adı<input data-i="'+i+'" data-k="name" value="'+esc(m.name)+'"></label><label>Reçete tarihi<input data-i="'+i+'" data-k="prescriptionDate" value="'+esc(m.prescriptionDate)+'" placeholder="GG.AA.YYYY"></label><label>Doz bitiş tarihi<input data-i="'+i+'" data-k="prescribedEndDate" value="'+esc(m.prescribedEndDate)+'" placeholder="GG.AA.YYYY"></label>';
  $("reviewRows").append(el);
 });
}
$("reviewRows").addEventListener("input",e=>{const t=e.target;if(t.dataset.i!==undefined)pending[+t.dataset.i][t.dataset.k]=t.value});
$("saveReview").addEventListener("click",()=>{
 const valid=pending.filter(m=>m.name.trim());if(!valid.length){$("status").textContent="Kaydetmek için en az bir ilaç adı gerekli.";return}
 valid.forEach(m=>{medicines.push({id:uid(),name:m.name.trim(),prescriptionDate:m.prescriptionDate.trim(),prescribedEndDate:m.prescribedEndDate.trim(),stock:0,dailyUse:0})});
 persist();pending=[];$("review").classList.add("hidden");$("status").textContent=valid.length+" ilaç kaydedildi. Stok ve günlük kullanım bilgilerini ayrıntılardan girin.";
});
$("cancelReview").addEventListener("click",()=>{$("review").classList.add("hidden");pending=[]});

$("pasteImage").addEventListener("click",async()=>{try{const items=await navigator.clipboard.read();for(const item of items){const type=item.types.find(t=>t.startsWith("image/"));if(type){await recognizeImage(await item.getType(type));return}}$("status").textContent="Panoda görsel bulunamadı."}catch(e){$("status").textContent="Pano erişimi için tarayıcı izni veya HTTPS gerekir."}});
function openMedicine(id=null){editingId=id;const m=medicines.find(x=>x.id===id)||{name:"",prescriptionDate:"",prescribedEndDate:"",stock:0,dailyUse:0};const f=$("medicineForm");f.elements.name.value=m.name;f.elements.prescriptionDate.value=m.prescriptionDate;f.elements.prescribedEndDate.value=m.prescribedEndDate;f.elements.stock.value=m.stock;f.elements.dailyUse.value=m.dailyUse;$("dialogTitle").textContent=id?"İlaç bilgilerini düzenle":"İlaç ekle";$("medicineDialog").showModal()}
const addMenu=$("addMenu");
$("addMedicine").addEventListener("click",()=>{const open=addMenu.classList.toggle("hidden")===false;$("addMedicine").setAttribute("aria-expanded",String(open))});
$("manualAdd").addEventListener("click",()=>{addMenu.classList.add("hidden");$("addMedicine").setAttribute("aria-expanded","false");openMedicine()});
$("cancelMedicine").addEventListener("click",()=>{$("medicineDialog").close();$("medicineForm").reset();editingId=null});
$("medicineDialog").addEventListener("click",e=>{if(e.target===$("medicineDialog"))$("medicineDialog").close()});
document.addEventListener("click",e=>{if(!e.target.closest(".add-menu-wrap")){addMenu.classList.add("hidden");$("addMedicine").setAttribute("aria-expanded","false")}});
$("fileInput").addEventListener("change",async e=>{addMenu.classList.add("hidden");$("addMedicine").setAttribute("aria-expanded","false");const f=e.target.files[0];if(!f)return;if(f.type==="application/pdf"){$("status").textContent="PDF OCR henüz etkin değil. PDF sayfasını PNG/JPG olarak dışa aktarıp yükleyebilirsiniz.";return}await recognizeImage(f);e.target.value=""});
$("medicineForm").addEventListener("submit",e=>{if(e.submitter?.value!=="save")return;e.preventDefault();const f=e.currentTarget,m={name:f.elements.name.value.trim(),prescriptionDate:f.elements.prescriptionDate.value.trim(),prescribedEndDate:f.elements.prescribedEndDate.value.trim(),stock:Number(f.elements.stock.value),dailyUse:Number(f.elements.dailyUse.value)};if(!m.name)return;if(editingId){medicines=medicines.map(x=>x.id===editingId?{...x,...m}:x)}else medicines.push({id:uid(),...m});persist();$("medicineDialog").close()});

(() => {
const $=id=>document.getElementById(id);
const STORE="ilac-hatirlatici-v1";
let medicines=load(), pending=[], editingId=null;
function load(){try{return JSON.parse(localStorage.getItem(STORE)||"[]")}catch{return[]}}
function persist(){localStorage.setItem(STORE,JSON.stringify(medicines));render()}
function uid(){return crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())}
function parseDate(s){const m=String(s||"").trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);if(!m)return null;const d=new Date(+m[3],+m[2]-1,+m[1]);return d.getFullYear()===+m[3]&&d.getMonth()===+m[2]-1&&d.getDate()===+m[1]?d:null}
function fmt(d){return d?String(d.getDate()).padStart(2,"0")+"."+String(d.getMonth()+1).padStart(2,"0")+"."+d.getFullYear():"—"}
function actualEnd(m){const stock=Number(m.stock),daily=Number(m.dailyUse);if(!(stock>0&&daily>0))return null;const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()+Math.ceil(stock/daily)-1);return d}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function render(){
 const root=$("medicineList");root.innerHTML="";
 if(!medicines.length){root.innerHTML='<p class="status">Henüz ilaç kaydı yok. Görsel yükleyin veya “İlaç Ekle” seçeneğini kullanın.</p>';return}
 medicines.forEach(m=>{
  const actual=actualEnd(m),row=document.createElement("article");row.className="medicine-row";
  row.innerHTML='<div class="row-head"><div style="min-width:0;flex:1"><div class="medicine-title">İlaç Adı　'+esc(m.name)+'</div><div class="medicine-meta">Reçete Tarihi　'+esc(m.prescriptionDate||"—")+'</div><div class="medicine-meta end">Doz Bitiş Tarihi　'+esc(m.prescribedEndDate||"—")+'</div><div class="medicine-meta actual">Fiili Doz Bitiş Tarihi　'+fmt(actual)+'</div></div><button class="expand" aria-label="İlaç ayrıntıları">⌄</button></div><div class="details hidden"><div><span>Mevcut miktar</span><strong>'+esc(m.stock??0)+'</strong></div><div><span>Günlük kullanım</span><strong>'+esc(m.dailyUse??0)+'</strong></div><div><span>Stok tahmini</span><strong>'+(actual?fmt(actual):"Hesaplanamadı")+'</strong></div><div><span></span><button class="edit secondary">Düzenle</button></div></div>';
  const details=row.querySelector(".details");row.querySelector(".expand").addEventListener("click",()=>{details.classList.toggle("hidden")});row.querySelector(".edit").addEventListener("click",()=>openMedicine(m.id));root.append(row);
 });
}
function cleanName(s){return String(s||"").replace(/^İlaç\s*Adı\s*/i,"").replace(/\s+/g," ").replace(/[▾⌄▼]+$/g,"").trim()}
function extractRows(text){
 const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),out=[];let current=null;
 const dateRe=/\b(\d{1,2}[./-]\d{1,2}[./-]\d{4})\b/g;
 for(const line of lines){
  if(/İlaç\s*Adı/i.test(line)||/^[A-ZÇĞİÖŞÜ0-9][A-ZÇĞİÖŞÜa-zçğıöşü0-9 .()\/-]{4,}$/.test(line)&&!/(Tarih|Liste|Hizmeti)/i.test(line)){
   const name=cleanName(line.replace(/İlaç\s*Adı/i,""));if(name&&name.length>3){if(current)out.push(current);current={name,prescriptionDate:"",prescribedEndDate:""}}
  }
  const dates=[...line.matchAll(dateRe)].map(m=>m[1]);
  if(dates.length){
   if(/Reçete\s*Tarihi/i.test(line)){current??={name:"",prescriptionDate:"",prescribedEndDate:""};current.prescriptionDate=dates[0]}
   else if(/Doz\s*Bitiş\s*Tarihi/i.test(line)){current??={name:"",prescriptionDate:"",prescribedEndDate:""};current.prescribedEndDate=dates[0]}
   else if(current){if(!current.prescriptionDate)current.prescriptionDate=dates[0];else if(!current.prescribedEndDate)current.prescribedEndDate=dates[0]}
  }
 }
 if(current)out.push(current);
 return out.filter(x=>x.name||x.prescriptionDate||x.prescribedEndDate);
}
async function recognizeImage(file){
 $("status").textContent="Görsel hazırlanıyor ve OCR çalıştırılıyor…";
 if(!window.Tesseract){$("status").textContent="OCR motoru yüklenemedi. İnternet bağlantısını kontrol edip tekrar deneyin.";return}
 try{
  const worker=await Tesseract.createWorker("tur+eng",1,{logger:m=>{if(m.status==="recognizing text")$("status").textContent="Metin okunuyor: %"+Math.round((m.progress||0)*100)}});
  const result=await worker.recognize(file);await worker.terminate();
  pending=extractRows(result.data.text);
  if(!pending.length){$("status").textContent="İlaç satırları güvenilir biçimde bulunamadı. Daha net veya yakınlaştırılmış bir ekran görüntüsü deneyin.";return}
  showReview();$("status").textContent="OCR tamamlandı. "+pending.length+" olası kayıt bulundu.";
 }catch(e){console.error(e);$("status").textContent="OCR sırasında hata oluştu: "+(e.message||e)}
}
function showReview(){
 $("review").classList.remove("hidden");$("ocrCount").textContent=pending.length+" kayıt";
 $("reviewRows").innerHTML="";
 pending.forEach((m,i)=>{
  const el=document.createElement("div");el.className="ocr-row";
  el.innerHTML='<label>İlaç adı<input data-i="'+i+'" data-k="name" value="'+esc(m.name)+'"></label><label>Reçete tarihi<input data-i="'+i+'" data-k="prescriptionDate" value="'+esc(m.prescriptionDate)+'" placeholder="GG.AA.YYYY"></label><label>Doz bitiş tarihi<input data-i="'+i+'" data-k="prescribedEndDate" value="'+esc(m.prescribedEndDate)+'" placeholder="GG.AA.YYYY"></label>';
  $("reviewRows").append(el);
 });
}
$("reviewRows").addEventListener("input",e=>{const t=e.target;if(t.dataset.i!==undefined)pending[+t.dataset.i][t.dataset.k]=t.value});
$("saveReview").addEventListener("click",()=>{
 const valid=pending.filter(m=>m.name.trim());if(!valid.length){$("status").textContent="Kaydetmek için en az bir ilaç adı gerekli.";return}
 valid.forEach(m=>{medicines.push({id:uid(),name:m.name.trim(),prescriptionDate:m.prescriptionDate.trim(),prescribedEndDate:m.prescribedEndDate.trim(),stock:0,dailyUse:0})});
 persist();pending=[];$("review").classList.add("hidden");$("status").textContent=valid.length+" ilaç kaydedildi. Stok ve günlük kullanım bilgilerini ayrıntılardan girin.";
});
$("cancelReview").addEventListener("click",()=>{$("review").classList.add("hidden");pending=[]});

$("pasteImage").addEventListener("click",async()=>{try{const items=await navigator.clipboard.read();for(const item of items){const type=item.types.find(t=>t.startsWith("image/"));if(type){await recognizeImage(await item.getType(type));return}}$("status").textContent="Panoda görsel bulunamadı."}catch(e){$("status").textContent="Pano erişimi için tarayıcı izni veya HTTPS gerekir."}});
function openMedicine(id=null){editingId=id;const m=medicines.find(x=>x.id===id)||{name:"",prescriptionDate:"",prescribedEndDate:"",stock:0,dailyUse:0};const f=$("medicineForm");f.elements.name.value=m.name;f.elements.prescriptionDate.value=m.prescriptionDate;f.elements.prescribedEndDate.value=m.prescribedEndDate;f.elements.stock.value=m.stock;f.elements.dailyUse.value=m.dailyUse;$("dialogTitle").textContent=id?"İlaç bilgilerini düzenle":"İlaç ekle";$("medicineDialog").showModal()}
const addMenu=$("addMenu");
$("addMedicine").addEventListener("click",()=>{const open=addMenu.classList.toggle("hidden")===false;$("addMedicine").setAttribute("aria-expanded",String(open))});
$("manualAdd").addEventListener("click",()=>{addMenu.classList.add("hidden");$("addMedicine").setAttribute("aria-expanded","false");openMedicine()});
$("cancelMedicine").addEventListener("click",()=>{$("medicineDialog").close();$("medicineForm").reset();editingId=null});
$("medicineDialog").addEventListener("click",e=>{if(e.target===$("medicineDialog"))$("medicineDialog").close()});
document.addEventListener("click",e=>{if(!e.target.closest(".add-menu-wrap")){addMenu.classList.add("hidden");$("addMedicine").setAttribute("aria-expanded","false")}});
$("fileInput").addEventListener("change",async e=>{addMenu.classList.add("hidden");$("addMedicine").setAttribute("aria-expanded","false");const f=e.target.files[0];if(!f)return;if(f.type==="application/pdf"){$("status").textContent="PDF OCR henüz etkin değil. PDF sayfasını PNG/JPG olarak dışa aktarıp yükleyebilirsiniz.";return}await recognizeImage(f);e.target.value=""});
$("medicineForm").addEventListener("submit",e=>{if(e.submitter?.value!=="save")return;e.preventDefault();const f=e.currentTarget,m={name:f.elements.name.value.trim(),prescriptionDate:f.elements.prescriptionDate.value.trim(),prescribedEndDate:f.elements.prescribedEndDate.value.trim(),stock:Number(f.elements.stock.value),dailyUse:Number(f.elements.dailyUse.value)};if(!m.name)return;if(editingId){medicines=medicines.map(x=>x.id===editingId?{...x,...m}:x)}else medicines.push({id:uid(),...m});persist();$("medicineDialog").close()});

$("exportCsv").addEventListener("click",()=>{const rows=[["İlaç Adı","Reçete Tarihi","Doz Bitiş Tarihi","Fiili Doz Bitiş Tarihi","Mevcut Miktar","Günlük Kullanım"],...medicines.map(m=>[m.name,m.prescriptionDate,m.prescribedEndDate,fmt(actualEnd(m)),m.stock,m.dailyUse])];const csv="\\uFEFF"+rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(";")).join("\\r\\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.download="ilac-listem.csv";a.click();URL.revokeObjectURL(a.href)});
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));
render();
})();