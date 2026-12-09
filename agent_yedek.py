"""Yerel, çevrimdışı tam veri yedeği. Sunucuyu durdurduktan sonra çalıştırın."""
import argparse,base64,hashlib,json
from pathlib import Path
import server as s
TABLES="records spaces reviewer_pool app_kv documents document_revisions agent_runs agent_tasks agent_users agent_access role_actions document_access".split()
# İkili veriyi (belge dosyası) JSON'a yazılabilir hâle getirir.
def encode(x):return {"blob":base64.b64encode(x).decode()} if isinstance(x,(bytes,bytearray)) else x
# Yedekteki veriyi geri çözer.
def decode(x):return base64.b64decode(x["blob"],validate=True) if isinstance(x,dict) else x
# Tüm tabloları tek bir JSON yedek dosyasına yazar.
def backup(con,path):
    tables={}
    for t in TABLES:
        cur=con.execute("SELECT * FROM "+t)
        cols=[d[0] for d in cur.description]
        tables[t]=[cols,[[encode(r[k]) for k in cols] for r in cur.fetchall()]]
    raw=json.dumps(tables,ensure_ascii=False).encode()
    with path.open('x',encoding='utf8') as f:json.dump({"version":1,"sha256":hashlib.sha256(raw).hexdigest(),"data":raw.decode()},f,ensure_ascii=False)
# Yedeği boş bir veritabanına geri yükler.
def restore(con,path):
    payload=json.loads(path.read_text(encoding='utf8'));raw=payload['data'].encode()
    if payload.get('version')!=1 or hashlib.sha256(raw).hexdigest()!=payload['sha256']:raise ValueError("Yedek doğrulanamadı.")
    tables=json.loads(raw)
    if set(tables)!=set(TABLES):raise ValueError("Yedek eksik.")
    for t in TABLES:
        cur=con.execute("SELECT * FROM "+t+" LIMIT 1")
        if cur.fetchone():raise ValueError("Hedef boş değil; mevcut verilerin üzerine yazılmaz.")
        if set(tables[t][0])!={d[0] for d in cur.description}:raise ValueError("Şema uyuşmuyor: "+t)
    for t in TABLES:
        cols,rows=tables[t]
        if rows:con.executemany("INSERT INTO "+t+" ("+",".join("`"+k+"`" for k in cols)+") VALUES ("+",".join("?" for k in cols)+")",[[decode(x) for x in row] for row in rows])
if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('mode',choices=['al','geri-yukle']);a.add_argument('dosya',type=Path);args=a.parse_args()
    s.initialize()
    with s.db() as con:(backup if args.mode=='al' else restore)(con,args.dosya)
    print("Tamamlandı.")
