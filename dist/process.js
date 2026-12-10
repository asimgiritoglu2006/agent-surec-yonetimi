/* Süreç motoru: aşama geçişleri, süreler, hakem, tahsis, aylık kontrol, bitirme ve kural yönetimi.
   app.js'den sonra, documents.js'den önce yüklenir.
   Veri saklama: sunucu çalışıyorsa veritabanı (WAMP MySQL 'agent' ya da SQLite, /api/state); çalışmıyorsa tarayıcı (localStorage). */
const KEY='zafer-demo-v1',XKEY='agent-extra-v1';
let spaces=[],pool=[],ruleLog=[],viewMonth='';
let dbMode=false,dbLoading=true,dbVersion=0,dbToken='',dbLabel='SQLite',saving=false,dirty=false,saveFailed=false,saveTimer=null;
document.body.classList.add('loading');   // veritabanından yükleme bitene kadar arayüz kilitli (yarış durumunu önler)
const DEFAULT_RULES={review:3,accept:5,evaluate:10,dayType:'business',areaPerPerson:6};

/* ---------- Tarayıcı kaydı (veritabanı yokken kullanılır; ilk açılışta veritabanına aktarılır) ---------- */
/* app.js açılışta KEY kaydını yalnızca eski alanlarla yeniden yazar; bu yüzden yeni veriler ayrı anahtarda tutulur. */
try{const ex=JSON.parse(localStorage.getItem(XKEY));if(ex){spaces=ex.spaces||[];pool=ex.pool||[];ruleLog=ex.ruleLog||[]}}catch{}
rules=Object.assign({},DEFAULT_RULES,rules);
const stateOut=()=>({records,tasks,rules,events,spaces,pool,ruleLog});
// Veritabanından gelen veriyi uygulamanın değişkenlerine yerleştirir.
function applyState(st){records=st.records||[];tasks=st.tasks||[];rules=Object.assign({},DEFAULT_RULES,st.rules||{});events=st.events||[];spaces=st.spaces||[];pool=st.pool||[];ruleLog=st.ruleLog||[]}
// Veritabanı yokken tarayıcıya (localStorage) yazar.
function writeLocal(){try{localStorage.setItem(KEY,JSON.stringify({records,tasks,rules,events}));localStorage.setItem(XKEY,JSON.stringify({spaces,pool,ruleLog}))}catch{toast('Tarayıcı kaydı kullanılamıyor. Değişiklikler bu oturumda geçerli.')}}

/* ---------- Veritabanı eşzamanlama ---------- */
async function dbPost(path,body,retried){
const text=JSON.stringify(body);
const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Agent-Token':dbToken},body:text,keepalive:text.length<60000});
let data={};try{data=await res.json()}catch{}
if(res.status===403&&!retried){try{dbToken=(await(await fetch('/api/status')).json()).token}catch{}return dbPost(path,body,true)}
if(!res.ok){const e=new Error(data.error||'İşlem tamamlanamadı.');e.status=res.status;throw e}
return data}
// Değişiklikten kısa süre sonra veritabanına kaydı planlar.
persist=function(){if(!dbMode){writeLocal();return}dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(flushSave,250)};
// Bekleyen değişikliği sürüm numarasıyla kaydeder; başka pencere değiştirdiyse (409) güncel veriyi yükler.
async function flushSave(){
if(saving||!dirty)return;
saving=true;dirty=false;
try{const r=await dbPost('/api/state',{base:dbVersion,state:stateOut()});dbVersion=r.version;if(saveFailed){saveFailed=false;toast('Veritabanına kayıt yeniden sağlandı.')}updateChip()}
catch(e){
if(e.status===409){dirty=false;saving=false;await reloadFromDb('Veriler başka bir pencerede değişmiş; güncel hali yüklendi.');return}
if(!saveFailed)toast('Veritabanına kaydedilemedi; yeniden denenecek. '+e.message);
saveFailed=true;dirty=true;updateChip();clearTimeout(saveTimer);saveTimer=setTimeout(flushSave,5000)}
finally{saving=false;if(dirty&&!saveFailed)flushSave()}}
// Veritabanındaki güncel veriyi yeniden yükler.
async function reloadFromDb(msg){
try{const r=await(await fetch('/api/state')).json();applyState(r.state);dbVersion=r.version;dirty=false;saveFailed=false;
const d=$('#detail');if(d&&d.open)d.close();updateChip();render();if(msg)toast(msg)}
catch(e){toast('Güncel veri alınamadı: '+e.message)}}
// Üstteki "Veritabanı bağlı" göstergesi.
function updateChip(){
const bar=document.querySelector('.header-right');if(!bar)return;
let c=$('#dbChip');if(!c){c=document.createElement('span');c.id='dbChip';bar.insertBefore(c,bar.firstChild)}
const m=dbLoading?['Veritabanı…','wait','Veritabanına bağlanılıyor']:dbMode?(saveFailed?['Kayıt bekliyor','err','Veritabanına yazılamadı; yeniden deneniyor']:['Veritabanı bağlı · '+dbLabel,'ok','Veriler '+dbLabel+' içinde saklanıyor']):['Yalnızca tarayıcı','off','Veritabanı sunucusuna bağlanılamadı; veriler bu tarayıcıda tutuluyor'];
c.textContent=m[0];c.className='db-chip '+m[1];c.title=m[2]}
// Açılışta veritabanına bağlanır ve veriyi yükler.
async function dbInit(){
let note='';
try{
const st=await(await fetch('/api/status')).json();dbToken=st.token;dbLabel=st.database||'SQLite';
const sres=await fetch('/api/state'),r=await sres.json();
if(!sres.ok)throw new Error(r.error||'Veritabanına ulaşılamadı.');
dbVersion=r.version;
if(r.empty){
const hasLocal=records.length||spaces.length||pool.length;
if(hasLocal){const out=await dbPost('/api/state',{base:dbVersion,state:stateOut()});dbVersion=out.version;note='Tarayıcıdaki verileriniz veritabanına aktarıldı.'}
else applyState(r.state)}
else applyState(r.state);
dbMode=true}
catch(e){dbMode=false;if(e.name!=='TypeError')note=e.message}
dbLoading=false;document.body.classList.remove('loading');updateChip();render();if(note)toast(note)}
addEventListener('load',dbInit);
addEventListener('pagehide',()=>{if(dbMode&&dirty){clearTimeout(saveTimer);flushSave()}});
updateChip();
// Yüklenirken gösterilen iskelet görünüm.
function skeletonHTML(){return '<div class="skeleton-grid"><div class="skeleton" style="height:90px"></div><div class="skeleton" style="height:90px"></div><div class="skeleton" style="height:90px"></div><div class="skeleton" style="height:90px"></div></div><div class="skeleton" style="height:260px;margin-top:20px"></div>'}

/* ---------- Tarih yardımcıları ---------- */
const pad2=n=>String(n).padStart(2,'0');
const fmtISO=d=>`${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
const today=()=>fmtISO(new Date());
const isISO=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'');
const trDate=s=>isISO(s)?new Date(s+'T12:00:00').toLocaleDateString('tr-TR',{day:'2-digit',month:'short',year:'numeric'}):'';
const curMonth=()=>today().slice(0,7);
const monthLabel=m=>new Date(m+'-15T12:00:00').toLocaleDateString('tr-TR',{month:'long',year:'numeric'});
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const normC=s=>String(s).trim().toLocaleLowerCase('tr-TR');
// Tarihe gün ekler; iş günü modunda hafta sonlarını ve resmî tatilleri atlar (TLP-04).
function addDays(from,n,type){type=type||rules.dayType;const d=new Date(from+'T12:00:00');let left=n;while(left>0){d.setDate(d.getDate()+1);if(type==='calendar'||(d.getDay()!==0&&d.getDay()!==6&&!(typeof isHoliday==='function'&&isHoliday(fmtISO(d)))))left--}return fmtISO(d)}
viewMonth=curMonth();

/* ---------- Kayıt modeli ---------- */
const DOCS=['Firma bilgileri ve zorunlu alanlar','Kilit personel özgeçmişleri','Proje bilgileri ve iş paketleri','Başvuru dekontu / dönem belgesi'];
const ACCEPT_DOCS=['Vergi levhası','Ticaret sicil gazetesi','İmza sirküleri','Faaliyet belgesi','Yoklama fişi'];
const MITEMS=[['report','Aylık faaliyet raporu teslim edildi (TLP-14, 16)'],['staff','Çalışan personel ve yürütülen proje formları (TLP-16)'],['hours','Bölge dışı süre formları (TLP-18)'],['muhtasar','Muhtasar beyanname (TLP-19)'],['sgk','SGK hizmet listesi (TLP-19)'],['tahakkuk','Tahakkuk fişi (TLP-19)']];
// Eski kayıtlarda eksik alanları varsayılanlarla tamamlar.
function ensure(r){
r.docs=r.docs||[false,false,false,false];
r.fee=r.fee||{ok:false,by:'',note:'',at:''};
r.revisions=r.revisions||[];r.reviewers=r.reviewers||[];r.log=r.log||[];
r.decision=r.decision||'';r.decisionNote=r.decisionNote||'';
r.exception=r.exception||{on:false,doc:false,approver:''};
r.meeting=r.meeting||{date:'',link:'',notes:''};
r.acceptDocs=r.acceptDocs&&r.acceptDocs.length===5?r.acceptDocs:[false,false,false,false,false];
r.space=r.space||null;r.spaceHistory=r.spaceHistory||[];
r.monthly=r.monthly||{};
r.finish=r.finish||{reviewersOk:false,reviewersNote:'',date:'',result:'',reason:''};
r.closed=r.closed||null;
r.stageStart=r.stageStart||today();
r.qa=r.qa||[];r.approvals=r.approvals||{};   // portal: hakem soruları/firma cevapları (TLP-06), onay yetkilisi kararları (TLP-10, 24)
// Portalda kabul eden hakemin değerlendirme süresini, resmî tatilleri bilen panel takvimiyle yeniden hesapla
r.reviewers.forEach(x=>{if(x.dueFromPortal&&isISO(x.evalStart)){x.evalDue=addDays(x.evalStart,rules.evaluate);delete x.dueFromPortal}});
if(!isISO(r.due))r.due='';
return r}
const openRev=r=>r.revisions.filter(x=>!x.resolved).length;
const needOf=r=>r.type==='Kuluçka'?{ak:1,oz:0}:{ak:2,oz:1};
const needText=r=>{const n=needOf(r);return n.oz?`${n.ak} akademisyen + ${n.oz} özel sektör hakemi`:`${n.ak} akademisyen`};
const activeRev=r=>r.reviewers.filter(x=>x.state!=='Reddetti');
const countKind=(r,k)=>activeRev(r).filter(x=>x.kind===k).length;
const needMet=r=>{const n=needOf(r);return countKind(r,'Akademisyen')>=n.ak&&countKind(r,'Özel sektör')>=n.oz};
const allReports=r=>needMet(r)&&activeRev(r).every(x=>x.state==='Rapor geldi'&&x.signed);
const excOk=r=>r.exception.on&&r.exception.doc&&r.exception.approver.trim().length>0;
const occupant=id=>records.find(x=>x.space&&x.space.spaceId===id&&!x.closed);
const totalArea=()=>spaces.reduce((a,s)=>a+s.area,0);
const usedArea=()=>spaces.filter(s=>occupant(s.id)).reduce((a,s)=>a+s.area,0);
const mEntry=(r,create)=>{let m=r.monthly[viewMonth];if(!m&&create){m=r.monthly[viewMonth]={noActivity:false,locked:''};MITEMS.forEach(([k])=>m[k]=false)}return m};
const monthDone=m=>m.noActivity||MITEMS.every(([k])=>m[k]);
const monthCount=m=>m.noActivity?MITEMS.length:MITEMS.filter(([k])=>m[k]).length;

/* ---------- Aşama şartları ---------- */
const g=(ok,text)=>({ok:!!ok,text});
// Portal hesapları (sunucudan /api/portal-users). Başvuruya onay yetkilisi atanmışsa komisyon kararı onaysız geçmez.
let portalUsers=[];
const portalOf=(r,role)=>portalUsers.filter(u=>u.role===role&&u.applications.includes(r.id));
const needsApproval=r=>portalOf(r,'approver').length>0;
const gateFns={
0:r=>[g(r.fee.ok,'Başvuru ücreti ve dekont doğrulandı (TLP-02)')],
1:r=>[g(r.docs.every(Boolean),'Belge listesi tamam (TLP-01)')],
2:r=>[g(openRev(r)===0,'Açık eksiklik kalmadı (TLP-03)'),g(r.docs.every(Boolean),'Belge listesi tamam')],
3:r=>(r.decision==='Ret'?[g(false,'Ret kararı verildi; başvuru ilerletilemez, revize başvuru oluşturulabilir (TLP-09)')]:
 (excOk(r)?[g(true,'Destekli proje istisnası onaylı (TLP-10)')]:[g(needMet(r),`Hakem kuralı: ${needText(r)} (TLP-05)`),g(allReports(r),'Tüm hakem raporları geldi ve imzalı (TLP-08)')]).concat([g(r.decision==='Kabul','Komisyon kararı: Kabul')]).concat(needsApproval(r)?[g(r.approvals.decision&&r.approvals.decision.result==='Onaylandı','Onay yetkilisi komisyon kararını onayladı (TLP-24)')]:[])),
4:r=>[g(r.space,'Ofis/atölye alanı tahsis edildi (TLP-11)')],
5:r=>[g(r.acceptDocs.every(Boolean),'Kabul sonrası belgeler tamam (TLP-12, 13)')],
6:r=>{const ms=Object.values(r.monthly);return [g(ms.length>0,'En az bir dönem açıldı'),g(ms.every(m=>m.locked),'Açık dönem kalmadı (tüm dönemler kilitli)')]},
7:r=>[g(r.finish.reviewersOk,'Bitirme hakemleri belirlendi (TLP-20)'),g(r.finish.date,'Bitirme toplantı tarihi girildi (TLP-21)')]};
const gatesOf=r=>gateFns[r.stage](r);
const ready=r=>gatesOf(r).every(x=>x.ok);

// Başvurunun en yakın son tarihi (eksiklik, hakem, ön inceleme süreleri).
function dueOf(r){
if(r.closed)return '';
const c=[];
r.revisions.filter(x=>!x.resolved&&isISO(x.due)).forEach(x=>c.push(x.due));
if(r.stage===3&&!excOk(r))activeRev(r).forEach(x=>{if(x.state==='Atandı'&&isISO(x.acceptDue))c.push(x.acceptDue);if(x.state==='Kabul etti'&&isISO(x.evalDue))c.push(x.evalDue)});
if(r.stage===2&&isISO(r.due))c.push(r.due);
return c.sort()[0]||''}
// Başvurunun durumunu hesaplar: Gecikmiş, Eksik belge, Onay bekliyor, Hakem bekliyor …
function statusOf(r){
if(r.closed)return r.closed.result==='Başarılı'?'Kontrol tamamlandı':'Başarısız';
if(r.decision==='Ret')return 'Reddedildi';
const due=dueOf(r);if(isISO(due)&&today()>due)return 'Gecikmiş';
if(r.stage<=2&&(openRev(r)>0||!r.docs.every(Boolean)))return 'Eksik belge';
if(ready(r))return 'Onay bekliyor';
// Komisyon kararı ya da destekli proje istisnası, portaldaki onay yetkilisini bekliyorsa
if(r.stage===3&&((r.decision==='Kabul'&&needsApproval(r)&&!(r.approvals.decision&&r.approvals.decision.result==='Onaylandı'))||(r.exception.on&&r.exception.doc&&!r.exception.approver.trim())))return 'Yetkili onayı bekliyor';
if(r.stage===3)return 'Hakem bekliyor';
return 'İncelemede'}
// Tüm başvuruların durumunu yeniden hesaplar.
function refreshAll(){records.forEach(r=>{ensure(r);r.status=statusOf(r)})}

// Başvurunun geçmişine kayıt ekler.
function addLog(r,text){r.log.unshift({t:new Date().toISOString(),text});event(`${r.name}: ${text}`)}
// Değişikliği kaydeder, sayfayı ve pencereyi yeniler.
function commit(r,msg){r.status=statusOf(r);if(msg)addLog(r,msg);persist();render();detail(r.id)}
// Şartlar sağlandıysa bir sonraki aşamaya geçirir.
function advance(r){
if(!ready(r)){toast('Önce şartları tamamlayın.');return}
const from=stages[r.stage];r.stage++;r.stageStart=today();
r.due=r.stage===2?addDays(today(),rules.review):'';
commit(r,`${from} tamamlandı → ${stages[r.stage]}`)}
// Bir önceki aşamaya döndürür.
function goBack(r){
if(r.stage===0)return;
r.stage--;r.stageStart=today();r.due=r.stage===2?addDays(today(),rules.review):'';
commit(r,`Aşama geri alındı → ${stages[r.stage]}`)}
// Tahsis edilen ofis/atölye alanını boşaltır.
function releaseSpace(r,why){
if(!r.space)return;const sp=spaces.find(s=>s.id===r.space.spaceId);
r.spaceHistory.unshift({t:today(),text:`Tahsis kaldırıldı: ${sp?sp.name:'alan'} (${why})`});r.space=null}

/* ---------- Rozet, tablo ve öneriler (app.js'in yerine) ---------- */
badge=function(s){const c=s==='Gecikmiş'||s==='Reddedildi'||s==='Başarısız'?'red':s==='Eksik belge'?'orange':s==='Hakem bekliyor'?'blue':'';return `<span class="badge ${c}">${esc(s)}</span>`};
// Başvuru tablosu satırları (aşama ve son tarih ile).
rows=function(){const list=selected();
$('#rows').innerHTML=list.length?list.map(r=>`<tr><td><div class="company"><span class="company-icon">${esc(r.name.slice(0,2).toUpperCase())}</span><div>${esc(r.name)}<small>${esc(r.project)}</small></div></div></td><td>${esc(stages[r.stage])}</td><td>${badge(r.status)}</td><td>${esc(trDate(dueOf(r))||'Belirlenmedi')}</td><td><button class="row-open" data-record="${r.id}" aria-label="${esc(r.name)} detayları">↗</button></td></tr>`).join(''):'<tr><td colspan="5" class="empty">Bu filtreye uygun kayıt bulunamadı.</td></tr>';
document.querySelectorAll('[data-record]').forEach(b=>b.onclick=()=>detail(Number(b.dataset.record)))};
// Listeyi CSV indirir.
exportCSV=function(){const lines=[['Firma','Proje','Aşama','Durum','Son tarih'],...selected().map(r=>[r.name,r.project,stages[r.stage],r.status,trDate(dueOf(r))||'Belirlenmedi'])];
const csv='\uFEFF'+lines.map(row=>row.map(s=>'"'+String(s).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(';')).join('\r\n');
const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='agent-kontrol-listesi.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);toast('Filtrelenen kayıtlar CSV olarak indirildi.')};
// Başvurudaki en öncelikli sorunu bulur (agent önerileri için).
function firstIssue(r){
const due=dueOf(r);
if(isISO(due)&&today()>due)return{title:'Süre aşıldı',desc:`Son tarih ${trDate(due)} geçti.`};
if(r.stage<=2&&r.docs.some(x=>!x))return{title:`${r.docs.filter(x=>!x).length} belge kontrol bekliyor`,desc:'Başvuru belgelerini inceleyin.'};
if(openRev(r))return{title:`${openRev(r)} açık eksiklik`,desc:'Firmadan yeniden teslim bekleniyor.'};
if(r.stage===0&&!r.fee.ok)return{title:'Ücret/dekont doğrulanmadı',desc:'Başvuru ücreti ve dekontu doğrulayın.'};
if(r.stage===3&&!excOk(r)&&!needMet(r))return{title:'Hakem ataması bekleniyor',desc:`${needText(r)} atanmalı.`};
if(r.stage===3&&activeRev(r).some(x=>x.state==='Rapor geldi'&&!x.signed))return{title:'İmzasız hakem raporu',desc:'İmza için hatırlatma yapın.'};
if(r.stage===4&&!r.space)return{title:'Alan tahsisi bekliyor',desc:'Ofis/atölye tahsis edin.'};
if(r.stage===5&&r.acceptDocs.some(x=>!x))return{title:'Kabul sonrası belge eksik',desc:`${r.acceptDocs.filter(x=>!x).length} belge bekleniyor.`};
if(r.stage===6){const m=r.monthly[curMonth()];if(!m||!m.locked)return{title:'Aylık kontrol açık',desc:`${monthLabel(curMonth())} dönemi tamamlanmadı.`}}
if(r.stage===7&&!r.closed)return{title:'Bitirme değerlendirmesi bekliyor',desc:'Toplantı ve karar kaydı girilmeli.'};
return null}
// Agent önerileri.
suggestions=function(){return records.filter(r=>!r.closed&&r.status!=='Reddedildi').map(r=>{const m=firstIssue(ensure(r));return m?{id:r.id,title:m.title,desc:`${r.name} · ${m.desc}`}:null}).filter(Boolean)};

/* ---------- Kayıt penceresi ---------- */
function headHTML(r){
const chips=stages.map((s,i)=>`<span class="pchip ${i<r.stage?'done':i===r.stage?'now':''}" title="${esc(s)}">${i+1}</span>`).join('');
const due=dueOf(r);
return `<button class="close" data-act="close" aria-label="Kapat">×</button><div class="eyebrow">BAŞVURU #ZT-${String(r.id).padStart(4,'0')}</div><h2 style="margin-top:12px">${esc(r.name)}</h2><p>${esc(r.project)} · ${esc(r.type)}</p><div class="pchips">${chips}</div><p class="stage-line"><b>${esc(stages[r.stage])}</b> ${badge(r.status)}${due?` <span class="due">Son tarih: ${trDate(due)}</span>`:''}</p>`}
// "Sonraki aşama için" şart listesi ve geçiş düğmeleri.
function todoHTML(r){
if(r.closed)return `<div class="todo done-box"><b>Süreç sonlandı</b><div class="gate ok"><span>✓</span>Sonuç: ${esc(r.closed.result)} · ${trDate(r.closed.date)}${r.closed.reason?' · '+esc(r.closed.reason):''}</div></div>`;
const ok=ready(r);
return `<div class="todo"><b>${r.stage===7?'Sonlandırma için':'Sonraki aşama için'}</b>${gatesOf(r).map(x=>`<div class="gate ${x.ok?'ok':''}"><span>${x.ok?'✓':'○'}</span>${esc(x.text)}</div>`).join('')}</div><div class="dialog-actions between"><button class="secondary" data-act="back" ${r.stage===0?'disabled':''}>← Önceki aşama</button>${r.stage<7?`<button class="primary" data-act="advance" ${ok?'':'disabled'}>${esc(stages[r.stage+1])} aşamasına geç →</button>`:''}</div>`}
// Belge kontrol listesi bölümü (TLP-01).
function secDocs(r,open){return `<details ${open?'open':''}><summary>Belge kontrol listesi (${r.docs.filter(Boolean).length}/4)</summary><p class="note">Onay kutuları belgenin bir kontrol personelince incelendiğini gösterir. Dosyanın içeriği “Belge inceleme” sayfasında kontrol edilir.</p>${DOCS.map((s,i)=>`<label class="check"><input type="checkbox" data-change="doc" data-i="${i}" ${r.docs[i]?'checked':''}>${s}</label>`).join('')}<button class="secondary btn-sm" data-act="goDocs" style="margin-top:10px">Belge inceleme sayfasına git</button></details>`}
// Başvuru ücreti ve dekont kontrolü (TLP-02).
function secFee(r){return `<h3>Başvuru ücreti ve dekont (TLP-02)</h3><label class="check"><input id="feeOk" type="checkbox" ${r.fee.ok?'checked':''}>Ücret ve dekont doğrulandı</label><input class="field" id="feeBy" placeholder="Kontrol eden (ad soyad)" value="${esc(r.fee.by)}" maxlength="80"><input class="field" id="feeNote" placeholder="Not (isteğe bağlı)" value="${esc(r.fee.note)}" maxlength="300"><div class="dialog-actions"><button class="secondary" data-act="feeSave">Kaydet</button></div>${r.fee.at?`<p class="note">Doğrulayan: ${esc(r.fee.by)} · ${trDate(r.fee.at)}</p>`:''}`}
// Eksiklik ve revizyon bölümü (TLP-03).
function secRev(r){
const list=r.revisions.map(x=>`<div class="rv-row ${x.resolved?'muted':''}"><div class="rv-main"><b>${esc(x.text)}</b> <span class="badge ${x.resolved?'':'orange'}">${x.resolved?'Çözüldü':'Açık'}</span><small> ${isISO(x.due)?'Son tarih: '+trDate(x.due):''}${x.notified?' · Firmaya bildirildi '+trDate(x.notified):''}${x.resolved?' · Çözüm: '+trDate(x.resolved):''}</small></div>${x.resolved?'':`<div class="rv-actions">${`<button class="secondary btn-sm" data-act="revNotify" data-id="${x.id}">${x.notified?'✉ Tekrar bildir':'✉ Firmaya bildir (e-posta)'}</button>`}<button class="secondary btn-sm" data-act="revResolve" data-id="${x.id}">Çözüldü</button></div>`}</div>`).join('');
return `<h3>Eksiklik ve revizyon (TLP-03)</h3>${list||'<p class="note">Henüz eksiklik girilmedi.</p>'}<input class="field" id="revText" placeholder="Eksik madde, örn. Kilit personel özgeçmişi" maxlength="200"><div class="inline-row"><input class="field" id="revDue" type="date" value="${addDays(today(),3)}" aria-label="Son tarih"><button class="secondary" data-act="revAdd">Eksiklik ekle</button></div><p class="note">Çözülen maddeler geçmişte saklanır. Bildirilen maddeler firmanın portalında görünür ve e-posta adresi tanımlı firma hesaplarına e-posta olarak gider.</p>`}
// Ön inceleme süresi bölümü (TLP-04).
function secReview(r){return `<h3>Ön inceleme süresi (TLP-04)</h3><p>Hedef: <b>${trDate(r.due)||'—'}</b> (${rules.review} ${rules.dayType==='business'?'iş günü':'takvim günü'}, aşama başlangıcından itibaren).</p>`}
// Hakemin uzmanlığının projeyle ilgisini puanlar (hakem önerisi, TLP-05).
function relevance(r,p){const words=(r.project+' '+r.name).toLocaleLowerCase('tr-TR').split(/[^a-zçğıöşü0-9]+/).filter(w=>w.length>3);return words.filter(w=>(p.field||'').toLocaleLowerCase('tr-TR').includes(w)).length}
// Tek bir hakem satırı.
function rvRow(r,x){
const od=x.state==='Atandı'?x.acceptDue:x.state==='Kabul etti'?x.evalDue:'';
const late=isISO(od)&&today()>od;
let btns='';
if(x.state==='Atandı')btns+=`<button class="secondary btn-sm" data-act="rvAccept" data-id="${x.id}">Kabul etti</button><button class="secondary btn-sm" data-act="rvDecline" data-id="${x.id}">Reddetti</button>`;
if(x.state==='Kabul etti')btns+=`<button class="secondary btn-sm" data-act="rvReport" data-id="${x.id}">Rapor geldi</button>`;
if(x.state==='Atandı'||x.state==='Kabul etti')btns+=`<span class="ext"><input class="mini" id="ext-${x.id}" type="number" min="1" max="60" value="3" aria-label="Uzatma günü"><button class="secondary btn-sm" data-act="rvExtend" data-id="${x.id}">Süre uzat</button></span>`;
if(late||(x.state==='Rapor geldi'&&!x.signed))btns+=`<button class="secondary btn-sm" data-act="rvRemind" data-id="${x.id}">Hatırlat</button>`;
const sign=x.state==='Rapor geldi'?`<label class="check inline"><input type="checkbox" data-change="sign" data-id="${x.id}" ${x.signed?'checked':''}>Rapor imzalı</label>`:'';
return `<div class="rv-row ${x.state==='Reddetti'?'muted':''}"><div class="rv-main"><b>${esc(x.name)}</b> <small>${esc(x.kind)}${x.field?' · '+esc(x.field):''}</small> <span class="badge ${x.state==='Reddetti'?'red':x.state==='Rapor geldi'?'':'blue'}">${esc(x.state)}</span>${isISO(od)?`<small class="${late?'late':''}"> Son tarih: ${trDate(od)}${late?' (süre geçti)':''}</small>`:''}${x.extended?`<small> · +${x.extended} gün uzatıldı</small>`:''}</div>${sign}<div class="rv-actions">${btns}</div></div>`}
// Hakem atama, toplantı ve komisyon kararı bölümü (TLP-05 … 10).
function secHakem(r){
const avail=pool.filter(p=>!r.reviewers.some(x=>x.poolId===p.id)).map(p=>({p,sc:relevance(r,p)})).sort((a,b)=>b.sc-a.sc);
const n=needOf(r);
return `<h3>Hakem atamaları (TLP-05, 07, 08)</h3><p>Kural: <b>${needText(r)}</b>. Atanan: ${countKind(r,'Akademisyen')}/${n.ak} akademisyen${n.oz?`, ${countKind(r,'Özel sektör')}/${n.oz} özel sektör`:''}. Süreler: kabul ${rules.accept}, değerlendirme ${rules.evaluate} ${rules.dayType==='business'?'iş günü':'takvim günü'}.</p>${r.reviewers.map(x=>rvRow(r,x)).join('')||'<p class="note">Henüz hakem atanmadı.</p>'}
<div class="inline-row"><select class="field" id="poolSel" aria-label="Havuzdan hakem seç"><option value="">${avail.length?'Havuzdan hakem seçin…':'Havuzda uygun hakem yok'}</option>${avail.map(({p,sc})=>`<option value="${esc(p.id)}">${sc?'★ ':''}${esc(p.name)} · ${esc(p.kind)}${p.field?' · '+esc(p.field):''}</option>`).join('')}</select><button class="secondary" data-act="assign">Ata</button></div><p class="note">★ proje adıyla uzmanlık eşleşmesi olan hakemler önce listelenir.</p>
<details><summary>Havuzda olmayan hakemi ekle ve ata</summary><input class="field" id="nrName" placeholder="Ad soyad" maxlength="80"><div class="inline-row"><select class="field" id="nrKind"><option>Akademisyen</option><option>Özel sektör</option></select><input class="field" id="nrField" placeholder="Uzmanlık alanı" maxlength="80"></div><button class="secondary btn-sm" data-act="addAssign" style="margin-top:8px">Havuza ekle ve ata</button></details>
<h3>Toplantı ve tutanak (TLP-06)</h3><div class="inline-row"><input class="field" id="mDate" type="date" value="${esc(r.meeting.date)}" aria-label="Toplantı tarihi"><input class="field" id="mLink" placeholder="Çevrim içi toplantı bağlantısı" value="${esc(r.meeting.link)}" maxlength="300"></div><textarea class="field" id="mNotes" rows="3" placeholder="Tutanak, hakem soruları ve firma cevapları" maxlength="3000">${esc(r.meeting.notes)}</textarea><div class="dialog-actions"><button class="secondary" data-act="meetingSave">Toplantıyı kaydet</button></div><p class="note">Toplantı bağlantısı elle girilir; otomatik oluşturma bu sürümde yok.</p>
<h3>Komisyon kararı (TLP-08, 09)</h3><select class="field" id="decSel" aria-label="Karar"><option value="">Karar bekleniyor</option><option ${r.decision==='Kabul'?'selected':''}>Kabul</option><option ${r.decision==='Ret'?'selected':''}>Ret</option></select><textarea class="field" id="decNote" rows="2" placeholder="Karar gerekçesi ve hakem görüşleri (Ret için zorunlu)" maxlength="2000">${esc(r.decisionNote)}</textarea><div class="dialog-actions">${r.decision==='Ret'&&!r.revisedId?'<button class="secondary" data-act="reviseNew">Revize başvuru oluştur</button>':''}<button class="secondary" data-act="decSave">Kararı kaydet</button></div>${r.revisedId?'<p class="note">Bu başvuru için revize başvuru oluşturuldu.</p>':''}
<details><summary>Destekli proje istisnası (TLP-10)</summary><label class="check"><input id="excOn" type="checkbox" ${r.exception.on?'checked':''}>Ulusal/uluslararası Ar-Ge destekli proje</label><label class="check"><input id="excDoc" type="checkbox" ${r.exception.doc?'checked':''}>Destek belgesi kontrol edildi</label><input class="field" id="excBy" placeholder="Onaylayan yetkili" value="${esc(r.exception.approver)}" maxlength="80"><div class="dialog-actions"><button class="secondary btn-sm" data-act="excSave">İstisnayı kaydet</button></div><p class="note">Üçü de tamamlanırsa hakem şartı yerine istisna geçerli olur; komisyon kararı yine gerekir.</p></details>`}
// Ofis/atölye tahsisi bölümü (TLP-11).
function secTahsis(r){
const sp=r.space&&spaces.find(s=>s.id===r.space.spaceId);
const free=spaces.filter(s=>!occupant(s.id));
const hist=r.spaceHistory.map(h=>`<div class="event"><span class="event-dot"></span><div><b>${esc(h.text)}</b><p>${trDate(h.t)}</p></div></div>`).join('');
const body=r.space?`<p>Tahsis: <b>${esc(sp?sp.name:'alan')}</b> · ${r.space.people} kişi · kişi başı ${(sp?sp.area/r.space.people:0).toFixed(1)} m² · ${trDate(r.space.date)}</p><div class="dialog-actions"><button class="secondary" data-act="relSpace">Tahsisi kaldır</button></div>`:(spaces.length?`<div class="inline-row"><select class="field" id="spSel" aria-label="Alan"><option value="">${free.length?'Boş alan seçin…':'Boş alan yok'}</option>${free.map(s=>`<option value="${esc(s.id)}">${esc(s.name)} · ${esc(s.kind)} · ${s.area} m²</option>`).join('')}</select><input class="field" id="spPeople" type="number" min="1" max="500" placeholder="Çalışan sayısı"></div><div class="dialog-actions"><button class="secondary" data-act="allocate">Tahsis et</button></div>`:'<p class="note">Alan envanteri boş. “Firmalar ve tahsis” sayfasından alan ekleyin.</p><button class="secondary btn-sm" data-act="goSpaces">Alan envanterine git</button>');
return `<h3>Ofis / atölye tahsisi (TLP-11)</h3><p class="note">Kişi başına en az ${rules.areaPerPerson} m² gerekir (Kural yönetiminden değişir).</p>${body}${hist?`<details><summary>Tahsis geçmişi</summary>${hist}</details>`:''}`}
// Firma kabul belgeleri (TLP-12, 13).
function secAccept(r){return `<h3>Firma statü dönüşümü ve kabul sonrası belgeler (TLP-12, 13)</h3>${ACCEPT_DOCS.map((s,i)=>`<label class="check"><input type="checkbox" data-change="acc" data-i="${i}" ${r.acceptDocs[i]?'checked':''}>${s}</label>`).join('')}<p class="note">Vergi dairesi/no, MERSİS, sicil, ortaklık ve adres bilgilerini “Belge inceleme” sayfasında Firma bilgileri belgesiyle kontrol edebilirsiniz.</p><button class="secondary btn-sm" data-act="goDocs">Belge inceleme sayfasına git</button>`}
// Aylık kontrol bölümü (TLP-14 … 19).
function secMonthly(r){
const m=mEntry(r,false);
let body;
if(!m)body=`<p class="note">Bu dönem henüz açılmadı.</p><div class="dialog-actions"><button class="secondary" data-act="monthOpen">${esc(monthLabel(viewMonth))} dönemini aç</button></div>`;
else{const locked=!!m.locked;body=`<label class="check"><input type="checkbox" data-change="noact" ${m.noActivity?'checked':''} ${locked?'disabled':''}>Bu dönemde hareketim yok beyanı (TLP-15)</label>${MITEMS.map(([k,t])=>`<label class="check"><input type="checkbox" data-change="mitem" data-k="${k}" ${m[k]?'checked':''} ${locked||m.noActivity?'disabled':''}>${t}</label>`).join('')}<p class="note">${monthCount(m)}/${MITEMS.length} tamamlandı${m.noActivity?' (hareketsizlik beyanı ile)':''}.</p>${locked?`<p><span class="badge">Dönem kilitli · ${trDate(m.locked)}</span></p>`:`<div class="dialog-actions"><button class="primary" data-act="monthLock" ${monthDone(m)?'':'disabled'}>Dönemi kilitle</button></div>`}`}
if(m){const history=m.deliveryHistory||[],last=history[history.length-1],disabled=m.locked?'disabled':'';
body+=`<h3>Dönem teslim karşılaştırması</h3><p>Personel sayısı ve bölge dışı saatleri karşılaştırın. Her yeniden teslim ayrı saklanır.</p>${[['refStaff','Sistem: personel sayısı'],['refHours','Sistem: bölge dışı saat'],['sentStaff','Teslim formu: personel sayısı'],['sentHours','Teslim formu: bölge dışı saat']].map(([k,label])=>`<label>${label}<input class="field" type="number" min="0" step="${k.includes('Hours')?'0.25':'1'}" id="${k}" value="${esc(last?.[k]??'')}" ${disabled}></label>`).join('')}<button class="secondary" data-act="deliveryCheck" ${disabled}>Teslimi karşılaştır ve kaydet</button>${history.slice().reverse().map(x=>`<p>${esc(x.at)} · ${esc(x.result)} · Personel ${esc(x.refStaff)}/${esc(x.sentStaff)}, dış süre ${esc(x.refHours)}/${esc(x.sentHours)} saat</p>`).join('')}`;}
return `<h3>Aylık kontrol (TLP-14 – 19)</h3><input class="field" type="month" data-change="viewMonth" value="${viewMonth}" aria-label="Dönem">${body}<p class="note" id="docsHint"></p><button class="secondary btn-sm" data-act="goDocs">Belge yükle / incele</button>`}
// Proje bitirme bölümü (TLP-20, 21).
function secFinish(r){
const act=activeRev(r).map(x=>`${esc(x.name)} (${esc(x.kind)})`).join(', ')||'İlk değerlendirmede atanmış hakem kaydı yok';
const f=r.finish,dis=r.closed?'disabled':'';
return `<h3>Bitirme hakemleri (TLP-20)</h3><p>İlk değerlendirme hakemleri: ${act}.</p><label class="check"><input id="finRev" type="checkbox" ${f.reviewersOk?'checked':''} ${dis}>Bitirme hakemleri belirlendi</label><textarea class="field" id="finRevNote" rows="2" placeholder="Ulaşılamayan hakem varsa: yetkili onaylı değişim ve gerekçe" maxlength="1000" ${dis}>${esc(f.reviewersNote)}</textarea>
<h3>Bitirme değerlendirmesi (TLP-21)</h3><div class="inline-row"><input class="field" id="finDate" type="date" value="${esc(f.date)}" aria-label="Toplantı tarihi" ${dis}><select class="field" id="finResult" aria-label="Karar" ${dis}><option value="">Karar bekleniyor</option><option ${f.result==='Başarılı'?'selected':''}>Başarılı</option><option ${f.result==='Başarısız'?'selected':''}>Başarısız</option></select></div><textarea class="field" id="finReason" rows="2" placeholder="Başarısızlık gerekçesi (başarısız için zorunlu)" maxlength="2000" ${dis}>${esc(f.reason)}</textarea>${r.closed?'':`<div class="dialog-actions"><button class="secondary" data-act="finishSave">Kaydet</button><button class="primary" data-act="finishClose">Süreci sonlandır</button></div>`}`}
// Başvuru geçmişi.
function secLog(r){return r.log.length?`<details><summary>Geçmiş (${r.log.length})</summary>${r.log.slice(0,30).map(h=>`<div class="event"><span class="event-dot"></span><div><b>${esc(h.text)}</b><p>${new Date(h.t).toLocaleString('tr-TR')}</p></div></div>`).join('')}</details>`:''}
// Aşamaya göre pencerenin gövdesi.
function bodyHTML(r){
const s=r.stage;let h='';
if(s===0)h+=secFee(r)+secDocs(r,true);
else if(s===1)h+=secDocs(r,true)+secRev(r);
else if(s===2)h+=secReview(r)+secRev(r)+secDocs(r,false);
else if(s===3)h+=secHakem(r)+secDocs(r,false);
else if(s===4)h+=secTahsis(r);
else if(s===5)h+=secAccept(r);
else if(s===6)h+=secMonthly(r);
else h+=secFinish(r);
return h+secLog(r)}
// Başvuru penceresini açar ve düğmelerini bağlar.
detail=function(id){
const r=records.find(x=>x.id===id);if(!r)return;ensure(r);r.status=statusOf(r);
const dlg=$('#detail'),keep=dlg.open?dlg.scrollTop:0;
dlg.innerHTML=headHTML(r)+todoHTML(r)+bodyHTML(r);
dlg.onclick=e=>{const b=e.target.closest('[data-act]');if(b&&act[b.dataset.act])act[b.dataset.act](r,b)};
dlg.onchange=e=>{const el=e.target.closest('[data-change]');if(el&&chg[el.dataset.change])chg[el.dataset.change](r,el)};
if(!dlg.open)dlg.showModal();
dlg.scrollTop=keep;
if(r.stage===6)docsHint(r)};
// Belge inceleme sayfasına yönlendirme ipucu.
async function docsHint(r){try{await status();const list=await api('/api/documents');const el=$('#docsHint');if(!el)return;const n=list.filter(d=>d.category==='monthly'&&normC(d.company)===normC(r.name)).length;el.textContent=n?`Sistemde bu firma için ${n} aylık rapor belgesi yüklü.`:'Sistemde bu firma için aylık rapor belgesi yüklenmemiş.'}catch{}}
const byId=(r,b)=>r.reviewers.find(x=>x.id===b.dataset.id);
const act={
close(){$('#detail').close()},
advance(r){advance(r)},back(r){goBack(r)},
goDocs(){$('#detail').close();page='documents';render()},
goSpaces(){$('#detail').close();page='companies';render()},
feeSave(r){const ok=$('#feeOk').checked,by=$('#feeBy').value.trim();if(ok&&!by){toast('Kontrolü yapan kişinin adını yazın.');return}r.fee={ok,by,note:$('#feeNote').value.trim(),at:ok?today():''};commit(r,ok?`Başvuru ücreti ve dekont doğrulandı (${by})`:'Ücret doğrulaması kaldırıldı')},
deliveryCheck(r){const m=mEntry(r,false);if(!m||m.locked)return;const x={at:new Date().toISOString()};for(const k of ['refStaff','refHours','sentStaff','sentHours']){const el=document.getElementById(k);if(!el.value||!el.checkValidity()||Number(el.value)>100000){toast('Dört alanı geçerli sayılarla doldurun.');return}x[k]=Number(el.value)}x.result=x.refStaff===x.sentStaff&&x.refHours===x.sentHours?'Uyumlu':'Fark var · düzeltme ve yeniden teslim gerekli';(m.deliveryHistory||=[]).push(x);commit(r,x.result)},
revAdd(r){const text=$('#revText').value.trim();if(!text){toast('Eksik maddeyi yazın.');return}r.revisions.push({id:uid(),text,due:$('#revDue').value,created:today(),notified:'',resolved:''});commit(r,`Eksiklik eklendi: ${text}`)},
revNotify(r,b){const x=r.revisions.find(v=>v.id===b.dataset.id);x.notified=today();commit(r,`Firmaya bildirim kaydedildi: ${x.text}`);toast('Bildirim firmanın paneline eklendi; e-posta gönderiliyor…');setTimeout(async()=>{try{const res=await api('/api/notify-firm',{id:r.id});toast(res.message)}catch(e){toast('Portala eklendi, e-posta gönderilemedi: '+e.message)}},900)},
revResolve(r,b){const x=r.revisions.find(v=>v.id===b.dataset.id);x.resolved=today();commit(r,`Eksiklik çözüldü: ${x.text}`)},
assign(r){const p=pool.find(v=>v.id===$('#poolSel').value);if(!p){toast('Havuzdan bir hakem seçin.');return}assignPool(r,p)},
addAssign(r){const name=$('#nrName').value.trim();if(!name){toast('Hakemin adını yazın.');return}const kind=$('#nrKind').value;let p=pool.find(v=>normC(v.name)===normC(name)&&v.kind===kind);if(!p){p={id:uid(),name,kind,field:$('#nrField').value.trim()};pool.push(p)}assignPool(r,p)},
rvAccept(r,b){const x=byId(r,b);x.state='Kabul etti';x.evalDue=addDays(today(),rules.evaluate);commit(r,`${x.name} hakemi kabul etti`)},
rvDecline(r,b){const x=byId(r,b);x.state='Reddetti';commit(r,`${x.name} hakemi reddetti; yeni hakem atanmalı`)},
rvReport(r,b){const x=byId(r,b);x.state='Rapor geldi';commit(r,`${x.name} hakem raporu geldi`)},
rvExtend(r,b){const x=byId(r,b),n=Math.max(1,Math.min(60,Number($('#ext-'+x.id).value)||0));if(x.state==='Atandı')x.acceptDue=addDays(x.acceptDue,n);else x.evalDue=addDays(x.evalDue,n);x.extended=(x.extended||0)+n;commit(r,`${x.name} için süre ${n} gün uzatıldı; hakeme bildirilecek`)},
rvRemind(r,b){const x=byId(r,b);addLog(r,`${x.name} için hatırlatma kaydedildi`);persist();toast('Hatırlatma kaydedildi. E-posta gönderimi bu sürümde yok.');detail(r.id)},
meetingSave(r){r.meeting={date:$('#mDate').value,link:$('#mLink').value.trim(),notes:$('#mNotes').value.trim()};commit(r,'Toplantı bilgisi kaydedildi')},
decSave(r){const v=$('#decSel').value,note=$('#decNote').value.trim();if(v==='Ret'&&!note){toast('Ret için gerekçe ve hakem görüşlerini yazın.');return}r.decision=v;r.decisionNote=note;commit(r,v?`Komisyon kararı: ${v}`:'Komisyon kararı kaldırıldı')},
reviseNew(r){const n=ensure({id:Date.now(),name:r.name,project:r.project+' (revize)',type:r.type,stage:0,status:'Eksik belge',due:'',docs:[false,false,false,false],parent:r.id});records.unshift(n);r.revisedId=n.id;addLog(n,`Ret sonrası revize başvuru olarak açıldı (önceki #ZT-${String(r.id).padStart(4,'0')})`);commit(r,'Revize başvuru oluşturuldu');toast('Revize başvuru oluşturuldu.')},
excSave(r){r.exception={on:$('#excOn').checked,doc:$('#excDoc').checked,approver:$('#excBy').value.trim()};commit(r,'Destekli proje istisnası bilgisi kaydedildi')},
allocate(r){const sp=spaces.find(s=>s.id===$('#spSel').value),n=Math.floor(Number($('#spPeople').value));if(!sp){toast('Bir alan seçin.');return}if(!(n>=1)){toast('Çalışan sayısını girin.');return}if(sp.area/n<rules.areaPerPerson){toast(`Kişi başı alan ${rules.areaPerPerson} m²'nin altında kalıyor (${(sp.area/n).toFixed(1)} m²).`);return}if(occupant(sp.id)){toast('Bu alan dolu.');return}r.space={spaceId:sp.id,people:n,date:today()};r.spaceHistory.unshift({t:today(),text:`Tahsis edildi: ${sp.name} (${n} kişi)`});commit(r,`${sp.name} alanı tahsis edildi`)},
relSpace(r){releaseSpace(r,'elle');commit(r,'Alan tahsisi kaldırıldı')},
monthOpen(r){mEntry(r,true);commit(r,`${monthLabel(viewMonth)} dönemi açıldı`)},
monthLock(r){const checks=mEntry(r,false)?.deliveryHistory||[];if(checks.length&&checks[checks.length-1].result!=='Uyumlu'){toast('Teslim farkını düzeltmeden dönem kilitlenemez.');return}const m=mEntry(r,false);if(!m||!monthDone(m)){toast('Dönemi kilitlemek için maddeler tamam olmalı.');return}m.locked=today();commit(r,`${monthLabel(viewMonth)} dönemi kilitlendi`)},
finishSave(r){readFinish(r);commit(r,'Bitirme bilgileri kaydedildi')},
finishClose(r){readFinish(r);if(!ready(r)){toast('Önce sonlandırma şartlarını tamamlayın.');detail(r.id);return}const f=r.finish;if(!f.result){toast('Bitirme kararını seçin.');detail(r.id);return}if(f.result==='Başarısız'&&!f.reason){toast('Başarısızlık gerekçesi zorunludur.');detail(r.id);return}r.closed={result:f.result,reason:f.reason,date:today()};releaseSpace(r,'proje sonlandı');commit(r,`Süreç sonlandırıldı: ${f.result}`)}};
// Bitirme formunu okur.
function readFinish(r){r.finish={reviewersOk:$('#finRev').checked,reviewersNote:$('#finRevNote').value.trim(),date:$('#finDate').value,result:$('#finResult').value,reason:$('#finReason').value.trim()}}
// Hakem havuzundan başvuruya hakem atar.
function assignPool(r,p){if(r.reviewers.some(x=>x.poolId===p.id)){toast('Bu hakem zaten atanmış.');return}r.reviewers.push({id:uid(),poolId:p.id,name:p.name,kind:p.kind,field:p.field||'',state:'Atandı',acceptDue:addDays(today(),rules.accept),evalDue:'',signed:false,extended:0});commit(r,`Hakem atandı: ${p.name} (${p.kind})`)}
const chg={
doc(r,el){r.docs[Number(el.dataset.i)]=el.checked;commit(r)},
acc(r,el){r.acceptDocs[Number(el.dataset.i)]=el.checked;commit(r)},
sign(r,el){const x=r.reviewers.find(v=>v.id===el.dataset.id);x.signed=el.checked;commit(r,`${x.name} raporu ${el.checked?'imzalı':'imzasız'} olarak işaretlendi`)},
noact(r,el){const m=mEntry(r,false);m.noActivity=el.checked;commit(r,el.checked?'Hareketsizlik beyanı işaretlendi':'Hareketsizlik beyanı kaldırıldı')},
mitem(r,el){const m=mEntry(r,false);m[el.dataset.k]=el.checked;commit(r)},
viewMonth(r,el){if(el.value)viewMonth=el.value;detail(r.id)}};

/* ---------- Sayfa içi paneller ---------- */
function spacePanel(){
const hist=records.flatMap(r=>r.spaceHistory.map(h=>({...h,who:r.name}))).sort((a,b)=>b.t.localeCompare(a.t)).slice(0,8);
const rowsHTML=spaces.map(s=>{const o=occupant(s.id);return `<tr><td>${esc(s.name)}</td><td>${esc(s.kind)}</td><td>${s.area} m²</td><td>${o?`<span class="badge orange">Dolu</span>`:'<span class="badge">Boş</span>'}</td><td>${o?`${esc(o.name)} · ${o.space.people} kişi · ${(s.area/o.space.people).toFixed(1)} m²/kişi`:'—'}</td><td>${o?`<button class="secondary btn-sm" data-act="spRelease" data-id="${s.id}">Boşalt</button>`:`<button class="secondary btn-sm" data-act="spDelete" data-id="${s.id}">Sil</button>`}</td></tr>`}).join('');
return `<section class="panel" id="spacePanel"><div class="panel-head"><div><h2>Alan envanteri ve tahsis</h2><p>Boş/dolu durum, kişi başına alan ve tahsis geçmişi (TLP-11)</p></div><span class="badge">Kişi başı en az ${rules.areaPerPerson} m²</span></div><div class="settings"><div class="inline-row"><input class="field" id="spName" placeholder="Alan adı, örn. Ofis A-101" maxlength="60"><select class="field" id="spKind" aria-label="Tür"><option>Ofis</option><option>Atölye</option></select><input class="field" id="spArea" type="number" min="1" max="10000" placeholder="m²"><button class="secondary" data-act="spAdd">Alan ekle</button></div></div>${spaces.length?`<div class="table-wrap"><table><thead><tr><th>ALAN</th><th>TÜR</th><th>M²</th><th>DURUM</th><th>TAHSİS</th><th></th></tr></thead><tbody>${rowsHTML}</tbody></table></div>`:'<div class="empty">Henüz alan eklenmedi.</div>'}${hist.length?`<div class="activity"><b style="font-size:12px">Tahsis geçmişi</b>${hist.map(h=>`<div class="event"><span class="event-dot"></span><div><b>${esc(h.who)}: ${esc(h.text)}</b><p>${trDate(h.t)}</p></div></div>`).join('')}</div>`:''}</section>`}
// Hakem havuzu listesi.
function poolPanel(){
const items=pool.map(p=>{const n=records.filter(r=>!r.closed&&r.reviewers.some(x=>x.poolId===p.id&&x.state!=='Reddetti'&&x.state!=='Rapor geldi')).length;return `<div class="rv-row"><div class="rv-main"><b>${esc(p.name)}</b> <small>${esc(p.kind)}${p.field?' · '+esc(p.field):''}</small> <span class="badge ${n?'blue':''}">${n} aktif atama</span></div><div class="rv-actions"><button class="secondary btn-sm" data-act="poolDel" data-id="${p.id}">Sil</button></div></div>`}).join('');
return `<section class="panel" id="poolPanel"><div class="panel-head"><div><h2>Hakem havuzu</h2><p>Uzmanlık ve tip bilgisiyle hakem önerisi için (TLP-05)</p></div><span class="badge">${pool.length} hakem</span></div><div class="settings"><div class="inline-row"><input class="field" id="plName" placeholder="Ad soyad" maxlength="80"><select class="field" id="plKind" aria-label="Tip"><option>Akademisyen</option><option>Özel sektör</option></select></div><div class="inline-row"><input class="field" id="plField" placeholder="Uzmanlık alanı, örn. robotik, görüntü işleme" maxlength="80"><button class="secondary" data-act="poolAdd">Havuza ekle</button></div>${items||'<p class="note">Havuz boş. Hakem ekleyin; atama sırasında uzmanlığı proje adıyla eşleşenler önerilir.</p>'}</div></section>`}
// Aylık kontroller sayfasındaki dönem tablosu.
function monthPanel(){
const list=records.filter(r=>r.stage===6&&!r.closed);
const rowsHTML=list.map(r=>{const m=r.monthly[viewMonth];return `<tr><td><div class="company"><span class="company-icon">${esc(r.name.slice(0,2).toUpperCase())}</span><div>${esc(r.name)}<small>${esc(r.project)}</small></div></div></td><td>${m?`${monthCount(m)}/${MITEMS.length}${m.noActivity?' (hareketsiz)':''}`:'—'}</td><td>${m?(m.locked?'<span class="badge">Kilitli</span>':'<span class="badge orange">Açık</span>'):'<span class="badge blue">Açılmadı</span>'}</td><td><button class="row-open" data-open="${r.id}" aria-label="${esc(r.name)} aç">↗</button></td></tr>`}).join('');
return `<section class="panel" id="monthPanel"><div class="panel-head"><div><h2>Dönem özeti</h2><p>Firma-dönem bazında rapor, süre ve muhasebe evrakı kontrolü</p></div><input type="month" id="monthPick" value="${viewMonth}" aria-label="Dönem"></div>${list.length?`<div class="table-wrap"><table><thead><tr><th>FİRMA / PROJE</th><th>TAMAMLANAN</th><th>DÖNEM</th><th></th></tr></thead><tbody>${rowsHTML}</tbody></table></div>`:'<div class="empty">Aylık kontrol aşamasında firma yok.</div>'}</section>`}
// Biten projeler listesi.
function closedPanel(){
const list=records.filter(r=>r.closed);if(!list.length)return '';
return `<section class="panel"><div class="panel-head"><h2>Sonuçlanan projeler</h2></div><div class="settings">${list.map(r=>`<div class="rv-row"><div class="rv-main"><b>${esc(r.name)}</b> <small>${esc(r.project)}</small> <span class="badge ${r.closed.result==='Başarılı'?'':'red'}">${esc(r.closed.result)}</span><small> ${trDate(r.closed.date)}${r.closed.reason?' · '+esc(r.closed.reason):''}</small></div></div>`).join('')}</div></section>`}
const panelAct={
spAdd(){const name=$('#spName').value.trim(),area=Number($('#spArea').value);if(!name||!(area>0)){toast('Alan adı ve m² girin.');return}if(spaces.some(s=>normC(s.name)===normC(name))){toast('Bu adda bir alan zaten var.');return}spaces.push({id:uid(),name,kind:$('#spKind').value,area});event(`Alan eklendi: ${name} (${area} m²)`);render()},
spDelete(b){spaces=spaces.filter(s=>s.id!==b.dataset.id);persist();render()},
spRelease(b){const r=occupant(b.dataset.id);if(r){releaseSpace(r,'elle');addLog(r,'Alan tahsisi kaldırıldı')}persist();render()},
poolAdd(){const name=$('#plName').value.trim();if(!name){toast('Hakemin adını yazın.');return}const kind=$('#plKind').value;if(pool.some(p=>normC(p.name)===normC(name)&&p.kind===kind)){toast('Bu hakem havuzda zaten var.');return}pool.push({id:uid(),name,kind,field:$('#plField').value.trim()});event(`Hakem havuzuna eklendi: ${name}`);render()},
poolDel(b){pool=pool.filter(p=>p.id!==b.dataset.id);persist();render()}};
// Panel düğmelerini bağlar.
function wirePanel(id){const el=document.getElementById(id);if(!el)return;el.onclick=e=>{const b=e.target.closest('[data-act]');if(b&&panelAct[b.dataset.act])panelAct[b.dataset.act](b)}}

/* ---------- Kural yönetimi ---------- */
function settingsHTML(){
return `<section class="panel"><div class="panel-head"><h2>Süre ve iş akışı kuralları</h2><span class="badge">TLP-04 / 07 / 11 / 24</span></div><form id="ruleform" class="settings"><p>Süreler ve alan sınırı tüm süreçlerde bu değerlerle hesaplanır. Her değişiklik, onaylayan kişiyle birlikte geçmişe yazılır.</p>
<label>Ön inceleme hedefi (gün)<input name="review" type="number" min="1" max="365" value="${rules.review}" required></label>
<label>Hakem kabul süresi (gün)<input name="accept" type="number" min="1" max="365" value="${rules.accept}" required></label>
<label>Hakem değerlendirme süresi (gün)<input name="evaluate" type="number" min="1" max="365" value="${rules.evaluate}" required></label>
<label>Gün türü<select name="dayType"><option value="business" ${rules.dayType==='business'?'selected':''}>İş günü (hafta sonu hariç)</option><option value="calendar" ${rules.dayType==='calendar'?'selected':''}>Takvim günü</option></select></label>
<label>Kişi başına en az alan (m²)<input name="areaPerPerson" type="number" min="1" max="100" step="0.5" value="${rules.areaPerPerson}" required></label>
<label>Değişikliği onaylayan<input name="approver" type="text" maxlength="80" required placeholder="Ad soyad" style="width:200px"></label><label>Yürürlük tarihi<input name="effective" type="date" required value="${today()}" min="${today()}"></label>
<p>Hakem kuralı: Kuluçka için 1 akademisyen; diğer projeler için 2 akademisyen + 1 özel sektör hakemi.</p><p class="note">İş günü hesabında hafta sonları ve aşağıdaki resmî tatil listesi atlanır. Yeni süreler yürürlük tarihinden sonra başlayan aşamalara uygulanır; ileri bir tarih seçerseniz değişiklik o gün kendiliğinden yürürlüğe girer.</p><button class="primary">Kuralları kaydet</button></form></section>
<section class="panel"><div class="panel-head"><h2>Değişiklik geçmişi</h2><span class="badge">${ruleLog.length} kayıt</span></div><div class="settings">${ruleLog.length?ruleLog.slice(0,10).map(l=>`<div class="event"><span class="event-dot"></span><div><b>${esc(l.changes.join('; '))}</b><p>${new Date(l.at).toLocaleString('tr-TR')} · Onaylayan: ${esc(l.by)}</p></div></div>`).join(''):'<p class="note">Henüz değişiklik yapılmadı.</p>'}</div></section>`}
// "Veri ve yedek" paneli.
function dataPanelHTML(){
return `<section class="panel" id="dataPanel"><div class="panel-head"><div><h2>Veri ve yedek</h2><p>Süreç verilerinin saklandığı yer</p></div><span class="badge ${dbMode?'':'orange'}">${dbMode?'Veritabanı ('+dbLabel+')':'Yalnızca bu tarayıcı'}</span></div><div class="settings"><p>${dbMode?`Veriler ${dbLabel} veritabanında saklanır (sürüm ${dbVersion}). Değişiklikler birkaç saniye içinde yazılır.`:'Veritabanı sunucusuna bağlanılamadı; veriler yalnızca bu tarayıcıda tutuluyor. Baslat.ps1 ile sunucuyu çalıştırıp sayfayı yenileyin; tarayıcıdaki verileriniz otomatik aktarılır.'}</p><p class="note">${records.length} başvuru · ${spaces.length} alan · ${pool.length} hakem</p><div class="dialog-actions" style="justify-content:flex-start"><button class="secondary" data-act="exportJson">JSON yedeği indir</button><button class="secondary" data-act="demoLoad">Örnek veri yükle</button><button class="secondary" data-act="demoClear">Örnek verileri sil</button></div><p class="note">Örnek veriler kurgusaldır ve “örnek” olarak işaretlenir; tek tıkla silinir, gerçek kayıtlarınıza dokunulmaz.</p></div></section>`}
const dataAct={
exportJson(){const u=URL.createObjectURL(new Blob([JSON.stringify(stateOut(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='agent-yedek-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);toast('Yedek indirildi.')},
demoLoad(){if(typeof loadDemo!=='function'){toast('Örnek veri modülü yüklenemedi.');return}if(records.some(r=>r.demo)){toast('Örnek veriler zaten yüklü.');return}loadDemo();persist();toast('Örnek veriler yüklendi.');render()},
demoClear(){if(typeof clearDemo!=='function'){toast('Örnek veri modülü yüklenemedi.');return}const n=clearDemo();persist();toast(n?'Örnek veriler silindi.':'Silinecek örnek veri yok.');render()}};
// Kuralları onaylayanla ve yürürlük tarihiyle kaydeder.
function saveRules(e){
e.preventDefault();const f=new FormData(e.target),next={...rules};
['review','accept','evaluate','areaPerPerson'].forEach(k=>next[k]=Number(f.get(k)));next.dayType=f.get('dayType');
const names={review:'Ön inceleme',accept:'Hakem kabul',evaluate:'Hakem değerlendirme',areaPerPerson:'Kişi başı alan',dayType:'Gün türü'};
const unit={review:' gün',accept:' gün',evaluate:' gün',areaPerPerson:' m²',dayType:''};
const label=(k,v)=>k==='dayType'?(v==='business'?'iş günü':'takvim günü'):v+unit[k];
const changes=Object.keys(names).filter(k=>next[k]!==rules[k]).map(k=>`${names[k]}: ${label(k,rules[k])} → ${label(k,next[k])}`);
if(!changes.length){toast('Değişen bir kural yok.');return}
const by=String(f.get('approver')).trim(),eff=String(f.get('effective')||today());
if(eff>today()){const values=Object.fromEntries(Object.keys(names).map(k=>[k,next[k]]));
rules={...rules,pending:[...(rules.pending||[]).filter(p=>p.from!==eff),{from:eff,values,by,changes}].sort((a,b)=>a.from<b.from?-1:1)};
ruleLog.unshift({at:new Date().toISOString(),by,changes:[trDate(eff)+' tarihinde yürürlüğe girecek: '+changes.join('; ')]});
event('Kural değişikliği planlandı ('+trDate(eff)+')');persist();toast('Değişiklik '+trDate(eff)+' tarihinde yürürlüğe girecek.');render();return}
rules=next;ruleLog.unshift({at:new Date().toISOString(),by,changes:[...changes,'Yürürlük: '+trDate(eff)]});
event('Süre ve alan kuralları güncellendi');persist();toast('Kurallar kaydedildi.');render()}

/* ---------- Sayfa çizimi ---------- */
const baseRender=render;
// Süreç sayfalarını çizer.
render=function(){
if(dbLoading){nav();$('#content').innerHTML=skeletonHTML();return}
refreshAll();
const dateEl=document.querySelector('.header-right > span:not(.demo):not(.db-chip)');if(dateEl)dateEl.textContent=new Date().toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'});
if(page==='settings'){
nav();const m=menus.find(x=>x[0]==='settings');$('#crumb').textContent=m[2];$('#title').textContent=m[2];$('#subtitle').textContent='Süre, alan ve iş akışı kurallarını yönetin; her değişiklik kayda geçer.';
$('#content').innerHTML=settingsHTML()+dataPanelHTML();$('#ruleform').onsubmit=saveRules;
$('#dataPanel').onclick=e=>{const b=e.target.closest('[data-act]');if(b&&dataAct[b.dataset.act])dataAct[b.dataset.act]()};return}
baseRender();
const left=document.querySelector('#content .grid > div:first-child');
if(left){
if(page==='companies')left.insertAdjacentHTML('beforeend',spacePanel());
if(page==='reviewers')left.insertAdjacentHTML('beforeend',poolPanel());
if(page==='monthly')left.insertAdjacentHTML('beforeend',monthPanel());
if(page==='finish')left.insertAdjacentHTML('beforeend',closedPanel())}
wirePanel('spacePanel');wirePanel('poolPanel');
const mp=$('#monthPick');if(mp){mp.onchange=()=>{if(mp.value){viewMonth=mp.value;render()}};document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>detail(Number(b.dataset.open)))}
const o=document.querySelector('.occupancy');
if(o){const t=totalArea(),u=usedArea(),pct=t?Math.round(u/t*100):0;o.querySelector('div:first-child span').textContent=t?pct+'%':'—';o.querySelector('.bar span').style.width=pct+'%';o.querySelector('p').textContent=t?`${u} / ${t} m² dolu · ${spaces.length} alan`:'Henüz alan envanteri girilmedi.'}
const flt=$('#filter');if(flt)['Reddedildi','Başarısız'].forEach(s=>{if(![...flt.options].some(x=>x.value===s)){const op=document.createElement('option');op.textContent=s;flt.appendChild(op)}});
document.querySelectorAll('.agent .panel-head .badge').forEach(b=>{if(b.textContent==='Demo')b.textContent='Kural tabanlı'});
document.querySelectorAll('.agent-foot').forEach(el=>{el.textContent='Kural tabanlı kontrol · İşlemler onayınıza sunulur'});
if(page==='agent')mountAiAgent()};
// Kontrol agentı kartını yerleştirir.
async function mountAiAgent(){
const left=document.querySelector('#content .grid > div:first-child');if(!left)return;
try{const s=await status();if(page!=='agent'||$('#agentPanel'))return;agentInfo=s;mountAgent();await agentRefresh()}
catch(e){if(page==='agent'&&!$('#agentPanel'))left.insertAdjacentHTML('beforeend',`<section class="panel"><div class="panel-head"><h2>Yapay zekâ agentı</h2><span class="badge orange">Sunucu yok</span></div><div class="settings"><p>Yapay zekâ agentı belge verilerini kullanır. Baslat.ps1 ile yerel sunucuyu çalıştırın.</p></div></section>`)}}
