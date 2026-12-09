/* Firma kontrol agentı ve belge karşılaştırma. documents.js'den sonra yüklenir; onu değiştirmeden genişletir. */
let agentInfo={provider:'',configured:false},agentRuns=[],agentTasks=[],scopeDocs=[];
const providerName=p=>{const L={gemini:'Google Gemini',groq:'Groq',ollama:'Ollama (yerel)'};return String(p||'').split('>').map(x=>L[x]).filter(Boolean).join(' → ')||'Yapay zekâ'};
const sameCompany=(a,b)=>String(a).trim().toLocaleLowerCase('tr-TR')===String(b).trim().toLocaleLowerCase('tr-TR');
const h3style='style="font-size:13px;margin:22px 0 8px"';

const _documentPage=documentPage;
// Belge sayfasına kontrol agentı bölümünü ekler.
documentPage=function(s){_documentPage(s);agentInfo=s;mountAgent()};
const _refreshDocuments=refreshDocuments;
refreshDocuments=async function(){await _refreshDocuments();await agentRefresh()};

/* ---------- Firma kontrol agentı ---------- */
function mountAgent(){
const col=document.querySelector('#content .grid > div:first-child');if(!col)return;
const label=providerName(agentInfo.provider);
col.insertAdjacentHTML('beforeend',`<section class="panel agent" id="agentPanel"><div class="panel-head"><div class="agent-title"><span class="agent-icon">✧</span><div><h2>Firma kontrol agentı</h2><p>Başvurunun belge durumunu görün veya firma genelinde kontrol yapın.</p></div></div><span class="badge ${agentInfo.configured?'':'orange'}">${agentInfo.configured?'AI hazır':'AI bağlantısı yok'}</span></div><div class="agent-body"><p>Eksik maddeleri ve belgeler arası tutarsızlıkları bulur, firmaya gidecek bildirim taslağını yazar ve takip görevi önerir. Karar vermez; sonuçları siz değerlendirirsiniz.</p><select id="agentCompany" style="width:100%" aria-label="Kontrol kapsamı"></select><div id="coverage" aria-live="polite"></div><p>Bu işlem, seçilen firma veya başvuru kapsamındaki metinli belgeleri ${label} API servisine gönderir ve API kullanımı ücret doğurabilir. Taranmış belgeler dahil edilmez.</p><label class="check"><input id="agentConsent" type="checkbox">Seçili kapsamdaki belge metinlerinin ${label} servisine gönderilmesini onaylıyorum.</label><button class="primary" id="agentRun" type="button" ${agentInfo.configured?'':'disabled'}>✧ Agent'ı çalıştır</button><p id="agentStatus" role="status"></p><div id="agentResult"></div><h3 ${h3style}>Takip görevleri</h3><div id="agentTasks"></div></div></section>`);
$('#agentRun').onclick=runAgent;$('#agentCompany').onchange=showAgentRun}

// Agent çalıştırma geçmişini yükler.
async function agentRefresh(){
if(!$('#agentCompany'))return;
const [docs,runs,tasks]=await Promise.all([api('/api/documents'),api('/api/agent-runs'),api('/api/agent-tasks')]);
if(!$('#agentCompany'))return;
scopeDocs=docs.filter(d=>!d.next_id);agentRuns=runs;agentTasks=tasks;
const sel=$('#agentCompany'),prev=sel.value;
const names=[...new Map(docs.map(d=>[d.company.trim().toLocaleLowerCase('tr-TR'),d.company.trim()])).values()];
sel.innerHTML=names.length?names.map(n=>`<option>${esc(n)}</option>`).join(''):'<option value="">Önce belge yükleyin</option>';
for(const opt of sel.options){if(opt.value){opt.value='firm:'+opt.value;opt.textContent='Firma geneli: '+opt.textContent}}
for(const r of records)sel.add(new Option('Başvuru: '+r.name+' · '+r.project+' (#'+r.id+')','app:'+r.id));
if(prev&&[...sel.options].some(o=>o.value===prev))sel.value=prev;else if(records.length)sel.value='app:'+records[0].id;
renderAgentTasks();showAgentRun()}

// Agent'ın inceleyeceği firma/başvuru seçimi.
function agentScope(){const value=$('#agentCompany').value;if(value.startsWith('app:')){const id=Number(value.slice(4));return {company:records.find(r=>Number(r.id)===id)?.name||'',application_id:id}}return {company:value.slice(5),application_id:null}}
// Bir agent çalıştırmasının sonucunu gösterir.
function showAgentRun(){
const box=$('#agentResult');if(!box)return;
const scope=agentScope(),run=agentRuns.find(r=>scope.application_id?r.result.application_id===scope.application_id:!r.result.application_id&&sameCompany(r.company,scope.company));
const rec=records.find(x=>x.id===scope.application_id),subset=scopeDocs.filter(d=>rec?Number(d.application_id)===rec.id:sameCompany(d.company,scope.company));
const expected=rec?agentInfo.stage_documents?.[rec.stage]:agentInfo.firm_documents;
const coverage=$('#coverage');
if(coverage)coverage.innerHTML=expected&&scope.company?`<h3>Belge kontrol listesi</h3><p>${rec?esc(stages[rec.stage]):'Firma geneli'} · Taslak kontrol listesi</p>${[...new Set([...expected,...subset.map(d=>d.category)])].map(k=>{const group=subset.filter(d=>d.category===k), scans=group.filter(d=>d.scanned).length;return `<div class="finding"><b>${esc(agentInfo.document_labels[k]||k)}</b><p>${!group.length?'Eksik — yüklenmedi':[group.length>scans?(group.length-scans)+' metinli belge · toplu incelemeye hazır':'',scans?scans+' taranmış belge · toplu incelemede okunmaz':''].filter(Boolean).join('; ')}</p></div>`}).join('')}`:'';
box.innerHTML=run?renderAgentResult(run):'<p>Bu firma için agent henüz çalıştırılmadı.</p>';
const save=$('#saveAgentTasks');if(save)save.onclick=saveAgentTasks;
const copy=$('#copyNotice');if(copy)copy.onclick=async()=>{try{await navigator.clipboard.writeText($('#noticeText').value);toast('Taslak kopyalandı.')}catch{$('#noticeText').select();toast('Kopyalanamadı; metni elle seçip kopyalayın.')}}}

// Eksikler, belirsizler, firma yazısı ve görevler.
function renderAgentResult(run){
const r=run.result;
const miss=r.missing_documents.length?`<p><span class="badge orange">Eksik belge türü</span> ${esc(r.missing_documents.join(', '))}</p>`:'';
const skip=r.scanned_skipped.length?`<p><small>Taranmış olduğu için dahil edilmedi: ${esc(r.scanned_skipped.join(', '))}</small></p>`:'';
const gaps=r.gaps.length?r.gaps.map(g=>`<div class="finding"><b>${esc(g.doc)} · ${esc(g.item)}</b><p>${esc(g.reason)}</p></div>`).join(''):'<p>Belgelerde eksik veya belirsiz madde bulunmadı.</p>';
const inc=r.inconsistencies.length?`<h3 ${h3style}>Belgeler arası tutarsızlıklar</h3>`+r.inconsistencies.map(i=>`<div class="finding"><b>${esc(i.topic)}</b><p>${esc(i.detail)}</p></div>`).join(''):'';
const notice=r.notice_draft?`<details><summary>Firmaya bildirim taslağı</summary><textarea id="noticeText" readonly rows="10" style="width:100%;margin-top:10px" aria-label="Bildirim taslağı">${esc(r.notice_draft)}</textarea><div class="dialog-actions"><button type="button" class="secondary" id="copyNotice">Kopyala</button></div><p>Taslak firmaya gönderilmedi; göndermeden önce kontrol edin.</p></details>`:'';
const tasks=r.tasks.length?`<h3 ${h3style}>Önerilen görevler</h3>${r.tasks.map(t=>`<label class="check"><input type="checkbox" data-suggested value="${esc(t)}" checked>${esc(t)}</label>`).join('')}<div class="dialog-actions" style="justify-content:flex-start"><button type="button" class="secondary" id="saveAgentTasks">Seçili görevleri kaydet</button></div>`:'';
return `<p>${esc(r.summary)}</p>${miss}${skip}<h3 ${h3style}>Eksik ve belirsiz maddeler</h3>${gaps}${inc}${notice}${tasks}<p><small>${esc(new Date(run.created).toLocaleString('tr-TR'))} · ${esc(r.model)} · ${r.documents.length} belge</small></p>`}

// Kontrol agentını çalıştırır (/api/agent).
async function runAgent(){
const scope=agentScope(),company=scope.company,st=$('#agentStatus'),btn=$('#agentRun');
if(!company){st.textContent='Önce bir firma seçin.';return}
if(!$('#agentConsent').checked){st.textContent='Gönderim onayını işaretleyin.';return}
btn.disabled=true;st.textContent='Agent çalışıyor. Bu işlem bir dakika sürebilir…';
try{const run=await api('/api/agent',{...scope,consent:true,provider:agentInfo.provider});agentRuns=[run,...agentRuns];st.textContent='Agent tamamlandı. Sonuçları gözden geçirin.';showAgentRun()}
catch(e){st.textContent=e.message}finally{btn.disabled=false}}

// Seçilen önerileri takip görevi olarak kaydeder.
async function saveAgentTasks(){
const picked=[...document.querySelectorAll('[data-suggested]:checked')].map(i=>i.value);
if(!picked.length){toast('Kaydedilecek görev seçilmedi.');return}
try{await api('/api/agent-tasks',{...agentScope(),company:agentScope().company||$('#agentCompany').selectedOptions[0].textContent,tasks:picked});agentTasks=await api('/api/agent-tasks');renderAgentTasks();toast('Görevler kaydedildi.')}catch(e){toast(e.message)}}

// Açık görev listesi.
function renderAgentTasks(){
const box=$('#agentTasks');if(!box)return;
box.innerHTML=agentTasks.length?agentTasks.map(t=>`<label class="check"><input type="checkbox" data-done="${esc(t.id)}" ${t.done?'checked':''}><span${t.done?' style="text-decoration:line-through;opacity:.6"':''}>${esc(t.text)} <small>· ${esc(t.company)}</small></span></label>`).join(''):'<p>Henüz takip görevi yok.</p>';
box.querySelectorAll('[data-done]').forEach(i=>i.onchange=async()=>{try{await api('/api/agent-task-done',{id:i.dataset.done,done:i.checked});agentTasks=await api('/api/agent-tasks');renderAgentTasks()}catch(e){toast(e.message)}})}

/* ---------- Belge karşılaştırma (belge penceresinde) ---------- */
async function mountCompare(id,host){
if(!host)return;
let d,list,s;try{[d,list,s]=await Promise.all([api('/api/documents/'+id),api('/api/documents'),status()])}catch{return}
const label=providerName(s.provider);
const others=list.filter(x=>x.id!==id&&!x.scanned).sort((x,y)=>(sameCompany(y.company,d.company)?1:0)-(sameCompany(x.company,d.company)?1:0));
let html='';
if(d.scanned)html+='<p>Taranmış belgeler karşılaştırılamaz.</p>';
else if(!others.length)html+='<p>Karşılaştırmak için metinli en az bir belge daha yükleyin.</p>';
else if(!s.configured)html+='<p class="badge orange">Önce AI bağlantısı menüsünden anahtarınızı tanımlayın.</p>';
else html+=`<p>Bu belgeyi başka bir belgeyle karşılaştırın (örneğin rapor ile başvuru formu). İki belgenin metni ${label} servisine gönderilir ve API kullanımı ücret doğurabilir.</p><select id="compareWith" style="width:100%" aria-label="Karşılaştırılacak belge">${others.map(o=>`<option value="${esc(o.id)}">${esc(o.name)} · ${esc(o.company)}</option>`).join('')}</select><label class="check"><input id="compareConsent" type="checkbox">İki belge metninin ${label} servisine gönderilmesini onaylıyorum.</label><button class="secondary" id="compareRun" type="button">Karşılaştır</button><p id="compareStatus" role="status"></p><div id="compareResult"></div>`;
host.innerHTML=html;
const run=$('#compareRun');if(!run)return;
run.onclick=async()=>{const st=$('#compareStatus');if(!$('#compareConsent').checked){st.textContent='Gönderim onayını işaretleyin.';return}
run.disabled=true;st.textContent='Belgeler karşılaştırılıyor. Bu işlem bir dakika sürebilir…';
try{const r=await api('/api/compare',{a:id,b:$('#compareWith').value,consent:true,provider:s.provider});$('#compareResult').innerHTML=renderCompare(r.result);st.textContent='Karşılaştırma tamamlandı.'}
catch(e){st.textContent=e.message}finally{run.disabled=false}}}

// Karşılaştırma sonuçları (alıntılarıyla).
function renderCompare(r){
const q=(label,text,v)=>text?`<blockquote><b>${label}:</b> ${esc(text)}</blockquote><small>${v===true?'Alıntı belgede doğrulandı.':v===false?'Alıntı birebir doğrulanamadı; kaynaktan kontrol edin.':''}</small>`:'';
const diffs=r.differences.length?r.differences.map(f=>`<div class="finding"><div><b>${esc(f.topic)}</b><span class="badge ${f.kind==='Çelişki'?'red':'orange'}">${esc(f.kind)}</span></div>${q('A',f.quote_a,f.verified_a)}${q('B',f.quote_b,f.verified_b)}<p>${esc(f.note)}</p></div>`).join(''):'<p>Anlamlı bir fark bulunamadı.</p>';
return `<div class="ai-result"><p>${esc(r.summary)}</p>${diffs}<small>A: ${esc(r.a)} · B: ${esc(r.b)}</small></div>`}
