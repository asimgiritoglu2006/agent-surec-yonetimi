/* Kenar çubuğu: gruplu menü, yönetici şirket menüsü, profil menüsü, hızlı git (Ctrl+K).
   En son yüklenir; nav() fonksiyonunu değiştirir, veriye dokunmaz. */
let me={username:'',role:'',role_label:''};
const NAV_GROUPS=[['Genel',['overview']],['Süreçler',['applications','reviewers','companies','monthly','finish']],['Belge ve agent',['documents','agent']],['Yönetim',['reports','settings','connection','mail']]];
const go=id=>{page=id;query='';filter='all';closeMenus();render();window.scrollTo({top:0})};

// Gruplu sol menü (Genel, Süreçler, Belge ve agent, Yönetim).
nav=function(){
  const byId=Object.fromEntries(menus.map(m=>[m[0],m])),used=new Set();
  let html='';
  for(const [label,ids] of NAV_GROUPS){
    const items=ids.filter(i=>byId[i]);if(!items.length)continue;
    html+=`<div class="nav-group">${label}</div>`;
    for(const id of items){used.add(id);const [,icon,title]=byId[id];
      html+=`<button class="${page===id?'active':''}" data-page="${id}"><span class="symbol">${icon}</span>${title}${id==='applications'?`<span class="count">${records.length}</span>`:''}</button>`}
    if(label==='Yönetim'&&me.role==='admin')html+=`<a class="navlink" href="kullanicilar.html"><span class="symbol">☺</span>Kullanıcılar</a>`;
  }
  const rest=menus.filter(m=>!used.has(m[0]));   // ileride eklenen sayfalar kaybolmasın
  if(rest.length)html+=`<div class="nav-group">Diğer</div>`+rest.map(([id,icon,title])=>`<button class="${page===id?'active':''}" data-page="${id}"><span class="symbol">${icon}</span>${title}</button>`).join('');
  $('#nav').innerHTML=html;
  document.querySelectorAll('#nav [data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));
};

/* Açılır menüler */
function closeMenus(){for(const [btn,menu] of [['#workspaceBtn','#workspaceMenu'],['#profileBtn','#profileMenu']]){$(menu).hidden=true;$(btn).setAttribute('aria-expanded','false')}}
// Menüyü açar/kapatır.
function toggle(btn,menu,build){const open=$(menu).hidden;closeMenus();if(!open)return;$(menu).innerHTML=build();$(menu).hidden=false;$(btn).setAttribute('aria-expanded','true');
  $(menu).querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
  $(menu).querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{closeMenus();ACTIONS[b.dataset.act]()})}
const ACTIONS={
  newRecord:()=>$('#newRecord').click(),
  logout:async()=>{try{await fetch('/api/logout',{method:'POST',headers:{'X-Agent-Login':'1'}})}catch{}location.replace('/?t='+Date.now())},
  password:()=>location.assign('giris.html?parola=1'),
  palette:()=>openPalette(),
};
// "Yönetici şirket" menüsü: özet sayılar ve kısayollar.
function workspaceMenu(){
  const late=records.filter(r=>r.status==='Gecikmiş').length,open=records.filter(r=>r.status!=='Kontrol tamamlandı').length;
  return `<div class="ph"><b>Yönetici şirket</b><small>Agent · ${esc(typeof dbLabel==='string'?dbLabel:'')}</small></div>
  <div class="stats"><div><b>${records.length}</b><small>Başvuru</small></div><div><b>${open}</b><small>Açık</small></div><div><b style="${late?'color:#b3261e':''}">${late}</b><small>Gecikmiş</small></div></div>
  <button data-act="newRecord">＋ Yeni başvuru</button>
  <button data-go="applications">▤ Tüm başvurular</button>
  <button data-go="documents">▧ Belge yükle / incele</button>
  <button data-go="reports">⇩ Rapor ve Excel</button>
  <hr><button data-go="settings">⚙ Kural ve süre ayarları</button>${me.role==='admin'?'<a href="kullanicilar.html">☺ Kullanıcılar ve yetkiler</a>':''}`}
// Profil menüsü: parola, kullanıcılar, çıkış.
function profileMenu(){
  return `<div class="ph"><b>${esc(me.username||'—')}</b><small>${esc(me.role_label||'')}</small></div>
  <button data-act="password">🔑 Parola değiştir</button>
  ${me.role==='admin'?'<a href="kullanicilar.html">☺ Kullanıcıları yönet</a>':''}
  <button data-go="connection">✺ AI bağlantısı</button>
  <button data-act="palette">⌕ Hızlı git <kbd style="margin-left:auto">Ctrl K</kbd></button>
  <hr><button data-act="logout" class="danger">⎋ Çıkış yap</button>`}
$('#workspaceBtn').onclick=e=>{e.stopPropagation();toggle('#workspaceBtn','#workspaceMenu',workspaceMenu)};
$('#profileBtn').onclick=e=>{e.stopPropagation();toggle('#profileBtn','#profileMenu',profileMenu)};
document.querySelector('.profile').addEventListener('click',e=>{if(e.target.closest('#profileBtn'))return;$('#profileBtn').click()});
document.addEventListener('click',e=>{if(!e.target.closest('.menu-anchor'))closeMenus()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenus();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openPalette()}});

/* Hızlı git */
let palItems=[],palIndex=0;
// Ctrl+K hızlı git penceresi.
function openPalette(){closeMenus();const d=$('#palette');if(d.open)return;$('#paletteInput').value='';fillPalette();d.showModal();$('#paletteInput').focus()}
// Hızlı git sonuçlarını süzer.
function fillPalette(){
  const q=$('#paletteInput').value.toLocaleLowerCase('tr-TR').trim();
  const pages=menus.map(([id,icon,title])=>({icon,title,sub:'Sayfa',run:()=>go(id)}));
  if(me.role==='admin')pages.push({icon:'☺',title:'Kullanıcılar',sub:'Sayfa',run:()=>location.assign('kullanicilar.html')});
  pages.push({icon:'＋',title:'Yeni başvuru',sub:'İşlem',run:()=>{$('#palette').close();ACTIONS.newRecord()}},{icon:'🔑',title:'Parola değiştir',sub:'İşlem',run:ACTIONS.password},{icon:'⎋',title:'Çıkış yap',sub:'İşlem',run:ACTIONS.logout});
  const recs=records.map(r=>({icon:'▤',title:r.name+' — '+r.project,sub:stages[r.stage]+' · '+r.status,run:()=>{$('#palette').close();detail(r.id)}}));
  palItems=[...pages,...recs].filter(x=>!q||(x.title+' '+x.sub).toLocaleLowerCase('tr-TR').includes(q)).slice(0,40);palIndex=0;drawPalette()}
// Hızlı git listesini çizer.
function drawPalette(){$('#paletteList').innerHTML=palItems.length?palItems.map((x,i)=>`<button class="${i===palIndex?'on':''}" data-i="${i}" role="option"><span>${x.icon}</span>${esc(x.title)}<small>${esc(x.sub)}</small></button>`).join(''):'<p class="palette-hint" style="border:0">Sonuç yok.</p>';
  $('#paletteList').querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>runPalette(Number(b.dataset.i)));$('#paletteList .on')?.scrollIntoView({block:'nearest'})}
// Seçilen sonuca gider.
function runPalette(i){const x=palItems[i];if(!x)return;if($('#palette').open)$('#palette').close();x.run()}
$('#paletteInput').oninput=fillPalette;
$('#paletteInput').onkeydown=e=>{if(e.key==='ArrowDown'){palIndex=Math.min(palIndex+1,palItems.length-1);drawPalette();e.preventDefault()}else if(e.key==='ArrowUp'){palIndex=Math.max(palIndex-1,0);drawPalette();e.preventDefault()}else if(e.key==='Enter'){e.preventDefault();runPalette(palIndex)}};
$('#quickBtn').onclick=openPalette;

/* Kullanıcı bilgisi ve tarih */
$('#today').textContent=new Date().toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'});
fetch('/api/me').then(r=>r.ok?r.json():null).then(m=>{if(!m)return;me=m;
  $('#avatar').textContent=(m.username||'A').slice(0,2).toUpperCase();
  $('#profileName').firstChild.textContent=m.username;$('#profileRole').textContent=m.role_label;nav();if(typeof navAlerts==='function')navAlerts()}).catch(()=>{});
nav();
