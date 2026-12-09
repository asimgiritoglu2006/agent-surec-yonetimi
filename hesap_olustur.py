"""Komut satırından kullanıcı hesabı açma aracı: python hesap_olustur.py"""
import getpass
import server as s
# Komut satırından hesap açma: rol, başvuru, kullanıcı adı ve parola sorar.
def main():
    s.initialize()
    with s.db() as con:
        print("1: Kontrol personeli   2: Firma   3: Muhasebe   4: Hakem   5: Onay yetkilisi   6: Sistem yöneticisi")
        role={'1':'staff','2':'firm','3':'accounting','4':'reviewer','5':'approver','6':'admin'}.get(input("Hesap türü: ").strip())
        ids=[]
        if role in ('firm','accounting','reviewer','approver'):
            for r in con.execute("SELECT id,name,project FROM records ORDER BY id").fetchall(): print(r['id'],r['name'],r['project'])
            ids=[int(i.strip()) for i in input("Yetkili başvuru numaraları (virgülle): ").split(',')]
        name=input("Kullanıcı adı: ");pw=getpass.getpass("Parola (en az 8 karakter): ")
        if pw!=getpass.getpass("Parola tekrar: "): raise ValueError("Parolalar farklı.")
        s.auth.provision(con,name,pw,role,ids)
    print("Hesap oluşturuldu.")
if __name__=='__main__':
    try: main()
    except (ValueError,RuntimeError) as e: raise SystemExit(str(e))
