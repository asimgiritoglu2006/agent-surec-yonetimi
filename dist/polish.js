/* Canlandırma: sayfa geçişleri, sayaçlar, durum halkası, yaklaşan süreler, menü uyarıları.
   En son yüklenir; render()'ı sarmalar, veriye dokunmaz. */
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const pageStages={applications:[0,1,2],reviewers:[3],companies:[4,5],monthly:[6],finish:[7]};
const STATUS_COLORS={'Eksik belge':'#e0a458','İncelemede':'#8eaf9b','Hakem bekliyor':'#7d8fc4','Gecikmiş':'#d07a6e','Onay bekliyor':'#4f9d86','Kontrol tamamlandı':'#176b54','Reddedildi':'#a8707a','Başarısız':'#8a5a60'};
let lastPage=null;
const polishPrev=render;
// Sayfa geçiş animasyonu ekleyerek render()'ı sarmalar.
render=function(){polishPrev();afterRender()};

// Çizimden sonra sayaç ve çubuk animasyonları.
function afterRender(){
const c=$('#content');if(!c||dbLoading)return;
const entering=page!==lastPage;lastPage=page;
if(entering&&!reduceMotion){c.classList.remove('enter');void c.offsetWidth;c.classList.add('enter')}
navAlerts();
if(page==='overview'){insights(entering);if(entering)countUp()}
growBars(entering)}

// Menüdeki uyarı sayıları.
function navAlerts(){
document.querySelectorAll('#nav [data-page]').forEach(b=>{
b.querySelectorAll('.alert').forEach(x=>x.remove());
const id=b.dataset.page;let n=0;
if(pageStages[id])n=records.filter(r=>pageStages[id].includes(r.stage)&&r.status==='Gecikmiş').length;
else if(id==='agent')n=suggestions().length;
if(n)b.insertAdjacentHTML('beforeend',`<span class="alert ${id==='agent'?'soft':''}" title="${id==='agent'?'Kontrol önerisi':'Geciken işlem'}">${n}</span>`)})}

// "2 gün kaldı" gibi göreli tarih.
function relDays(d){
const n=Math.round((new Date(d+'T12:00:00')-new Date(today()+'T12:00:00'))/86400000);
return n<0?[`${-n} gün gecikti`,'red']:n===0?['Bugün','orange']:n<=2?[`${n} gün kaldı`,'orange']:[`${n} gün kaldı`,'blue']}

// Genel bakış: durum halkası ve yaklaşan süreler.
function insights(entering){
const left=document.querySelector('#content .grid > div:first-child');if(!left||$('#insights'))return;
const counts={};records.forEach(r=>counts[r.status]=(counts[r.status]||0)+1);
const total=records.length,R=42,C=2*Math.PI*R;let off=0;
const segs=Object.entries(counts).map(([k,v])=>{const len=C*v/total,s={k,v,len:Math.max(len-1.5,0.5),off,color:STATUS_COLORS[k]||'#9aa89f'};off+=len;return s});
const animate=entering&&!reduceMotion;
const donut=total?`<svg viewBox="0 0 100 100" class="donut" role="img" aria-label="Durum dağılımı"><circle cx="50" cy="50" r="${R}" fill="none" stroke="#edf1ec" stroke-width="13"/>${segs.map(s=>`<circle class="seg" cx="50" cy="50" r="${R}" fill="none" stroke="${s.color}" stroke-width="13" style="stroke-dasharray:${animate?'0':s.len} ${C};stroke-dashoffset:${-s.off}" data-len="${s.len}" transform="rotate(-90 50 50)"/>`).join('')}<text x="50" y="49" text-anchor="middle" class="donut-n">${total}</text><text x="50" y="60" text-anchor="middle" class="donut-l">başvuru</text></svg>`:'';
const legend=segs.map(s=>`<div><i style="background:${s.color}"></i>${esc(s.k)}<b>${s.v}</b></div>`).join('');
const up=records.filter(r=>!r.closed&&isISO(dueOf(r))).map(r=>({r,d:dueOf(r)})).sort((a,b)=>a.d.localeCompare(b.d)).slice(0,6);
const deadlines=up.length?up.map(({r,d})=>{const [t,cls]=relDays(d);return `<button class="deadline" data-deadline="${r.id}"><span class="dl-name"><b>${esc(r.name)}</b><small>${esc(stages[r.stage])} · ${esc(r.project)}</small></span><span class="badge ${cls}">${t}</span></button>`}).join(''):'<div class="empty">Yaklaşan süre yok.</div>';
left.insertAdjacentHTML('afterbegin',`<div id="insights" class="insights"><section class="panel"><div class="panel-head"><h2>Durum dağılımı</h2><span class="badge">${total} kayıt</span></div>${total?`<div class="donut-wrap">${donut}<div class="legend">${legend}</div></div>`:'<div class="empty">Henüz kayıt yok. Kural yönetimi’nden örnek veri yükleyebilirsiniz.</div>'}</section><section class="panel"><div class="panel-head"><h2>Yaklaşan süreler</h2><span class="badge">${up.length}</span></div><div class="deadlines">${deadlines}</div></section></div>`);
document.querySelectorAll('[data-deadline]').forEach(b=>b.onclick=()=>detail(Number(b.dataset.deadline)));
if(animate)requestAnimationFrame(()=>requestAnimationFrame(()=>document.querySelectorAll('#insights .seg').forEach(s=>s.style.strokeDasharray=`${s.dataset.len} ${C}`)))}

// Sayıların artarak gelmesi animasyonu.
function countUp(){
if(reduceMotion)return;
document.querySelectorAll('.metric strong').forEach(el=>{
const target=parseInt(el.textContent,10);if(!(target>0))return;
const t0=performance.now(),dur=700;
const tick=t=>{const k=Math.min(1,(t-t0)/dur);el.textContent=String(Math.round(target*(1-Math.pow(1-k,3)))).padStart(2,'0');if(k<1)requestAnimationFrame(tick)};
el.textContent='00';requestAnimationFrame(tick)})}

// Çubukların dolma animasyonu.
function growBars(entering){
if(!entering||reduceMotion)return;
document.querySelectorAll('.bar span').forEach(b=>{const w=b.style.width;b.style.width='0%';requestAnimationFrame(()=>requestAnimationFrame(()=>{b.style.width=w}))})}
