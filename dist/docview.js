/* Belge penceresi: sekmeli ve sade görünüm. documents.js'deki openDocument'ın yerini alır. */
const docTabs=[['results','Sonuçlar'],['text','Metin'],['compare','Karşılaştır'],['decision','Karar']];
const statusClass=s=>s==='Bulundu'?'':s==='Eksik'?'red':'orange';

// Hızlı kontrol ve yapay zekâ bulgularını tek listede birleştirir.
function mergedFindings(d){
const local=d.report||[],ai=d.ai?d.ai.findings:[];
const order=[...new Set([...(ai.length?ai.map(f=>f.title):[]),...local.map(f=>f.title)])];
return order.map(t=>({title:t,local:local.find(f=>f.title===t),ai:ai.find(f=>f.title===t)}))}

// Tek bulgu satırı: durum, alıntı, doğrulama.
function findingRow(r){
const f=r.ai,l=r.local;
const status=f?f.status:(l?l.status:'');
const cls=f?statusClass(f.status):(l&&l.evidence?'':'orange');
const note=f?f.note:(l?l.note:'');
const evidence=f?f.evidence:(l?l.evidence:'');
let verify='';
if(f&&f.evidence)verify=f.verified_quote===null?'Taranmış belge: alıntıyı görselden kontrol edin.':f.verified_quote?'Alıntı belgede doğrulandı.':'Alıntı birebir doğrulanamadı; kaynaktan kontrol edin.';
return `<div class="result-row"><div class="result-main"><b>${esc(r.title)}</b><span class="badge ${cls}">${esc(status||'—')}</span></div><p>${esc(note)}</p>${evidence?`<details><summary>Kaynak alıntı</summary><blockquote>${esc(evidence)}</blockquote>${verify?`<small>${esc(verify)}</small>`:''}</details>`:''}</div>`}

openDocument=async function(id,tab){
const d=await api('/api/documents/'+id),s=await status();
const dialog=$('#detail'),label=providerName(s.provider),rows=mergedFindings(d);
const active=tab||'results';
dialog.onclick=null;dialog.onchange=null;
const counts={};rows.forEach(r=>{const k=r.ai?r.ai.status:(r.local&&r.local.evidence?'Bulundu':'Belirsiz');counts[k]=(counts[k]||0)+1});
const countBadges=['Bulundu','Eksik','Belirsiz'].filter(k=>counts[k]).map(k=>`<span class="badge ${statusClass(k)}">${counts[k]} ${k.toLocaleLowerCase('tr-TR')}</span>`).join(' ');
const aiBox=s.configured?`<div class="ai-box"><label class="check"><input id="aiConsent" type="checkbox">${d.scanned?'Belge dosyasının':'Belge metninin'} ${esc(label)} servisine gönderilmesini onaylıyorum (API kullanımı ücret doğurabilir).</label><button class="primary" id="analyzeDocument" type="button">${d.ai?'Yeniden incele':'✧ Yapay zekâyla incele'}</button><div class="progress" id="analysisProgress" hidden><div class="progress-bar"></div></div><p id="analysisStatus" role="status"></p></div>`:'<p><span class="badge orange">Yapay zekâ için önce AI bağlantısı menüsünden anahtarınızı tanımlayın.</span></p>';
const banner=d.ai?`<p class="note">Sonuçlar yapay zekâ çıktısıdır (${esc(d.ai.model||'')}); kaynak alıntılarını kontrol edin. Kabul/ret kararı vermez.</p>`:'<div class="banner">Şimdilik yalnızca <b>hızlı kontrol</b> (kelime eşleşmesi) gösteriliyor. Belgenin tamlığını kanıtlamaz; daha güvenilir sonuç için yapay zekâ incelemesini çalıştırın.</div>';
dialog.innerHTML=`<button class="close" aria-label="Kapat">×</button><div class="eyebrow">BELGE İNCELEME</div><h2 style="margin-top:12px;overflow-wrap:anywhere">${esc(d.name)}</h2><p class="doc-meta">${esc(d.company)} · ${esc(typeLabels[d.category]||'')} · ${d.scanned?'Taranmış / görsel belge':d.text.length.toLocaleString('tr-TR')+' karakter'}</p><div class="doc-badges"><span id="docReviewBadge" class="badge ${d.review==='Revizyon gerekli'?'orange':''}">${esc(d.review||'İnceleme bekliyor')}</span><span class="badge ${d.ai?'':'orange'}">${d.ai?'AI incelendi':'AI incelemesi yok'}</span>${countBadges}</div>
<div class="doc-tabs" role="tablist">${docTabs.map(([k,t])=>`<button type="button" class="doc-tab ${k===active?'active':''}" data-tab="${k}" role="tab">${t}</button>`).join('')}</div>
<div class="pane" data-pane="results" ${active==='results'?'':'hidden'}>${banner}${d.ai?`<p class="ai-summary">${esc(d.ai.summary)}</p>`:aiBox}${rows.map(findingRow).join('')}${d.ai?aiBox:''}</div>
<div class="pane" data-pane="text" ${active==='text'?'':'hidden'}>${d.scanned?'<p>Taranmış veya görsel belgede yerel olarak metin çıkarılamadı. Yapay zekâ dosyayı doğrudan okur.</p>':`<pre class="extracted">${esc(d.text)}</pre>`}</div>
<div class="pane" data-pane="compare" ${active==='compare'?'':'hidden'}><div id="compareHost"></div></div>
<div class="pane" data-pane="decision" ${active==='decision'?'':'hidden'}><p>Sonucu ve notunuzu kaydedin. Karar yapay zekânın değil, sizindir.</p><select id="reviewState" aria-label="İnceleme sonucu" style="width:100%"><option>İncelendi</option><option>Revizyon gerekli</option></select><textarea id="reviewNote" placeholder="İnceleme notu / revizyon gerekçesi" aria-label="İnceleme notu" maxlength="3000" rows="4" style="width:100%;margin-top:12px">${esc(d.note)}</textarea><div class="dialog-actions"><button type="button" class="secondary" id="downloadReport">Raporu indir</button><button class="primary" id="saveReview" type="button">Sonucu kaydet</button></div><p id="reviewStatus" role="status"></p></div>`;
const pane=dialog.querySelector('[data-pane="decision"]');
const versions=document.createElement('section');pane.append(versions);
versions.innerHTML='<h3>Belge sürümleri</h3>'+ (d.previous_id?'<button class="secondary" data-version="previous_id">Önceki teslimi aç</button> ':'')+(d.next_id?'<button class="secondary" data-version="next_id">Sonraki teslimi aç</button>':'');
versions.querySelectorAll('[data-version]').forEach(b=>b.onclick=()=>openDocument(d[b.dataset.version],'decision'));
if(d.next_id){$('#saveReview').disabled=true;$('#reviewNote').readOnly=true;$('#reviewState').disabled=true}
if(!d.next_id&&d.review==='Revizyon gerekli'&&d.application_id){
 versions.insertAdjacentHTML('beforeend','<label>Düzeltilmiş dosya<input type="file" id="revisionFile" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp"></label><button class="primary" id="submitRevision">Yeni sürümü teslim et</button>');
 $('#submitRevision').onclick=async e=>{const b=e.currentTarget,f=$('#revisionFile').files[0],st=$('#reviewStatus');if(!f||f.size>10485760){st.textContent='En fazla 10 MB olan düzeltilmiş dosyayı seçin.';return}b.disabled=true;try{const data=await new Promise((ok,fail)=>{const rd=new FileReader();rd.onload=()=>ok(rd.result.split(',')[1]);rd.onerror=fail;rd.readAsDataURL(f)});const saved=await api('/api/documents',{application_id:d.application_id,category:d.category,previous_id:id,name:f.name,data});await refreshDocuments();await openDocument(saved.id,'decision');$('#reviewStatus').textContent='Yeni teslim kaydedildi. Önceki sürüm ve revizyon gerekçesi korundu.'}catch(err){st.textContent=err.message;b.disabled=false}}}
dialog.querySelector('.close').onclick=()=>dialog.close();
if(d.review)$('#reviewState').value=d.review;
dialog.querySelectorAll('.doc-tab').forEach(t=>t.onclick=()=>{dialog.querySelectorAll('.doc-tab').forEach(x=>x.classList.toggle('active',x===t));dialog.querySelectorAll('.pane').forEach(p=>p.hidden=p.dataset.pane!==t.dataset.tab)});
if(!dialog.open)dialog.showModal();
mountCompare(id,$('#compareHost'));
const an=$('#analyzeDocument');
if(an)an.onclick=async()=>{const st=$('#analysisStatus'),pr=$('#analysisProgress');
if(!$('#aiConsent').checked){st.textContent='Gönderim onayını işaretleyin.';return}
an.disabled=true;pr.hidden=false;let sec=0;st.textContent='Yapay zekâ belgeyi inceliyor… 0 sn';
const timer=setInterval(()=>{sec++;st.textContent=`Yapay zekâ belgeyi inceliyor… ${sec} sn`},1000);
try{await api('/api/analyze',{id,consent:true,provider:s.provider});clearInterval(timer);await openDocument(id,'results')}
catch(err){clearInterval(timer);pr.hidden=true;st.textContent=err.message;an.disabled=false}};
$('#saveReview').onclick=async()=>{const result=$('#reviewStatus');try{const review=$('#reviewState').value;await api('/api/review',{id,review,note:$('#reviewNote').value});result.textContent='Sonuç kaydedildi.';const b=$('#docReviewBadge');b.textContent=review;b.className='badge '+(review==='Revizyon gerekli'?'orange':'');await refreshDocuments();await openDocument(id,'decision');$('#reviewStatus').textContent='Sonuç kaydedildi.'}catch(err){result.textContent=err.message}};
$('#downloadReport').onclick=async()=>{try{const latest=await api('/api/documents/'+id);const output={...latest};delete output.text;const url=URL.createObjectURL(new Blob([JSON.stringify(output,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='agent-belge-raporu.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(err){toast(err.message)}}};
