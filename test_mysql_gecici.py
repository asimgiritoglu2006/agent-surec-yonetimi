"""MySQL üzerinde geçici tablolarla paylaşım, aylık form, CSV ve e-posta taslağı testleri."""
import server as s,agent_islemler as o,json,io
from openpyxl import load_workbook
if s.CONFIG['db']!='mysql':raise SystemExit('Bu test yalnızca MySQL ile çalışır (agent_ayar.json içinde "db": "mysql").')
s.initialize()
with s.db() as c:
 for t in ['records','documents','agent_users','agent_access']:
  ddl=c.execute('SHOW CREATE TABLE '+t).fetchone()['Create Table'];c.execute(ddl.replace('CREATE TABLE','CREATE TEMPORARY TABLE',1))
 c.execute(o.DDL.replace('CREATE TABLE IF NOT EXISTS','CREATE TEMPORARY TABLE'))
 rec={'name':'Deneme','project':'Test','type':'Ar-Ge','monthly':{'2026-11':{'report':True,'deliveryHistory':[dict(at='2026-11-13',refStaff=1,sentStaff=1,refHours=2,sentHours=2,result='Uyumlu')]}},'revisions':[dict(text='Deneme',due='2026-11-20')]}
 c.execute("INSERT INTO records (id,position,name,project,type,stage,status,due,data,updated) VALUES (?,?,?,?,?,?,?,?,?,?)",(1,1,'Deneme','Test','Ar-Ge',6,'Test','',json.dumps(rec),'2026-11-13'))
 c.execute("INSERT INTO documents(id,name,company,category,created,text,report,application_id,review,note) VALUES (?,?,?,?,?,?,?,?,?,?)",('x','Test','Deneme','monthly','2026-11-13','Metin','[]',1,'',''))
 s.auth.provision(c,'firma','test-only-password','firm',[1])
 assert not o.read_shared(c,'firma','x')
 o.grant(c,'x','firma',True);assert o.read_shared(c,'firma','x')['text']=='Metin'
 assert not o.read_shared(c,'baskasi','x');o.grant(c,'x','firma',False);assert not o.read_shared(c,'firma','x')
 form=load_workbook(io.BytesIO(o.monthly(o.record(c,1),'2026-11')));assert form.worksheets[1]['F5'].value=='Uyumlu' and form.worksheets[1].tables
 import rapor
 assert rapor.parse_csv(o.exchange([rec]).decode('utf-8-sig'))==[['Deneme','Test','Ar-Ge']]
 assert b'X-Unsent: 1' in o.notice(rec,'test@example.invalid')
 print('PASS MySQL: temporary tables; grant / revoke, monthly form, CSV round trip, notification draft')
