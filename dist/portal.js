/* Portal: firma, hakem, muhasebe ve onay yetkilisinin kendi paneli.
   giris.html içinde yüklenir; oradaki yardımcıları kullanır: $, el, post, show, busy, STAGES.
   Veri: GET /api/firm (atanmış başvurular + role özel "portal" bilgisi, sunucuda portal.view)
   İşlem: POST /api/portal (sunucuda portal.apply) ve POST /api/role-action (serbest not). */

/* Rol tanımları: renk body[data-role] ile portal.css'ten gelir. */
const ROLES={
  firm:{icon:'▣',title:'Firma paneli',lead:'Başvurunuzun aşamasını izleyin, eksikleri tamamlayın, hakem sorularını cevaplayın ve aylık görevlerinizi teslim edin.'},
  reviewer:{icon:'✎',title:'Hakem paneli',lead:'Size atanan projeleri inceleyin, sorularınızı firmaya iletin ve değerlendirme raporunuzu gönderin.'},
  accounting:{icon:'₺',title:'Muhasebe paneli',lead:'Firmaların muhtasar beyanname, SGK hizmet listesi ve tahakkuk fişlerini dönem bazında yükleyin.'},
  approver:{icon:'✓',title:'Onay yetkilisi paneli',lead:'Hakem değerlendirmelerini ve komisyon kararını inceleyip gerekçeli onayınızı verin.'}};
const OPINION_COLOR={'Olumlu':'#176b54','Olumsuz':'#c0392b','Revizyon gerekli':'#c47a1d'};

/* ---------- Küçük yardımcılar ---------- */
const h=(html)=>{const t=document.createElement('template');t.innerHTML=html.trim();return t.content.firstChild};
const escp=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const trD=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(v||'');return m?`${m[3]}.${m[2]}.${m[1]}`:(v||'')};
const daysLeft=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v||''))return null;return Math.round((new Date(v+'T12:00')-new Date(new Date().toISOString().slice(0,10)+'T12:00'))/864e5)};
const dueText=v=>{const n=daysLeft(v);return n==null?'':n<0?`${-n} gün gecikti`:n===0?'bugün son gün':`${n} gün kaldı`};
const thisMonth=()=>new Date().toISOString().slice(0,7);
const lastMonths=k=>{const out=[],d=new Date();d.setDate(1);for(let i=0;i<k;i++){out.unshift(d.toISOString().slice(0,7));d.setMonth(d.getMonth()-1)}return out};
const monthName=p=>{const [y,m]=p.split('-');return ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'][m-1]+' '+y.slice(2)};
const fileB64=f=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=no;r.readAsDataURL(f)});
function toast2(t){const d=el('div',{className:'toast2',textContent:t});document.body.append(d);setTimeout(()=>d.remove(),3200)}

/* Dosya seçme alanı (tıkla/sürükle) */
function dropzone(label,accept){
  const input=el('input',{type:'file',accept}),box=el('label',{className:'drop'},el('i',{textContent:'⇪'}),el('span',{innerHTML:`<b>${escp(label)}</b><br>Dosyayı seçin veya buraya sürükleyin`}),input);
  input.onchange=()=>{const f=input.files[0];box.classList.toggle('has',!!f);box.querySelector('span').innerHTML=f?`<b>${escp(f.name)}</b><br>${(f.size/1024).toFixed(0)} KB · değiştirmek için tıklayın`:`<b>${escp(label)}</b><br>Dosyayı seçin veya buraya sürükleyin`};
  box.ondragover=e=>{e.preventDefault()};box.ondrop=e=>{e.preventDefault();input.files=e.dataTransfer.files;input.onchange()};
  box.file=()=>input.files[0];return box}

/* Sunucuya portal işlemi gönderir; başarılıysa paneli yeniler ve aynı sekmeyi açık tutar */
let keepTab={};
async function act(row,body,btn,out){const label=btn.textContent;busy(btn,true);show(out,'');
  try{const res=await post('/api/portal',{id:row.id,...body}),d=await res.json();
    if(!res.ok)return show(out,d.error||'İşlem yapılamadı.');
    toast2(d.message||'Kaydedildi.');await portal()}
  catch{show(out,'Sunucuya ulaşılamadı.')}finally{if(btn.isConnected)busy(btn,false,label)}}
const errBox=()=>el('p',{className:'alert err',hidden:true});

/* ---------- Ana giriş noktası: paneli çizer ---------- */
async function portal(note){
  const [me,r]=await Promise.all([fetch('/api/me').then(x=>x.json()),fetch('/api/firm')]);
  if(!r.ok){location.replace('/?t='+Date.now());return}
  const rows=await r.json(),R=ROLES[me.role]||ROLES.firm;
  document.body.dataset.role=me.role;document.body.classList.add('portal-on');document.title='Agent | '+me.role_label;
  $('#authView').hidden=true;const view=$('#portalView');view.hidden=false;view.className='';view.replaceChildren();
  const stats=statsOf(me.role,rows),todos=todosOf(me.role,rows);
  // Başlık bölümü
  const hero=h(`<section class="p-hero"><div class="p-top"><div class="logo"><img src="favicon.png" alt="">AGENT</div>
    <div class="p-acts"><button class="btn" data-a="pw">🔑 Parola değiştir</button><button class="btn" data-a="out">⎋ Çıkış</button></div></div>
    <div class="p-hello"><div class="p-icon">${R.icon}</div><div><h1>Merhaba, ${escp(me.username)}</h1><p>${escp(R.title)} · ${escp(R.lead)}</p></div></div>
    <div class="p-stats">${stats.map(([n,t])=>`<div class="p-stat"><b>${n}</b><small>${escp(t)}</small></div>`).join('')}</div></section>`);
  hero.querySelector('[data-a=pw]').onclick=openPwChange;hero.querySelector('[data-a=out]').onclick=logout;
  const msg=el('p',{className:'alert ok',hidden:!note,textContent:note||''});msg.style.marginTop='14px';
  // Sol: başvuru kartları · Sağ: yapılacaklar ve yardım
  const main=el('div');
  if(!rows.length)main.append(h(`<div class="p-card"><div class="pane"><p class="todo-empty">Hesabınıza henüz atanmış başvuru yok. Yönetici şirket sizi bir başvuruya atadığında burada görünecek.</p></div></div>`));
  for(const row of rows)main.append(card(row));
  const side=el('aside',{className:'p-side'},
    h(`<div class="p-box"><h3>Yapılacaklar</h3>${todos.length?`<ul class="todo">${todos.map((t,i)=>`<li class="${t.late?'late':''}" data-i="${i}"><i>${t.icon}</i><div>${escp(t.text)}<small>${escp(t.sub||'')}</small></div></li>`).join('')}</ul>`:'<p class="todo-empty">Bekleyen işiniz yok. 🎉</p>'}</div>`),
    h(`<div class="p-box"><h3>Nasıl çalışır?</h3><ul class="help-list">${helpOf(me.role).map(x=>`<li>${escp(x)}</li>`).join('')}</ul></div>`));
  side.querySelectorAll('[data-i]').forEach(li=>li.onclick=()=>{const t=todos[li.dataset.i];keepTab[t.id]=t.tab;portal().then(()=>document.getElementById('app-'+t.id)?.scrollIntoView({behavior:'smooth'}))});
  view.append(el('div',{className:'p-wrap'},hero,msg,el('div',{className:'p-grid'},main,side)))}

/* Özet sayılar (başlıktaki 4 kutu) */
function statsOf(role,rows){const P=r=>r.portal||{};
  if(role==='firm'){const open=rows.flatMap(r=>(P(r).revisions||[]).filter(v=>!v.resolved));const qa=rows.flatMap(r=>(P(r).qa||[]).filter(q=>!q.answer));
    const m=rows.filter(r=>{const x=(P(r).months||{})[thisMonth()];return x&&!(x.noActivity||Object.keys(P(r).items||{}).every(k=>x[k]))}).length;
    return [[rows.length,'Başvuru'],[open.length,'Açık eksiklik'],[qa.length,'Cevap bekleyen soru'],[m,'Bu ay eksik teslim']]}
  if(role==='reviewer'){const me=rows.map(r=>P(r).me).filter(Boolean);
    return [[rows.length,'Atanan proje'],[me.filter(x=>x.state==='Atandı').length,'Kabul bekleyen'],[me.filter(x=>x.state==='Kabul etti').length,'Rapor bekleyen'],[me.filter(x=>x.state==='Rapor geldi').length,'Gönderilen rapor']]}
  if(role==='accounting'){const cur=thisMonth();let miss=0,done=0;rows.forEach(r=>{const x=(P(r).months||{})[cur]||{};Object.keys(P(r).items||{}).forEach(k=>x[k]?done++:miss++)});
    return [[rows.length,'Firma'],[miss,`${monthName(cur)} eksik evrak`],[done,`${monthName(cur)} yüklenen`],[rows.filter(r=>r.stage===6).length,'Aylık kontrolde']]}
  const ap=rows.map(r=>(P(r).approvals||{}).decision);
  return [[rows.length,'Atanan başvuru'],[rows.filter(r=>r.portal?.decision&&!(r.portal.approvals||{}).decision).length,'Onay bekleyen'],[ap.filter(a=>a&&a.result==='Onaylandı').length,'Onaylanan'],[ap.filter(a=>a&&a.result==='Reddedildi').length,'Reddedilen']]}

/* Yapılacaklar listesi (sağdaki kutu); tıklayınca ilgili başvurunun ilgili sekmesi açılır */
function todosOf(role,rows){const out=[];
  for(const r of rows){const P=r.portal||{},name=r.project;
    if(role==='firm'){(P.revisions||[]).filter(v=>!v.resolved&&!v.resubmitted).forEach(v=>out.push({id:r.id,tab:'rev',icon:'!',text:`Eksik: ${v.text}`,sub:`${name} · ${dueText(v.due)}`,late:daysLeft(v.due)<0}));
      (P.qa||[]).filter(q=>!q.answer).forEach(()=>out.push({id:r.id,tab:'qa',icon:'?',text:'Hakem sorusunu cevaplayın',sub:name}));
      const x=(P.months||{})[thisMonth()];if(r.stage>=6&&!(x&&(x.noActivity||Object.keys(P.items||{}).every(k=>x[k]))))out.push({id:r.id,tab:'month',icon:'▦',text:`${monthName(thisMonth())} aylık teslimi`,sub:name})}
    if(role==='reviewer'&&P.me){const m=P.me;if(m.state==='Atandı')out.push({id:r.id,tab:'duty',icon:'✋',text:'Hakemlik davetini yanıtlayın',sub:`${name} · ${dueText(m.acceptDue)}`,late:daysLeft(m.acceptDue)<0});
      if(m.state==='Kabul etti')out.push({id:r.id,tab:'report',icon:'✎',text:'Değerlendirme raporunu gönderin',sub:`${name} · ${dueText(m.evalDue)}`,late:daysLeft(m.evalDue)<0})}
    if(role==='accounting'){const x=(P.months||{})[thisMonth()]||{};const miss=Object.entries(P.items||{}).filter(([k])=>!x[k]);if(miss.length&&!x.locked)out.push({id:r.id,tab:'docs',icon:'₺',text:`${monthName(thisMonth())}: ${miss.map(m=>m[1]).join(', ')}`,sub:r.name||name})}
    if(role==='approver'){if(P.decision&&!(P.approvals||{}).decision)out.push({id:r.id,tab:'approve',icon:'✓',text:`Komisyon kararını onaylayın (${P.decision})`,sub:name});
      if(P.exception&&!(P.approvals||{}).exception)out.push({id:r.id,tab:'approve',icon:'★',text:'Destekli proje istisnası onayı',sub:name})}}
  return out.sort((a,b)=>(b.late?1:0)-(a.late?1:0))}

function helpOf(role){return {
  firm:['Eksiklikler sekmesinden düzeltilmiş belgeyi yükleyin; yönetici şirket kontrol edip maddeyi kapatır.','Hakem soruları sekmesinde sorulara cevap yazın.','Aylık kontrol aşamasında her ay faaliyet raporu, personel ve bölge dışı süre formlarını teslim edin ya da “hareketim yok” beyanı verin.'],
  reviewer:['Önce hakemlik davetini kabul edin; değerlendirme süresi kabulle başlar.','Raporunuzu görüş, puan ve imzalı dosyayla gönderin. PDF/Word e-imzası otomatik tanınır.','Ek süre gerekirse gerekçesiyle uzatma talep edin.'],
  accounting:['Her firma ve dönem için muhtasar, SGK hizmet listesi ve tahakkuk fişini ayrı ayrı yükleyin.','Yüklenen evrak virüs taramasından geçer ve dönem tablosunda ✓ olarak görünür.','Kilitlenmiş dönemde değişiklik için yönetici şirketle iletişime geçin.'],
  approver:['Hakem raporlarını ve komisyon kararını inceleyin.','Onay ya da reddi mutlaka gerekçesiyle verin; kararınız başvuru geçmişine işlenir.','Onayınız olmadan komisyon kararı yürürlüğe girmez.']}[role]||[]}

/* ---------- Başvuru kartı: başlık, 8 aşama çizgisi ve role göre sekmeler ---------- */
function card(row){const P=row.portal||{};
  const tabs=tabsOf(row);const c=el('section',{className:'p-card',id:'app-'+row.id});
  const statusColor=/Gecik|Redd|Başarısız/.test(row.status)?'#c0392b':/Eksik/.test(row.status)?'#c47a1d':'';
  c.append(h(`<div class="p-head"><div><h2>${escp(row.project)}</h2><div class="meta">${escp(row.name||'')}${row.type?' · '+escp(row.type):''} · Aşama: <b>${escp(STAGES[row.stage])}</b>${row.due?' · Son tarih: '+trD(row.due):''}</div></div>
    <div class="p-status"><span class="pill2" ${statusColor?`style="--c:${statusColor}"`:''}>${escp(row.status||'İncelemede')}</span>${P.decision?`<span class="pill2" style="--c:${P.decision==='Kabul'?'#176b54':'#c0392b'}">Komisyon: ${escp(P.decision)}</span>`:''}</div></div>`),
    h(`<div class="steps8">${STAGES.map((s,i)=>`<div class="${i<row.stage?'done':i===row.stage?'now':''}">${escp(s)}</div>`).join('')}</div>`));
  const bar=el('div',{className:'tabs'}),pane=el('div',{className:'pane'});
  let cur=keepTab[row.id]&&tabs.some(t=>t.id===keepTab[row.id])?keepTab[row.id]:tabs[0].id;
  const draw=()=>{bar.replaceChildren(...tabs.map(t=>{const b=el('button',{type:'button',className:t.id===cur?'on':''});b.innerHTML=`${t.label}${t.n?`<span class="n ${t.warn?'warn':''}">${t.n}</span>`:''}`;b.onclick=()=>{cur=t.id;keepTab[row.id]=cur;draw()};return b}));
    pane.replaceChildren();tabs.find(t=>t.id===cur).render(pane,row,P)};
  draw();c.append(bar,pane);return c}

function tabsOf(row){const P=row.portal||{},role=row.role;
  const notes={id:'notes',label:'Mesajlar',n:(row.actions||[]).length,render:paneNotes};
  const docs={id:'shared',label:'Belgeler',n:(row.shared||[]).length,render:paneShared};
  if(role==='firm')return [
    {id:'rev',label:'Eksiklikler',n:(P.revisions||[]).filter(v=>!v.resolved).length,warn:true,render:paneRevisions},
    {id:'qa',label:'Hakem soruları',n:(P.qa||[]).filter(q=>!q.answer).length,warn:true,render:paneFirmQA},
    {id:'month',label:'Aylık görevler',render:paneMonthly},docs,notes];
  if(role==='reviewer')return [
    {id:'duty',label:'Hakemlik',render:paneDuty},{id:'report',label:'Rapor',render:paneReport},
    {id:'qa',label:'Sorular',n:(P.qa||[]).length,render:paneReviewerQA},docs,notes];
  if(role==='accounting')return [{id:'docs',label:'Aylık evrak',render:paneMonthly},docs,notes];
  return [{id:'review',label:'Değerlendirme',n:(P.reviews||[]).length,render:paneReviews},{id:'approve',label:'Onay',render:paneApprove},docs,notes]}

/* ---------- Ortak sekmeler ---------- */
function paneNotes(pane,row){const out=errBox();
  const list=(row.actions||[]).slice().reverse();
  pane.append(list.length?h(`<div>${list.map(x=>`<div class="item"><h4><span class="pill2">${escp(x.kind)}</span>${escp(x.username)}</h4><p>${escp(x.note)}</p><small>${trD((x.created||'').slice(0,10))}</small></div>`).join('')}</div>`):h('<p class="note2">Henüz kayıt yok.</p>'));
  const t=el('textarea',{rows:3,maxLength:2000,placeholder:'Yönetici şirkete iletmek istediğiniz not…'}),b=el('button',{className:'btn rc',type:'button',textContent:'Notu gönder'});
  b.onclick=async()=>{if(!t.value.trim())return show(out,'Bir not yazın.');busy(b,true);try{const res=await post('/api/role-action',{id:row.id,note:t.value});if(res.ok){toast2('Notunuz iletildi.');keepTab[row.id]='notes';return portal()}show(out,(await res.json()).error)}catch{show(out,'Sunucuya ulaşılamadı.')}finally{if(b.isConnected)busy(b,false,'Notu gönder')}};
  pane.append(el('div',{className:'fld',textContent:'Yeni not'}),t,out,el('div',{className:'acts'},b))}
function paneShared(pane,row){
  if(!(row.shared||[]).length)return pane.append(h('<p class="note2">Yönetici şirketin sizinle paylaştığı belge yok.</p>'));
  for(const d of row.shared){const view=el('pre',{hidden:true}),b=el('button',{className:'docbtn',type:'button',innerHTML:`📄 <span>${escp(d.name)}</span>`});
    b.onclick=async()=>{if(!view.hidden){view.hidden=true;return}const res=await fetch('/api/shared-text/'+encodeURIComponent(d.id)),x=await res.json();view.textContent=res.ok?(x.text||'Bu dosyada okunabilir metin yok.'):x.error;view.hidden=false};
    pane.append(b,view)}}

/* ---------- Firma ---------- */
function paneRevisions(pane,row,P){const out=errBox();const list=P.revisions||[];
  if(!list.length)return pane.append(h('<p class="note2">Yönetici şirket size bildirilmiş bir eksiklik göndermedi.</p>'));
  pane.append(h(`<div>${list.map(v=>`<div class="item ${v.resolved?'done':''}"><h4>${v.resolved?'✓':'!'} ${escp(v.text)} ${v.resolved?'<span class="pill2" style="--c:#176b54">Çözüldü</span>':v.resubmitted?'<span class="pill2" style="--c:#3f63c0">Belge yüklendi · kontrolde</span>':`<span class="pill2" style="--c:${daysLeft(v.due)<0?'#c0392b':'#c47a1d'}">${escp(dueText(v.due))}</span>`}</h4><small>Son tarih: ${trD(v.due)}</small></div>`).join('')}</div>`));
  const open=list.filter(v=>!v.resolved);if(!open.length)return;
  const sel=el('select');open.forEach(v=>sel.append(el('option',{value:v.id,textContent:v.text})));
  const cat=el('select');[['company','Firma bilgileri'],['project','Proje başvurusu'],['cv','Personel özgeçmişi'],['monthly','Aylık faaliyet raporu']].forEach(([k,t])=>cat.append(el('option',{value:k,textContent:t})));
  const drop=dropzone('Düzeltilmiş belge','.pdf,.docx,.txt,.png,.jpg,.jpeg,.webp'),b=el('button',{className:'btn rc',type:'button',textContent:'Belgeyi yükle'});
  b.onclick=async()=>{const f=drop.file();if(!f)return show(out,'Dosya seçin.');keepTab[row.id]='rev';act(row,{action:'resubmit',rid:sel.value,category:cat.value,name:f.name,data:await fileB64(f)},b,out)};
  pane.append(h('<h4 style="margin:16px 0 8px">Eksikliği tamamla (TLP-03)</h4>'),el('div',{className:'row2'},el('label',{className:'fld'},'Eksiklik',sel),el('label',{className:'fld'},'Belge türü',cat)),drop,out,el('div',{className:'acts'},b))}
function paneFirmQA(pane,row,P){const qa=P.qa||[];
  if(!qa.length)return pane.append(h('<p class="note2">Hakemlerden gelen soru yok.</p>'));
  for(const q of qa){const box=el('div',{className:'item'});box.append(h(`<div class="chat"><div class="bubble q"><small>Hakem sorusu · ${trD((q.at||'').slice(0,10))}</small>${escp(q.question)}</div>${q.answer?`<div class="bubble a"><small>Cevabınız</small>${escp(q.answer)}</div>`:''}</div>`));
    if(!q.answer){const t=el('textarea',{rows:2,maxLength:2000,placeholder:'Cevabınız…'}),out=errBox(),b=el('button',{className:'btn rc',type:'button',textContent:'Cevapla'});t.style.marginTop='10px';
      b.onclick=()=>{if(!t.value.trim())return show(out,'Cevap yazın.');keepTab[row.id]='qa';act(row,{action:'answer',qid:q.id,answer:t.value},b,out)};box.append(t,out,el('div',{className:'acts'},b))}
    pane.append(box)}}

/* Aylık dönem tablosu (firma ve muhasebe ortak; maddeler role göre sunucudan gelir) */
function paneMonthly(pane,row,P){const items=P.items||{},months=P.months||{},role=row.role,out=errBox();
  const cols=[...new Set([...lastMonths(6),...Object.keys(months)])].sort().slice(-6);
  const grid=el('div',{className:'months'});grid.style.setProperty('--cols',cols.length);
  grid.append(el('div',{className:'h'}),...cols.map(p=>el('div',{className:'h',textContent:monthName(p)})));
  for(const [k,t] of Object.entries(items)){grid.append(el('div',{className:'l',textContent:t}));
    cols.forEach(p=>{const m=months[p];grid.append(el('div',{className:!m?'':m.locked&&!m[k]?'lock':m[k]||m.noActivity?'ok':'no',textContent:!m?'–':m[k]?'✓':m.noActivity?'Yok':'✗'}))})}
  pane.append(h(`<p class="note2">${role==='firm'?'Son 6 dönemin teslim durumu (✓ teslim, ✗ eksik, “Yok”: hareketsizlik beyanı).':'Son 6 dönemin evrak durumu (✓ yüklendi, ✗ eksik).'}</p>`),grid);
  if(role==='firm'&&row.stage<6&&!Object.keys(months).length)return pane.append(h('<p class="note2">Aylık görevler, başvurunuz “Aylık kontrol” aşamasına geçince başlar.</p>'));
  const per=el('input',{type:'month',value:thisMonth(),max:thisMonth()});
  if(role==='firm'){const checks=el('div',{className:'checks'}),drop=dropzone('Faaliyet raporu (isteğe bağlı)','.pdf,.docx,.txt'),na=el('input',{type:'checkbox'});
    const fill=()=>{const m=months[per.value]||{};checks.replaceChildren(...Object.entries(items).map(([k,t])=>{const c=el('input',{type:'checkbox',value:k,checked:!!m[k],disabled:!!m[k]});return el('label',{className:m[k]?'done':''},c,(m[k]?'✓ ':'')+t)}))};fill();per.onchange=fill;
    const b=el('button',{className:'btn rc',type:'button',textContent:'Teslim et'});
    b.onclick=async()=>{const body={action:'monthly',period:per.value,noActivity:na.checked};checks.querySelectorAll('input:not(:disabled)').forEach(c=>body[c.value]=c.checked);const f=drop.file();if(f){body.name=f.name;body.data=await fileB64(f)}keepTab[row.id]='month';act(row,body,b,out)};
    pane.append(h('<h4 style="margin:4px 0 8px">Dönem teslimi (TLP-14, 15, 17, 18)</h4>'),el('label',{className:'fld'},'Dönem',per),checks,drop,el('label',{className:'chk'},na,' Bu dönemde hareketim yok (faaliyet olmadı)'),out,el('div',{className:'acts'},b))}
  else{const it=el('div',{className:'seg'});Object.entries(items).forEach(([k,t],i)=>it.append(el('label',{style:'--c:var(--rc)'},el('input',{type:'radio',name:'it'+row.id,value:k,checked:i===0}),t)));
    const drop=dropzone('Evrak dosyası','.pdf,.docx,.txt,.png,.jpg,.jpeg'),b=el('button',{className:'btn rc',type:'button',textContent:'Yükle ve teslim et'});
    b.onclick=async()=>{const f=drop.file();if(!f)return show(out,'Dosya seçin.');keepTab[row.id]='docs';act(row,{action:'monthly_docs',period:per.value,item:it.querySelector('input:checked').value,name:f.name,data:await fileB64(f)},b,out)};
    pane.append(h('<h4 style="margin:4px 0 8px">Evrak yükle (TLP-19)</h4>'),el('label',{className:'fld'},'Dönem',per),el('div',{className:'fld',textContent:'Evrak türü'}),it,drop,out,el('div',{className:'acts'},b))}}

/* ---------- Hakem ---------- */
function reviewerSteps(m){const st=m?.state||'';const bad=st==='Reddetti';
  return `<div class="timeline"><div data-n="1" class="done">Atandı</div><div data-n="${bad?'✕':'2'}" class="${bad?'bad':st==='Atandı'?'now':'done'}">${bad?'Reddedildi':'Kabul'}</div><div data-n="3" class="${st==='Rapor geldi'?'done':st==='Kabul etti'?'now':''}">Rapor</div></div>`}
function paneDuty(pane,row,P){const m=P.me,out=errBox();
  if(!m)return pane.append(h('<p class="note2">Hesabınız bu başvurudaki hakem kaydına henüz bağlanmadı. Yönetici şirket bağladığında hakemlik işlemleri burada açılır.</p>'));
  pane.append(h(reviewerSteps(m)),h(`<dl class="kv"><dt>Hakem kaydı</dt><dd>${escp(m.name)}</dd><dt>Durum</dt><dd>${escp(m.state)}</dd>${m.acceptDue&&m.state==='Atandı'?`<dt>Kabul son tarihi</dt><dd>${trD(m.acceptDue)} (${dueText(m.acceptDue)})</dd>`:''}${m.evalDue?`<dt>Değerlendirme son tarihi</dt><dd>${trD(m.evalDue)} (${dueText(m.evalDue)})</dd>`:''}${m.extRequest?`<dt>Uzatma talebi</dt><dd>${m.extRequest.days} gün · onay bekliyor</dd>`:''}</dl>`));
  if(m.state==='Atandı'){const why=el('input',{placeholder:'Reddederseniz gerekçe (ör. çıkar çatışması, uzmanlık dışı)',maxLength:1000});
    const ok=el('button',{className:'btn rc',type:'button',textContent:'Hakemliği kabul ediyorum'}),no=el('button',{className:'btn bad',type:'button',textContent:'Reddet'});
    ok.onclick=()=>{keepTab[row.id]='report';act(row,{action:'accept'},ok,out)};no.onclick=()=>{if(!why.value.trim())return show(out,'Ret gerekçesi yazın.');act(row,{action:'decline',note:why.value},no,out)};
    pane.append(h('<h4 style="margin:4px 0 8px">Hakemlik daveti (TLP-07)</h4>'),el('label',{className:'fld'},'Ret gerekçesi',why),out,el('div',{className:'acts'},ok,no))}
  if(m.state==='Kabul etti'&&!m.extRequest){const d=el('input',{type:'number',min:1,max:30,value:5}),why=el('input',{maxLength:1000,placeholder:'Gerekçe'}),b=el('button',{className:'btn line',type:'button',textContent:'Uzatma talep et'});
    b.onclick=()=>{if(!why.value.trim())return show(out,'Gerekçe yazın.');keepTab[row.id]='duty';act(row,{action:'extension',days:d.value,note:why.value},b,out)};
    pane.append(h('<h4 style="margin:12px 0 8px">Süre uzatma talebi (TLP-07)</h4>'),el('div',{className:'row2'},el('label',{className:'fld'},'Ek gün (1-30)',d),el('label',{className:'fld'},'Gerekçe',why)),out,el('div',{className:'acts'},b))}}
function paneReport(pane,row,P){const m=P.me,out=errBox();
  if(!m)return pane.append(h('<p class="note2">Hakem kaydınız bağlandığında rapor formu açılır.</p>'));
  if(m.state==='Atandı')return pane.append(h('<p class="note2">Rapor göndermek için önce “Hakemlik” sekmesinden daveti kabul edin.</p>'));
  if(m.state==='Reddetti')return pane.append(h('<p class="note2">Bu hakemliği reddettiniz.</p>'));
  if(m.opinion)pane.append(h(`<div class="item"><h4>Gönderdiğiniz rapor <span class="pill2" style="--c:${OPINION_COLOR[m.opinion]}">${escp(m.opinion)}</span><span class="pill2">${m.score}/100</span>${m.signed?'<span class="pill2" style="--c:#176b54">İmzalı</span>':'<span class="pill2" style="--c:#c0392b">İmza bulunamadı</span>'}</h4><small>Yeni rapor gönderirseniz öncekinin yerine geçer.</small></div>`));
  const seg=el('div',{className:'seg'});Object.entries(OPINION_COLOR).forEach(([o,c],i)=>seg.append(el('label',{style:`--c:${c}`},el('input',{type:'radio',name:'op'+row.id,value:o,checked:m.opinion?m.opinion===o:i===0}),o)));
  const range=el('input',{type:'range',min:0,max:100,value:m.score??70}),outp=el('output',{textContent:(m.score??70)});range.oninput=()=>outp.textContent=range.value;
  const cm=el('textarea',{rows:4,maxLength:3000,placeholder:'Projenin güçlü ve zayıf yönleri, öneriler ve kararınızın gerekçesi…'});
  const drop=dropzone('İmzalı hakem raporu (PDF/Word)','.pdf,.docx'),b=el('button',{className:'btn rc',type:'button',textContent:'Raporu gönder'});
  b.onclick=async()=>{const f=drop.file();if(!cm.value.trim())return show(out,'Gerekçe yazın.');if(!f)return show(out,'Rapor dosyasını ekleyin.');keepTab[row.id]='report';act(row,{action:'report',opinion:seg.querySelector('input:checked').value,score:range.value,note:cm.value,name:f.name,data:await fileB64(f)},b,out)};
  pane.append(h('<h4 style="margin:4px 0 8px">Değerlendirme raporu (TLP-08, 21)</h4>'),el('div',{className:'fld',textContent:'Görüşünüz'}),seg,el('div',{className:'fld',textContent:'Puan'}),el('div',{className:'score'},range,outp),el('label',{className:'fld'},'Gerekçe',cm),drop,
    h('<p class="note2">PDF veya Word dosyasındaki elektronik imza otomatik tanınır; ıslak imzalı taranmış raporu yönetici şirket elle onaylar.</p>'),out,el('div',{className:'acts'},b))}
function paneReviewerQA(pane,row,P){const out=errBox(),qa=P.qa||[];
  pane.append(qa.length?h(`<div class="chat">${qa.map(q=>`<div class="bubble q"><small>Soru · ${trD((q.at||'').slice(0,10))}</small>${escp(q.question)}</div>${q.answer?`<div class="bubble a"><small>Firma cevabı</small>${escp(q.answer)}</div>`:'<div class="bubble a" style="opacity:.6"><small>Firma</small>Cevap bekleniyor…</div>'}`).join('')}</div>`):h('<p class="note2">Henüz soru sorulmadı.</p>'));
  if(!P.me||P.me.state==='Reddetti')return;
  const t=el('textarea',{rows:2,maxLength:2000,placeholder:'Firmaya sormak istediğiniz soru…'}),b=el('button',{className:'btn rc',type:'button',textContent:'Soruyu gönder'});t.style.marginTop='12px';
  b.onclick=()=>{if(!t.value.trim())return show(out,'Soru yazın.');keepTab[row.id]='qa';act(row,{action:'question',note:t.value},b,out)};
  pane.append(t,out,el('div',{className:'acts'},b))}

/* ---------- Onay yetkilisi ---------- */
function paneReviews(pane,row,P){const rv=P.reviews||[];
  pane.append(h(`<dl class="kv"><dt>Komisyon kararı</dt><dd>${escp(P.decision||'Henüz verilmedi')}</dd>${P.decisionNote?`<dt>Gerekçe</dt><dd>${escp(P.decisionNote)}</dd>`:''}<dt>Destekli proje istisnası</dt><dd>${P.exception?'Talep var':'Yok'}</dd></dl>`));
  if(!rv.length)return pane.append(h('<p class="note2">Henüz hakem değerlendirmesi yok.</p>'));
  const avg=rv.filter(x=>x.score!=null);if(avg.length)pane.append(h(`<p class="note2">Ortalama puan: <b>${Math.round(avg.reduce((a,x)=>a+x.score,0)/avg.length)}</b>/100 · ${avg.length} rapor</p>`));
  pane.append(h(`<div>${rv.map(x=>`<div class="item"><h4>${escp(x.name)} <small>${escp(x.kind)}</small> <span class="pill2">${escp(x.state)}</span>${x.opinion?`<span class="pill2" style="--c:${OPINION_COLOR[x.opinion]}">${escp(x.opinion)}</span><span class="pill2">${x.score}/100</span>`:''}${x.state==='Rapor geldi'?(x.signed?'<span class="pill2" style="--c:#176b54">İmzalı</span>':'<span class="pill2" style="--c:#c0392b">İmzasız</span>'):''}</h4></div>`).join('')}</div>`))}
function paneApprove(pane,row,P){const A=P.approvals||{},out=errBox();
  const done=Object.entries(A);if(done.length)pane.append(h(`<div>${done.map(([k,v])=>`<div class="item"><h4>${k==='decision'?'Komisyon kararı':'Destekli proje istisnası'} <span class="pill2" style="--c:${v.result==='Onaylandı'?'#176b54':'#c0392b'}">${escp(v.result)}</span></h4><p>${escp(v.note)}</p><small>${trD((v.at||'').slice(0,10))}</small></div>`).join('')}</div>`));
  if(!P.decision&&!P.exception)return pane.append(h('<p class="note2">Komisyon kararı verildiğinde onayınız burada istenecek.</p>'));
  const tg=el('div',{className:'seg'});if(P.decision)tg.append(el('label',{style:'--c:var(--rc)'},el('input',{type:'radio',name:'tg'+row.id,value:'decision',checked:true}),`Komisyon kararı (${P.decision})`));
  if(P.exception)tg.append(el('label',{style:'--c:var(--rc)'},el('input',{type:'radio',name:'tg'+row.id,value:'exception',checked:!P.decision}),'Destekli proje istisnası (TLP-10)'));
  const nt=el('textarea',{rows:3,maxLength:2000,placeholder:'Kararınızın gerekçesi (zorunlu)'});
  const yes=el('button',{className:'btn rc',type:'button',textContent:'✓ Onaylıyorum'}),no=el('button',{className:'btn bad',type:'button',textContent:'✕ Reddediyorum'});
  const send=(res,b)=>{if(!nt.value.trim())return show(out,'Gerekçe yazın.');keepTab[row.id]='approve';act(row,{action:'approve',target:tg.querySelector('input:checked').value,result:res,note:nt.value},b,out)};
  yes.onclick=()=>send('Onaylandı',yes);no.onclick=()=>send('Reddedildi',no);
  pane.append(h('<h4 style="margin:8px 0 8px">Gerekçeli onay (TLP-10, 24)</h4>'),el('div',{className:'fld',textContent:'Konu'}),tg,el('label',{className:'fld'},'Gerekçe',nt),out,el('div',{className:'acts'},yes,no))}
