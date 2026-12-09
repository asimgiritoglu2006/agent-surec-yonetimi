/* Ekler: resmî tatiller, yürürlük tarihli kurallar, otomatik yedek paneli, Excel/PDF/Word çıktıları.
   En son yüklenir; render() fonksiyonunu sarmalar. */

/* ---------- Resmî tatiller ---------- */
const FIXED_HOLIDAYS=[['01-01','Yılbaşı'],['04-23','Ulusal Egemenlik ve Çocuk Bayramı'],['05-01','Emek ve Dayanışma Günü'],['05-19','Atatürk\'ü Anma, Gençlik ve Spor Bayramı'],['07-15','Demokrasi ve Millî Birlik Günü'],['08-30','Zafer Bayramı'],['10-29','Cumhuriyet Bayramı']];
// Dini bayramlar: 2025–2027 Diyanet takvimi; 2028 ve sonrası hesaplanmış tahmindir, Diyanet takvimiyle kontrol edin.
const RELIGIOUS_HOLIDAYS={
 2025:[['03-30',3,'Ramazan Bayramı'],['06-06',4,'Kurban Bayramı']],
 2026:[['03-20',3,'Ramazan Bayramı'],['05-27',4,'Kurban Bayramı']],
 2027:[['03-09',3,'Ramazan Bayramı'],['05-16',4,'Kurban Bayramı']],
 2028:[['02-26',3,'Ramazan Bayramı (tahmini)'],['05-05',4,'Kurban Bayramı (tahmini)']],
 2029:[['02-14',3,'Ramazan Bayramı (tahmini)'],['04-24',4,'Kurban Bayramı (tahmini)']],
 2030:[['02-04',3,'Ramazan Bayramı (tahmini)'],['04-13',4,'Kurban Bayramı (tahmini)']]};
// Varsayılan resmî tatil listesi (2025-2030).
function defaultHolidays(){const out=[];
 for(let y=2025;y<=2030;y++){FIXED_HOLIDAYS.forEach(([md,n])=>out.push({date:`${y}-${md}`,name:n}));
  (RELIGIOUS_HOLIDAYS[y]||[]).forEach(([md,days,n])=>{const d=new Date(`${y}-${md}T12:00:00`);for(let i=0;i<days;i++){out.push({date:fmtISO(d),name:`${n} ${i+1}. gün`});d.setDate(d.getDate()+1)}})}
 return out.sort((a,b)=>a.date<b.date?-1:1)}
const holidayList=()=>Array.isArray(rules.holidays)?rules.holidays:defaultHolidays();
let holidaySet=null,holidaySrc=null;
// Tarih resmî tatil mi? (iş günü hesabı için)
function isHoliday(iso){const list=holidayList();if(list!==holidaySrc){holidaySrc=list;holidaySet=new Set(list.map(h=>h.date))}return holidaySet.has(iso)}

/* ---------- Yürürlük tarihli kurallar ---------- */
function applyPendingRules(){const due=(rules.pending||[]).filter(p=>p.from<=today());if(!due.length)return false;
 let next={...rules,pending:(rules.pending||[]).filter(p=>p.from>today())};
 for(const p of due){next={...next,...p.values};ruleLog.unshift({at:new Date().toISOString(),by:p.by,changes:['Yürürlüğe girdi ('+trDate(p.from)+'): '+p.changes.join('; ')]})}
 rules=next;event('Planlanan kural değişikliği yürürlüğe girdi');return true}

/* ---------- Dosya indirme yardımcıları ---------- */
const MIME={xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
function saveB64(b64,name){const ext=name.split('.').pop(),bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),u=URL.createObjectURL(new Blob([bytes],{type:MIME[ext]||'application/octet-stream'}));const a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}
const stamp=()=>today();
// Ekrandaki listeyi Excel/PDF indirir.
async function exportList(fmt){
 const list=selected(),title=(menus.find(m=>m[0]===page)||[,,'Başvurular'])[2];
 const rowsOut=list.map(r=>[r.name,r.project,r.type||'',stages[r.stage],r.status,trDate(dueOf(r))||'Belirlenmedi']);
 const sub=[query?'Arama: '+query:'',filter!=='all'?'Durum: '+filter:''].filter(Boolean).join(' · ')||'Tüm kayıtlar';
 try{const r=await api('/api/export-table',{format:fmt,title,subtitle:sub,headers:['Firma','Proje','Tür','Aşama','Durum','Son tarih'],rows:rowsOut});
  saveB64(r.data,`Agent-${title.replace(/\s+/g,'-')}-${stamp()}.${fmt}`);toast(`${list.length} kayıt ${fmt==='xlsx'?'Excel':'PDF'} olarak indirildi.`)}catch(e){toast(e.message)}}
exportCSV=()=>exportList('xlsx');

/* ---------- Belge raporu: Word ---------- */
document.addEventListener('click',async e=>{const b=e.target.closest('#downloadReport');if(!b)return;e.preventDefault();e.stopImmediatePropagation();
 const id=b.closest('dialog')?.querySelector('[data-doc-id]')?.dataset.docId||window.currentDocId;if(!id){toast('Belge bulunamadı.');return}
 b.disabled=true;try{const r=await api('/api/document-docx',{id});saveB64(r.data,`Agent-Belge-Raporu-${stamp()}.docx`);toast('Belge raporu Word olarak indirildi.')}catch(err){toast(err.message)}finally{b.disabled=false}},true);
// Açık belgenin kimliğini yakala (openDocument her iki dosyada da tanımlı)
if(typeof openDocument==='function'){const prevOpen=openDocument;openDocument=function(id,...rest){window.currentDocId=id;return prevOpen.call(this,id,...rest)}}
new MutationObserver(()=>{const b=document.getElementById('downloadReport');if(b&&b.textContent!=='Word raporu indir')b.textContent='Word raporu indir'}).observe(document.body,{childList:true,subtree:true});

/* ---------- Sayfa eklemeleri ---------- */
menus.push(['mail','✉','E-posta ayarları']);
const ekPrevRender=render;
// E-posta sayfası ve eklenen panelleri çizer.
render=function(){if(!dbLoading&&applyPendingRules())persist();if(page==='mail'){mailPage();return}ekPrevRender();afterEk()};

/* ---------- E-posta ayarları ---------- */
async function mailPage(){
 nav();$('#crumb').textContent='E-posta ayarları';$('#title').textContent='E-posta ayarları';$('#subtitle').textContent='Firmalara giden bildirimlerin gönderileceği e-posta hesabı.';
 $('#content').innerHTML='<section class="panel"><div class="settings"><p class="note">Yükleniyor…</p></div></section>';
 let c;try{c=await api('/api/mail-config')}catch(e){$('#content').innerHTML=`<section class="panel"><div class="settings"><p>${esc(e.message)}</p></div></section>`;return}
 const P=c.presets,opt=Object.entries(P).map(([k,v])=>`<option value="${k}" ${c.preset===k?'selected':''}>${esc(v.label)}</option>`).join('');
 $('#content').innerHTML=`<section class="panel"><div class="panel-head"><div><h2>Gönderen hesap</h2><p>Bildirimler bu hesaptan gönderilir</p></div><span class="badge ${c.ready?'':'orange'}">${c.ready?'Hazır':'Kurulum gerekli'}</span></div>
 <form id="mailForm" class="settings">
 <label style="display:block">E-posta servisi<select id="mPreset" style="width:100%">${opt}</select></label>
 <p class="note" id="mHelp"></p>
 <div id="mCustom" style="display:none"><label style="display:block">SMTP sunucusu<input id="mHost" style="width:100%" value="${esc(c.host)}" placeholder="smtp.kurum.edu.tr"></label>
 <label style="display:block">Bağlantı noktası<input id="mPort" type="number" style="width:100%" value="${c.port}"></label>
 <label style="display:block">Güvenlik<select id="mSec" style="width:100%"><option value="starttls" ${c.security==='starttls'?'selected':''}>STARTTLS (587)</option><option value="ssl" ${c.security==='ssl'?'selected':''}>SSL (465)</option></select></label></div>
 <label style="display:block">E-posta adresi<input id="mUser" type="email" style="width:100%" value="${esc(c.user)}" placeholder="ornek@gmail.com" autocomplete="off"></label>
 <label style="display:block">Uygulama şifresi<input id="mPass" type="password" style="width:100%" autocomplete="new-password" placeholder="${c.has_password?'Kayıtlı · değiştirmek için yenisini yazın':'16 haneli uygulama şifresi'}"></label>
 <label style="display:block">Gönderen adı<input id="mName" style="width:100%" value="${esc(c.sender_name)}"></label>
 <div class="dialog-actions"><button class="primary" type="submit">Kaydet</button></div><p id="mRes" role="status"></p></form></section>
 <section class="panel"><div class="panel-head"><div><h2>Deneme e-postası</h2><p>Ayarların çalıştığını görmek için kısa bir e-posta gönderin</p></div></div><div class="settings">
 <label style="display:block">Alıcı<input id="mTo" type="email" style="width:100%" placeholder="Boş bırakılırsa gönderen adrese gider"></label>
 <div class="dialog-actions"><button class="secondary" id="mTest" ${c.ready?'':'disabled'}>Deneme e-postası gönder</button></div><p id="mTestRes" role="status"></p>
 <p class="note">Firmaya bildirim gönderildiğinde e-posta, Kullanıcılar sayfasında başvuruya atanmış ve e-posta adresi girilmiş firma hesaplarına gider. Şifre bu bilgisayarda <code>data/eposta_ayar.json</code> dosyasında saklanır; paylaşmayın.</p></div></section>`;
 const help=()=>{const k=$('#mPreset').value;$('#mHelp').textContent=P[k].help;$('#mCustom').style.display=k==='ozel'?'block':'none'};help();$('#mPreset').onchange=help;
 $('#mailForm').onsubmit=async e=>{e.preventDefault();const r=$('#mRes');r.textContent='Kaydediliyor…';
  try{await api('/api/mail-config',{preset:$('#mPreset').value,host:$('#mHost').value,port:$('#mPort').value,security:$('#mSec').value,user:$('#mUser').value,password:$('#mPass').value,sender_name:$('#mName').value,enabled:true});toast('E-posta ayarları kaydedildi.');mailPage()}catch(err){r.textContent=err.message}};
 $('#mTest').onclick=async e=>{const b=e.currentTarget,r=$('#mTestRes');b.disabled=true;r.textContent='Gönderiliyor…';try{r.textContent='✓ '+(await api('/api/mail-test',{to:$('#mTo').value})).message}catch(err){r.textContent=err.message}finally{b.disabled=false}};
}
// Sayfalara PDF düğmesi, tatil, yedek panellerini ekler.
function afterEk(){
 const ex=$('#export');if(ex&&!$('#exportPdf')){ex.textContent='Excel indir ↗';ex.insertAdjacentHTML('afterend',' <button class="text-button" id="exportPdf">PDF indir ↗</button>');$('#exportPdf').onclick=()=>exportList('pdf')}
 if(page==='reports'&&$('#rx')&&!$('#rpdf')){$('#rx').insertAdjacentHTML('afterend',' <button id="rpdf" class="secondary">PDF indir</button>');
  $('#rpdf').onclick=async()=>{try{const args={firm:$('#rf')?.value||'',project:$('#rp')?.value||'',month:$('#rm')?.value||''};const r=await api('/api/report-pdf',args);saveB64(r.data,`Agent-Rapor-${stamp()}.pdf`)}catch(e){toast(e.message)}}}
 if(page==='settings'&&$('#dataPanel')&&!$('#holidayPanel')){$('#dataPanel').insertAdjacentHTML('beforebegin',pendingHTML()+holidayHTML());$('#dataPanel').insertAdjacentHTML('afterend',backupHTML());bindSettings();loadBackups()}}

// Planlanan kural değişiklikleri.
function pendingHTML(){const p=rules.pending||[];if(!p.length)return '';
 return `<section class="panel" id="pendingPanel"><div class="panel-head"><div><h2>Planlanan kural değişiklikleri</h2><p>Yürürlük tarihi gelince kendiliğinden uygulanır</p></div><span class="badge blue">${p.length} bekliyor</span></div><div class="settings">${p.map((x,i)=>`<div class="event"><span class="event-dot"></span><div><b>${esc(trDate(x.from))}: ${esc(x.changes.join('; '))}</b><p>Onaylayan: ${esc(x.by)} · <a href="#" data-cancel-pending="${i}">İptal et</a></p></div></div>`).join('')}</div></section>`}
let holidayYear=new Date().getFullYear();
// Resmî tatiller tablosu.
function holidayHTML(){const list=holidayList().filter(h=>h.date.startsWith(holidayYear+'-'));
 return `<section class="panel" id="holidayPanel"><div class="panel-head"><div><h2>Resmî tatiller</h2><p>İş günü hesabında atlanan günler</p></div><span class="badge">${list.length} gün</span></div><div class="settings">
 <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><button class="secondary" data-hy="-1">‹</button><b>${holidayYear}</b><button class="secondary" data-hy="1">›</button>
 <input id="hDate" type="date" min="${holidayYear}-01-01" max="${holidayYear}-12-31" style="width:160px"><input id="hName" placeholder="Tatil adı" maxlength="60" style="width:200px"><button class="primary" id="hAdd">Ekle</button><button class="secondary" id="hReset">Varsayılan listeye dön</button></div>
 <div class="table-wrap"><table><thead><tr><th>TARİH</th><th>GÜN</th><th>TATİL</th><th></th></tr></thead><tbody>${list.map(h=>`<tr><td>${esc(trDate(h.date))}</td><td>${new Date(h.date+'T12:00:00').toLocaleDateString('tr-TR',{weekday:'long'})}</td><td>${esc(h.name)}</td><td><button class="text-button" data-hdel="${esc(h.date)}" aria-label="Sil">✕</button></td></tr>`).join('')||'<tr><td colspan="4" class="empty">Bu yıl için tatil yok.</td></tr>'}</tbody></table></div>
 <p class="note">Dini bayram tarihleri 2027'ye kadar Diyanet takvimine göredir; 2028 ve sonrası tahminidir, Diyanet takvimiyle kontrol edin. Arife günleri yarım gün olduğundan iş günü sayılır.</p></div></section>`}
// Otomatik yedekleme paneli.
function backupHTML(){return `<section class="panel" id="backupPanel"><div class="panel-head"><div><h2>Otomatik yedekleme</h2><p>Sunucu her gün tam veri yedeği alır (son 14 yedek saklanır)</p></div><button class="primary" id="backupNow">Şimdi yedek al</button></div><div class="settings" id="backupList"><p class="note">Yükleniyor…</p></div></section>`}
// Yedek listesini yükler.
async function loadBackups(){const box=$('#backupList');if(!box)return;try{const r=await api('/api/backups');
 box.innerHTML=`<p>Klasör: <code>${esc(r.folder)}</code></p>`+(r.items.length?`<div class="table-wrap"><table><thead><tr><th>YEDEK</th><th>TARİH</th><th>BOYUT</th></tr></thead><tbody>${r.items.map(b=>`<tr><td>${esc(b.name)}</td><td>${new Date(b.time*1000).toLocaleString('tr-TR')}</td><td>${(b.size/1048576).toFixed(2)} MB</td></tr>`).join('')}</tbody></table></div>`:'<p class="note">Henüz yedek yok.</p>')+'<p class="note">Geri yükleme: sunucuyu durdurup boş bir veritabanında <code>python agent_yedek.py geri-yukle DOSYA</code>. Yedekler belgeleri ve parola özetlerini içerir; paylaşmayın.</p>'}catch(e){box.innerHTML=`<p class="note">${esc(e.message)}</p>`}}
// Tatil listesini kaydeder.
function setHolidays(list,msg){rules={...rules,holidays:list.sort((a,b)=>a.date<b.date?-1:1)};ruleLog.unshift({at:new Date().toISOString(),by:'—',changes:[msg]});persist();toast(msg);render()}
// Kural sayfasındaki düğmeleri bağlar.
function bindSettings(){
 document.querySelectorAll('[data-hy]').forEach(b=>b.onclick=()=>{holidayYear+=Number(b.dataset.hy);render()});
 $('#hAdd').onclick=()=>{const d=$('#hDate').value,n=$('#hName').value.trim();if(!d||!n){toast('Tarih ve tatil adı girin.');return}if(holidayList().some(h=>h.date===d)){toast('Bu tarih zaten listede.');return}setHolidays([...holidayList(),{date:d,name:n}],`Resmî tatil eklendi: ${trDate(d)} ${n}`)};
 $('#hReset').onclick=()=>{if(confirm('Tatil listesi varsayılana dönsün mü? Elle eklenenler silinir.')){rules={...rules};delete rules.holidays;ruleLog.unshift({at:new Date().toISOString(),by:'—',changes:['Resmî tatil listesi varsayılana döndürüldü']});persist();toast('Varsayılan tatil listesi yüklendi.');render()}};
 document.querySelectorAll('[data-hdel]').forEach(b=>b.onclick=()=>{const h=holidayList().find(x=>x.date===b.dataset.hdel);setHolidays(holidayList().filter(x=>x.date!==b.dataset.hdel),`Resmî tatil kaldırıldı: ${trDate(h.date)} ${h.name}`)});
 document.querySelectorAll('[data-cancel-pending]').forEach(a=>a.onclick=e=>{e.preventDefault();const p=(rules.pending||[])[Number(a.dataset.cancelPending)];if(!p||!confirm('Planlanan değişiklik iptal edilsin mi?'))return;rules={...rules,pending:rules.pending.filter(x=>x!==p)};ruleLog.unshift({at:new Date().toISOString(),by:'—',changes:['Planlanan değişiklik iptal edildi ('+trDate(p.from)+')']});persist();toast('İptal edildi.');render()});
 $('#backupNow').onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{const r=await api('/api/backup-now',{});toast('Yedek alındı: '+r.name);loadBackups()}catch(err){toast(err.message)}finally{b.disabled=false}};
}

/* ---------- Portal işlemleri: firma, hakem, muhasebe ve onay yetkilisinin yaptıkları başvurunun kendi penceresinde ----------
   Sunucu portal işlemlerini doğrudan başvuru verisine yazar (portal.py). Burada personel:
   - hakem satırını hakemin portal hesabına bağlar (hakem ancak bağlıysa rapor gönderebilir),
   - hakemin süre uzatma talebini onaylar/reddeder (TLP-07),
   - soru-cevapları, yeniden teslim edilen eksikleri, onayları ve rol notlarını görür. */
let roleCache=null,roleAt=0,detailId=null;
const ROLE_COLOR={'Firma yanıtı':'#4a72c4','Hakem görüşü':'#7357c9','Muhasebe notu':'#d9962b','Onay':'#1f8a8a'};
// Portal rollerinin kayıtlarını getirir (15 sn önbellek).
async function roleActions(force){if(force||!roleCache||Date.now()-roleAt>15000){roleCache=await api('/api/role-actions');roleAt=Date.now()}return roleCache}
// Portal hesaplarını getirir.
async function loadPortalUsers(){try{portalUsers=await api('/api/portal-users')}catch{portalUsers=[]}}
const trTime=v=>v?new Date(v).toLocaleString('tr-TR',{dateStyle:'short',timeStyle:'short'}):'';
// Başvuru penceresindeki "Portal işlemleri" bölümü.
function portalSection(r,rows){
 const revs=portalOf(r,'reviewer'),apprs=portalOf(r,'approver');
 // 1) Hakemler: portal hesabı eşleştirme + rapor sonucu + uzatma talebi
 const rv=r.reviewers.length?r.reviewers.map(x=>`<div class="pp-row"><div><b>${esc(x.name)}</b> <small>${esc(x.kind)} · ${esc(x.state)}</small>
   ${x.opinion?`<div class="pp-res"><span class="rpill" style="--rc:${x.opinion==='Olumlu'?'#176b54':x.opinion==='Olumsuz'?'#c0392b':'#d9962b'}">${esc(x.opinion)}</span> <b>${x.score}</b>/100 ${x.signed?'<span class="rpill" style="--rc:#176b54">İmzalı</span>':'<span class="rpill" style="--rc:#c0392b">İmza yok</span>'}${x.comment?`<p>${esc(x.comment)}</p>`:''}</div>`:''}
   ${x.extRequest?`<div class="pp-ext">⏱ ${x.extRequest.days} gün uzatma istiyor: ${esc(x.extRequest.reason)} <button class="secondary btn-sm" data-pp="extOk" data-id="${x.id}">Onayla</button> <button class="secondary btn-sm" data-pp="extNo" data-id="${x.id}">Reddet</button></div>`:''}</div>
   <label class="pp-link">Portal hesabı<select data-pp="link" data-id="${x.id}"><option value="">— bağlı değil —</option>${revs.map(u=>`<option ${x.user===u.username?'selected':''}>${esc(u.username)}</option>`).join('')}</select></label></div>`).join(''):'<p class="note">Henüz hakem atanmadı.</p>';
 const revHint=revs.length?'':'<p class="note">Bu başvuruya atanmış hakem hesabı yok. Kullanıcılar sayfasından “Hakem” hesabı açıp bu başvuruyu seçin.</p>';
 // 2) Soru-cevap (TLP-06)
 const qa=r.qa.length?r.qa.map(q=>`<div class="pp-qa"><b>Soru (${esc(q.from)}):</b> ${esc(q.question)}<br>${q.answer?`<b>Cevap (${esc(q.answeredBy||'firma')}):</b> ${esc(q.answer)}`:'<span class="badge orange">Firma cevabı bekleniyor</span>'}</div>`).join(''):'<p class="note">Soru yok.</p>';
 // 3) Yeniden teslim edilen eksikler (TLP-03)
 const resub=r.revisions.filter(x=>x.resubmitted&&!x.resolved).map(x=>`<div class="pp-qa">📎 <b>${esc(x.text)}</b> için firma ${esc(trTime(x.resubmitted))} tarihinde belge yükledi. Belge inceleme sayfasından kontrol edip maddeyi “Çözüldü” yapın.</div>`).join('');
 // 4) Onaylar (TLP-10, 24)
 const ap=Object.entries(r.approvals).map(([k,v])=>`<div class="pp-qa"><span class="rpill" style="--rc:${v.result==='Onaylandı'?'#176b54':'#c0392b'}">${esc(v.result)}</span> <b>${k==='decision'?'Komisyon kararı':'Destekli proje istisnası'}</b> · ${esc(v.by)} · ${esc(trTime(v.at))}<p>${esc(v.note)}</p></div>`).join('')||`<p class="note">${apprs.length?'Onay yetkilisi ('+apprs.map(u=>esc(u.username)).join(', ')+') henüz karar vermedi; komisyon kararı onaysız ilerlemez.':'Bu başvuruya onay yetkilisi atanmamış.'}</p>`;
 // 5) Rol notları
 const notes=rows.length?rows.map(x=>`<div class="role-note" style="--rc:${ROLE_COLOR[x.kind]||'#176b54'}"><div><span class="rpill">${esc(x.kind)}</span> <b>${esc(x.username)}</b> <small>${esc(trTime(x.created))}</small></div><p>${esc(x.note)}</p></div>`).join(''):'<p class="note">Henüz portal kaydı yok.</p>';
 return `<section id="roleBox" class="role-box"><h3>Portal işlemleri <span class="badge blue">${rows.length}</span></h3>
  <h4>Hakemler ve raporlar</h4>${revHint}${rv}<h4>Hakem soruları ve firma cevapları</h4>${qa}${resub?'<h4>Yeniden teslim edilen eksikler</h4>'+resub:''}<h4>Yetkili onayları</h4>${ap}<h4>Rol yanıtları</h4>${notes}</section>`}
// Pencere açılınca portal bölümünü ekler.
async function injectRoles(){const d=$('#detail');if(!d.open||detailId==null||d.querySelector('#roleBox'))return;
 const r=records.find(x=>x.id===detailId);if(!r)return;
 try{if(!portalUsers.length)await loadPortalUsers();const rows=(await roleActions()).filter(x=>x.application_id===detailId);
  if(d.querySelector('#roleBox'))return;d.insertAdjacentHTML('beforeend',portalSection(r,rows));bindPortal(r)}catch{}}
// Hakem eşleştirme ve uzatma onayı düğmeleri.
function bindPortal(r){const box=$('#roleBox');
 box.querySelectorAll('[data-pp="link"]').forEach(sel=>sel.onchange=()=>{const x=r.reviewers.find(v=>v.id===sel.dataset.id);x.user=sel.value||undefined;if(!sel.value)delete x.user;commit(r,sel.value?`${x.name} hakem kaydı ${sel.value} portal hesabına bağlandı`:`${x.name} portal bağlantısı kaldırıldı`)});
 box.querySelectorAll('[data-pp="extOk"],[data-pp="extNo"]').forEach(b=>b.onclick=()=>{const x=r.reviewers.find(v=>v.id===b.dataset.id),q=x.extRequest;delete x.extRequest;
  if(b.dataset.pp==='extOk'){x.extended=(x.extended||0)+1;if(isISO(x.evalDue))x.evalDue=addDays(x.evalDue,q.days);commit(r,`${x.name} için ${q.days} gün süre uzatması onaylandı`)}else commit(r,`${x.name} süre uzatma talebi reddedildi`)})}
const ekPrevDetail=detail;
// Başvuru penceresi: portal bölümünü de ekleyecek şekilde sarmalanır.
detail=function(id){detailId=id;roleCache=null;const out=ekPrevDetail.apply(this,arguments);injectRoles();return out};
new MutationObserver(()=>injectRoles()).observe($('#detail'),{childList:true});
loadPortalUsers().then(()=>{if(typeof refreshAll==='function'){refreshAll();render()}});
