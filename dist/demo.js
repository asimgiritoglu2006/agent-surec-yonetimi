/* Örnek veri: sunum ve deneme için kurgusal firmalar. "demo" işaretiyle eklenir, Kural yönetimi > Veri ve yedek'ten tek tıkla silinir. */
const pastISO=n=>{const d=new Date();d.setDate(d.getDate()-n);return fmtISO(d)};
const futureISO=n=>addDays(today(),n,'calendar');
const monthsAgo=n=>{const d=new Date();d.setDate(15);d.setMonth(d.getMonth()-n);return fmtISO(d).slice(0,7)};
let demoSeq=0;
const demoPool=()=>[
{id:'demo-p1',name:'Prof. Dr. Selin Aydın',kind:'Akademisyen',field:'robotik, otonom sistemler',demo:true},
{id:'demo-p2',name:'Doç. Dr. Kerem Yıldız',kind:'Akademisyen',field:'yapay zekâ, görüntü işleme',demo:true},
{id:'demo-p3',name:'Dr. Elif Korkmaz',kind:'Akademisyen',field:'enerji sistemleri, batarya',demo:true},
{id:'demo-p4',name:'Mert Sönmez',kind:'Özel sektör',field:'yazılım, veri platformları',demo:true},
{id:'demo-p5',name:'Zeynep Arslan',kind:'Özel sektör',field:'tarım teknolojileri',demo:true},
{id:'demo-p6',name:'Prof. Dr. Cem Taşkın',kind:'Akademisyen',field:'biyoteknoloji, gıda',demo:true}];
const demoSpaces=()=>[
{id:'demo-s1',name:'Ofis A-101',kind:'Ofis',area:36,demo:true},
{id:'demo-s2',name:'Ofis A-102',kind:'Ofis',area:24,demo:true},
{id:'demo-s3',name:'Ofis A-103',kind:'Ofis',area:30,demo:true},
{id:'demo-s4',name:'Atölye B-01',kind:'Atölye',area:60,demo:true},
{id:'demo-s5',name:'Atölye B-02',kind:'Atölye',area:48,demo:true}];

// Sunum için kurgusal örnek başvurular ekler.
function loadDemo(){
const P=demoPool(),S=demoSpaces(),pp=id=>P.find(x=>x.id===id),sp=id=>S.find(x=>x.id===id);
P.forEach(p=>{if(!pool.some(x=>x.id===p.id))pool.push(p)});
S.forEach(x=>{if(!spaces.some(y=>y.id===x.id))spaces.push(x)});
const mk=(name,project,type,stage)=>{const r=ensure({id:Date.now()+(demoSeq++),name,project,type,stage,status:'',due:'',docs:[true,true,true,true],demo:true});
r.log.push({t:new Date().toISOString(),text:'Örnek veri olarak eklendi'});if(stage>=1)r.fee={ok:true,by:'Örnek Kontrolcü',note:'',at:pastISO(20)};return r};
const rv=(id,state,extra)=>{const p=pp(id);return Object.assign({id:uid(),poolId:p.id,name:p.name,kind:p.kind,field:p.field,state,acceptDue:'',evalDue:'',signed:false,extended:0},extra||{})};
const done=(...ids)=>ids.map(id=>rv(id,'Rapor geldi',{signed:true}));
const alloc=(r,id,people)=>{r.space={spaceId:id,people,date:pastISO(15)};r.spaceHistory.unshift({t:pastISO(15),text:`Tahsis edildi: ${sp(id).name} (${people} kişi)`})};
const month=(n,all,locked)=>{const m={noActivity:false,locked:locked?pastISO(n*28):''};MITEMS.forEach(([k],i)=>m[k]=all||i<4);return m};
const out=[];

let r=mk('Orbit Robotik Teknolojileri','Otonom depo robotu','Ar-Ge',0);r.docs=[true,true,false,false];r.fee={ok:false,by:'',note:'',at:''};out.push(r);
r=mk('Lumen Biyoteknoloji','Hızlı tanı kiti','Kuluçka',1);r.docs=[true,true,true,false];out.push(r);
r=mk('Verda Tarım Teknolojileri','Sera iklim yapay zekâsı','Ar-Ge',2);r.due=pastISO(3);r.revisions=[{id:uid(),text:'Kilit personel özgeçmişi eksik',due:futureISO(2),created:pastISO(5),notified:pastISO(4),resolved:''}];out.push(r);
r=mk('Pera Enerji Sistemleri','Batarya yönetim yazılımı','Ar-Ge',3);
r.reviewers=[rv('demo-p3','Rapor geldi',{signed:false}),rv('demo-p1','Kabul etti',{evalDue:futureISO(6)}),rv('demo-p5','Atandı',{acceptDue:futureISO(2)})];
r.meeting={date:futureISO(5),link:'https://toplanti.ornek/pera',notes:''};out.push(r);
r=mk('Kuzey Yazılım','Belediye veri platformu','Kuluçka',3);r.reviewers=[rv('demo-p2','Atandı',{acceptDue:pastISO(4)})];out.push(r);
r=mk('Beta Kimya Çözümleri','Biyobozunur ambalaj','Ar-Ge',3);r.reviewers=[...done('demo-p6','demo-p3'),rv('demo-p5','Rapor geldi',{signed:true})];r.decision='Ret';r.decisionNote='Teknik yeterlilik ve pazar analizi yetersiz bulundu.';out.push(r);
r=mk('Maviay Denizcilik','Su altı inceleme dronu','Ar-Ge',4);r.reviewers=done('demo-p1','demo-p2','demo-p5');r.decision='Kabul';out.push(r);
r=mk('Eksen Mekatronik','Hassas eksen kontrol modülü','Ar-Ge',5);r.reviewers=done('demo-p1','demo-p2','demo-p4');r.decision='Kabul';alloc(r,'demo-s1',5);r.acceptDocs=[true,true,true,false,false];out.push(r);
r=mk('Delta Yapay Zekâ','Metin sınıflandırma servisi','Ar-Ge',6);r.reviewers=done('demo-p2','demo-p3','demo-p4');r.decision='Kabul';alloc(r,'demo-s2',3);r.acceptDocs=[true,true,true,true,true];
r.monthly[monthsAgo(1)]=month(1,true,true);r.monthly[curMonth()]=month(0,false,false);out.push(r);
r=mk('Ege Gıda Teknolojileri','Raf ömrü tahmin modeli','Kuluçka',7);r.reviewers=done('demo-p6');r.decision='Kabul';alloc(r,'demo-s4',4);r.acceptDocs=[true,true,true,true,true];
r.monthly[monthsAgo(2)]=month(2,true,true);r.monthly[monthsAgo(1)]=month(1,true,true);r.finish={reviewersOk:true,reviewersNote:'',date:futureISO(7),result:'',reason:''};out.push(r);
r=mk('Atlas Mimarlık Teknolojileri','Parametrik tasarım aracı','Ar-Ge',7);r.reviewers=done('demo-p1','demo-p2','demo-p4');r.decision='Kabul';r.acceptDocs=[true,true,true,true,true];
r.monthly[monthsAgo(3)]=month(3,true,true);r.finish={reviewersOk:true,reviewersNote:'',date:pastISO(8),result:'Başarılı',reason:''};r.closed={result:'Başarılı',reason:'',date:pastISO(6)};
r.spaceHistory=[{t:pastISO(6),text:'Tahsis kaldırıldı: Ofis A-103 (proje sonlandı)'},{t:pastISO(400),text:'Tahsis edildi: Ofis A-103 (4 kişi)'}];out.push(r);

records.push(...out);
tasks.push(out[2].id);
events.unshift({text:`Örnek veriler yüklendi (${out.length} başvuru)`,time:new Date().toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})});
return out.length}

// Örnek verileri tek tıkla siler.
function clearDemo(){
const ids=new Set(records.filter(r=>r.demo).map(r=>r.id));
const n=ids.size+spaces.filter(s=>s.demo).length+pool.filter(p=>p.demo).length;
if(!n)return 0;
records=records.filter(r=>!r.demo);
tasks=tasks.filter(id=>!ids.has(id));
spaces=spaces.filter(s=>!s.demo||records.some(r=>r.space&&r.space.spaceId===s.id));
pool=pool.filter(p=>!p.demo||records.some(r=>r.reviewers.some(x=>x.poolId===p.id)));
return n}
