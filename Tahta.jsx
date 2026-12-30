import { useEffect, useRef, useState } from "react";
import { baglan } from "./baglanti.js";
import { GENISLIK, YUKSEKLIK, tahtaCiz, vurdu, yeniId } from "./cizim.js";

const RENKLER = ["#111111", "#e03131", "#2f9e44", "#1971c2", "#f08c00", "#9c36b5"];
const ETIKET = {
  baglaniyor: "Bağlanıyor...",
  bagli: "Bağlı",
  koptu: "Bağlantı koptu",
};
const NOKTA_SINIRI = 4000; // sunucudaki sınırla aynı

// Kişiye kimliğinden sabit bir renk verir
function kisiRengi(id) {
  let toplam = 0;
  for (const harf of id) toplam = (toplam * 31 + harf.charCodeAt(0)) % 360;
  return `hsl(${toplam} 70% 40%)`;
}

export default function Tahta({ ad, oda, cik }) {
  const [durum, setDurum] = useState("baglaniyor");
  const [kullanicilar, setKullanicilar] = useState([]);
  const [imlecler, setImlecler] = useState({});
  const [arac, setArac] = useState("kalem");
  const [renk, setRenk] = useState(RENKLER[0]);
  const [kalinlik, setKalinlik] = useState(4);
  const [bilgi, setBilgi] = useState("");

  const tuval = useRef(null);
  const baglanti = useRef(null);
  const cizgiler = useRef(new Map()); // bu ekrandaki tahta
  const silinen = useRef(new Set());  // silinmiş kimlikler (geç gelen noktaları yoksay)
  const yigin = useRef([]);           // kendi çizgilerim (geri al için)
  const aktif = useRef(null);         // şu an çizdiğim çizgi
  const bekleyen = useRef([]);        // gönderilmeyi bekleyen noktalar
  const basili = useRef(false);
  const ben = useRef("");
  const sayac = useRef(0);
  const sonImlec = useRef(0);
  const sonSilgi = useRef(null);      // silgi'nin önceki konumu
  const kirli = useRef(true);
  const ayar = useRef({});
  ayar.current = { arac, renk, kalinlik, durum };

  const bagli = durum === "bagli";

  function isaretle(id) {
    silinen.current.add(id);
    if (silinen.current.size > 10000) {
      silinen.current.delete(silinen.current.values().next().value);
    }
  }

  function yerelSil(id) {
    isaretle(id);
    cizgiler.current.delete(id);
    if (aktif.current === id) {
      aktif.current = null;
      bekleyen.current = [];
    }
    kirli.current = true;
  }

  function gonder(veri) {
    baglanti.current?.gonder(veri);
  }

  // Bekleyen noktaları sunucuya yollar
  function akit() {
    const id = aktif.current;
    const c = id && cizgiler.current.get(id);
    if (!c || bekleyen.current.length === 0) return;
    const noktalar = bekleyen.current;
    bekleyen.current = [];
    for (let i = 0; i < noktalar.length; i += 50) {
      gonder({
        t: "nokta", id, renk: c.renk, kalinlik: c.kalinlik,
        noktalar: noktalar.slice(i, i + 50),
      });
    }
  }

  function mesajGeldi(m) {
    const harita = cizgiler.current;
    switch (m.t) {
      case "durum": // girişte ve her yeniden bağlanmada tahtanın tamamı gelir
        ben.current = m.ben;
        harita.clear();
        silinen.current.clear();
        yigin.current = [];
        aktif.current = null;
        bekleyen.current = [];
        for (const c of m.cizgiler) harita.set(c.id, c);
        setKullanicilar(m.kullanicilar);
        setImlecler({});
        setDurum("bagli");
        break;
      case "kullanicilar":
        setKullanicilar(m.liste);
        setImlecler((onceki) => {
          const kalan = {};
          for (const k of m.liste) if (onceki[k.id]) kalan[k.id] = onceki[k.id];
          return kalan;
        });
        break;
      case "nokta": {
        if (silinen.current.has(m.id)) break;
        const var_ = harita.get(m.id);
        if (var_) {
          var_.noktalar.push(...m.noktalar);
        } else {
          harita.set(m.id, {
            id: m.id, sahip: m.sahip, sira: m.sira,
            renk: m.renk, kalinlik: m.kalinlik, noktalar: [...m.noktalar],
          });
        }
        break;
      }
      case "onay": {
        const c = harita.get(m.id);
        if (c) c.sira = m.sira;
        break;
      }
      case "sil":
        yerelSil(m.id);
        break;
      case "temizle":
        for (const id of harita.keys()) isaretle(id);
        harita.clear();
        yigin.current = [];
        aktif.current = null;
        bekleyen.current = [];
        break;
      case "imlec":
        setImlecler((onceki) => ({ ...onceki, [m.id]: { x: m.x, y: m.y } }));
        break;
      case "uyari":
        setBilgi(m.mesaj);
        break;
      case "hata":
        cik(m.mesaj);
        break;
      default:
    }
    kirli.current = true;
  }

  useEffect(() => {
    const ctx = tuval.current.getContext("2d");
    let kare;
    const dongu = () => {
      if (kirli.current) {
        kirli.current = false;
        tahtaCiz(ctx, cizgiler.current);
      }
      kare = requestAnimationFrame(dongu);
    };
    dongu();

    baglanti.current = baglan({
      oda, ad, mesajGeldi,
      durumDegisti: (yeni) => {
        setDurum(yeni);
        if (yeni !== "bagli") basili.current = false;
      },
    });
    const nabiz = setInterval(akit, 40);

    return () => {
      cancelAnimationFrame(kare);
      clearInterval(nabiz);
      baglanti.current.kapat();
    };
  }, [ad, oda]);

  function konum(olay) {
    const r = tuval.current.getBoundingClientRect();
    const al = (deger, en) =>
      Math.round(Math.max(0, Math.min(1, deger)) * en * 10) / 10;
    return [
      al((olay.clientX - r.left) / r.width, GENISLIK),
      al((olay.clientY - r.top) / r.height, YUKSEKLIK),
    ];
  }

  // Hızlı sürüklemede çizgi ıskalanmasın diye önceki konumdan şimdikine
  // giden yolun üzerindeki noktalar da denenir
  function silgiyleSil(x, y) {
    const [ox, oy] = sonSilgi.current ?? [x, y];
    sonSilgi.current = [x, y];
    const adim = Math.max(1, Math.ceil(Math.hypot(x - ox, y - oy) / 6));
    for (let i = 1; i <= adim; i++) {
      const px = ox + ((x - ox) * i) / adim;
      const py = oy + ((y - oy) * i) / adim;
      for (const c of [...cizgiler.current.values()]) {
        if (vurdu(c, px, py, 8)) {
          yerelSil(c.id);
          gonder({ t: "sil", id: c.id });
        }
      }
    }
  }

  function asagi(olay) {
    if (ayar.current.durum !== "bagli" || olay.button > 0) return;
    olay.currentTarget.setPointerCapture(olay.pointerId);
    basili.current = true;
    sonSilgi.current = null;
    const [x, y] = konum(olay);

    if (ayar.current.arac === "silgi") {
      silgiyleSil(x, y);
      return;
    }
    const id = yeniId();
    cizgiler.current.set(id, {
      id, sahip: ben.current, sira: null, yerel: ++sayac.current,
      renk: ayar.current.renk, kalinlik: ayar.current.kalinlik,
      noktalar: [[x, y]],
    });
    aktif.current = id;
    bekleyen.current = [[x, y]];
    yigin.current.push(id);
    kirli.current = true;
  }

  function hareket(olay) {
    const [x, y] = konum(olay);

    const simdi = Date.now();
    if (simdi - sonImlec.current > 50) {
      sonImlec.current = simdi;
      gonder({ t: "imlec", x, y });
    }
    if (!basili.current) return;

    if (ayar.current.arac === "silgi") {
      silgiyleSil(x, y);
      return;
    }
    const c = aktif.current && cizgiler.current.get(aktif.current);
    if (!c || c.noktalar.length >= NOKTA_SINIRI) return;
    const [sx, sy] = c.noktalar[c.noktalar.length - 1];
    if (Math.hypot(x - sx, y - sy) < 1.5) return;
    c.noktalar.push([x, y]);
    bekleyen.current.push([x, y]);
    kirli.current = true;
  }

  function birak() {
    basili.current = false;
    sonSilgi.current = null;
    akit();
    aktif.current = null;
  }

  function geriAl() {
    const y = yigin.current;
    while (y.length) {
      const id = y.pop();
      if (cizgiler.current.has(id)) {
        yerelSil(id);
        gonder({ t: "sil", id });
        return;
      }
    }
  }

  function temizle() {
    if (!confirm("Tahtadaki her şey herkes için silinsin mi?")) return;
    for (const id of cizgiler.current.keys()) isaretle(id);
    cizgiler.current.clear();
    yigin.current = [];
    aktif.current = null;
    bekleyen.current = [];
    kirli.current = true;
    gonder({ t: "temizle" });
  }

  const adi = (id) => kullanicilar.find((k) => k.id === id)?.ad ?? "";

  return (
    <main className="tahta">
      <header>
        <h1># {oda}</h1>
        <span className={"durum " + durum} role="status">{ETIKET[durum]}</span>
        <button type="button" onClick={() => cik()}>Çık</button>
      </header>

      <div className="araclar" role="toolbar" aria-label="Araçlar">
        <button type="button" aria-pressed={arac === "kalem"}
          onClick={() => setArac("kalem")}>Kalem</button>
        <button type="button" aria-pressed={arac === "silgi"}
          onClick={() => setArac("silgi")}>Silgi</button>
        {RENKLER.map((r) => (
          <button key={r} type="button" className="renk"
            style={{ background: r }} aria-label={"Renk " + r}
            aria-pressed={renk === r && arac === "kalem"}
            onClick={() => { setRenk(r); setArac("kalem"); }} />
        ))}
        <label>
          Kalınlık
          <input type="range" min="1" max="24" value={kalinlik}
            onChange={(e) => setKalinlik(Number(e.target.value))} />
        </label>
        <button type="button" onClick={geriAl} disabled={!bagli}>Geri al</button>
        <button type="button" onClick={temizle} disabled={!bagli}>Temizle</button>
      </div>

      <div className="alan">
        <canvas ref={tuval} width={GENISLIK} height={YUKSEKLIK}
          className={arac === "silgi" ? "silgi" : ""}
          onPointerDown={asagi} onPointerMove={hareket}
          onPointerUp={birak} onPointerCancel={birak} />
        <div className="imlecler" aria-hidden="true">
          {Object.entries(imlecler).map(([id, i]) => (
            <span key={id} className="imlec"
              style={{
                left: (i.x / GENISLIK) * 100 + "%",
                top: (i.y / YUKSEKLIK) * 100 + "%",
                "--renk": kisiRengi(id),
              }}>
              {adi(id)}
            </span>
          ))}
        </div>
      </div>

      <p className="bilgi" role="status">{bilgi}</p>
      <p className="kisiler">
        Çevrimiçi ({bagli ? kullanicilar.length : 0}):{" "}
        {bagli && kullanicilar.map((k) => k.id === ben.current ? k.ad + " (sen)" : k.ad).join(", ")}
      </p>
    </main>
  );
}
