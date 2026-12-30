import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";

export const GENISLIK = 1600;
export const YUKSEKLIK = 900;

const ID = /^[A-Za-z0-9-]{8,40}$/;
const RENK = /^#[0-9a-fA-F]{6}$/;
const SINIR = {
  oda: 50,         // aynı anda açık oda
  kullanici: 30,   // bir odadaki kişi
  cizgi: 3000,     // bir odadaki çizgi
  nokta: 4000,     // bir çizgideki nokta
  parca: 60,       // tek mesajdaki nokta
  silinen: 10000,  // hatırlanan silinmiş çizgi kimliği
};

function metin(deger, sinir) {
  if (typeof deger !== "string") return "";
  const temiz = deger.trim();
  return temiz.length <= sinir ? temiz : "";
}

function gecerliNokta(n) {
  return Array.isArray(n) && n.length === 2
    && Number.isFinite(n[0]) && Number.isFinite(n[1])
    && n[0] >= 0 && n[0] <= GENISLIK
    && n[1] >= 0 && n[1] <= YUKSEKLIK;
}

const yolla = (ws, veri) => {
  if (ws.readyState === 1) ws.send(JSON.stringify(veri));
};

const yayinla = (oda, veri, haric) => {
  for (const ws of oda.istemciler) if (ws !== haric) yolla(ws, veri);
};

const kisiler = (oda) =>
  [...oda.istemciler].map((s) => ({ id: s.kimlik, ad: s.ad }));

// Silinen çizgilerin kimliği hatırlanır: geç gelen noktalar çizgiyi diriltmesin
function silindiDe(oda, id) {
  oda.silinen.add(id);
  if (oda.silinen.size > SINIR.silinen) {
    oda.silinen.delete(oda.silinen.values().next().value);
  }
}

export function createBoardServer() {
  const http = createServer((istek, yanit) => {
    yanit.writeHead(404);
    yanit.end();
  });

  const wss = new WebSocketServer({
    server: http,
    path: "/ws",
    maxPayload: 64 * 1024,
    // Başka bir sitenin sayfasından bağlanılmasını engelle
    verifyClient: ({ origin, req }) => {
      if (!origin) return true;
      try {
        return new URL(origin).host === req.headers.host;
      } catch {
        return false;
      }
    },
  });

  const odalar = new Map();

  function katil(ws, m) {
    if (ws.oda) return;
    const ad = metin(m.ad, 20);
    const adi = metin(m.oda, 30).toLocaleLowerCase("tr");
    if (!ad || !adi) {
      return yolla(ws, { t: "hata", mesaj: "Ad ve oda adı gerekli." });
    }

    let oda = odalar.get(adi);
    if (!oda) {
      if (odalar.size >= SINIR.oda) {
        return yolla(ws, { t: "hata", mesaj: "Sunucu dolu, sonra dene." });
      }
      oda = {
        cizgiler: new Map(),  // sunucudaki tek gerçek tahta
        silinen: new Set(),
        istemciler: new Set(),
        sayac: 0,
        zamanlayici: null,
      };
      odalar.set(adi, oda);
    }
    if (oda.istemciler.size >= SINIR.kullanici) {
      return yolla(ws, { t: "hata", mesaj: "Oda dolu." });
    }

    clearTimeout(oda.zamanlayici);
    ws.oda = oda;
    ws.odaAdi = adi;
    ws.ad = ad;
    oda.istemciler.add(ws);
    yolla(ws, {
      t: "durum",
      ben: ws.kimlik,
      cizgiler: [...oda.cizgiler.values()],
      kullanicilar: kisiler(oda),
    });
    yayinla(oda, { t: "kullanicilar", liste: kisiler(oda) }, ws);
  }

  function nokta(ws, m) {
    const oda = ws.oda;
    if (!oda || typeof m.id !== "string" || !ID.test(m.id)) return;
    if (oda.silinen.has(m.id)) return;
    if (!Array.isArray(m.noktalar) || m.noktalar.length < 1
        || m.noktalar.length > SINIR.parca
        || !m.noktalar.every(gecerliNokta)) return;

    let cizgi = oda.cizgiler.get(m.id);
    const yeni = !cizgi;
    if (cizgi) {
      // Bir çizgiye yalnızca sahibi nokta ekleyebilir
      if (cizgi.sahip !== ws.kimlik) return;
    } else {
      if (!RENK.test(m.renk) || !Number.isFinite(m.kalinlik)
          || m.kalinlik < 1 || m.kalinlik > 40) return;
      if (oda.cizgiler.size >= SINIR.cizgi) {
        yolla(ws, { t: "uyari", mesaj: "Tahta dolu. Bir şeyleri silmelisin." });
        return yolla(ws, { t: "sil", id: m.id });
      }
      // Çizgi sırası sunucuda belirlenir: herkes aynı üst üste binme sırasını görür
      cizgi = {
        id: m.id, sahip: ws.kimlik, sira: ++oda.sayac,
        renk: m.renk, kalinlik: m.kalinlik, noktalar: [],
      };
      oda.cizgiler.set(m.id, cizgi);
    }

    const yer = SINIR.nokta - cizgi.noktalar.length;
    const alinan = m.noktalar.slice(0, Math.max(0, yer));
    if (alinan.length === 0) return;
    cizgi.noktalar.push(...alinan);

    if (yeni) yolla(ws, { t: "onay", id: cizgi.id, sira: cizgi.sira });
    yayinla(oda, {
      t: "nokta", id: cizgi.id, sahip: cizgi.sahip, sira: cizgi.sira,
      renk: cizgi.renk, kalinlik: cizgi.kalinlik, noktalar: alinan,
    }, ws);
  }

  function isle(ws, m) {
    if (m.t === "katil") return katil(ws, m);
    const oda = ws.oda;
    if (!oda) return;

    if (m.t === "nokta") return nokta(ws, m);

    if (m.t === "sil") {
      if (typeof m.id !== "string" || !ID.test(m.id)) return;
      // Aynı çizgiyi iki kişi silerse ikincisi etkisiz kalır
      if (oda.cizgiler.delete(m.id)) {
        silindiDe(oda, m.id);
        yayinla(oda, { t: "sil", id: m.id }, ws);
      }
    } else if (m.t === "temizle") {
      for (const id of oda.cizgiler.keys()) silindiDe(oda, id);
      oda.cizgiler.clear();
      yayinla(oda, { t: "temizle" }, ws);
    } else if (m.t === "imlec") {
      if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
      if (m.x < 0 || m.x > GENISLIK || m.y < 0 || m.y > YUKSEKLIK) return;
      yayinla(oda, { t: "imlec", id: ws.kimlik, x: m.x, y: m.y }, ws);
    }
  }

  function ayril(ws) {
    const oda = ws.oda;
    if (!oda) return;
    oda.istemciler.delete(ws);
    if (oda.istemciler.size === 0) {
      // Oda boşalınca tahta 10 dakika saklanır, sonra silinir
      oda.zamanlayici = setTimeout(() => odalar.delete(ws.odaAdi), 10 * 60 * 1000);
      oda.zamanlayici.unref();
    } else {
      yayinla(oda, { t: "kullanicilar", liste: kisiler(oda) });
    }
  }

  wss.on("connection", (ws) => {
    ws.kimlik = randomUUID().slice(0, 8);
    ws.oda = null;
    ws.canli = true;
    ws.jeton = 150;
    ws.zaman = Date.now();

    ws.on("pong", () => { ws.canli = true; });
    ws.on("close", () => ayril(ws));
    ws.on("error", () => ws.terminate());
    ws.on("message", (veri, ikili) => {
      if (ikili) return;
      // Hız sınırı: saniyede en fazla yaklaşık 100 mesaj
      const simdi = Date.now();
      ws.jeton = Math.min(150, ws.jeton + (simdi - ws.zaman) / 10);
      ws.zaman = simdi;
      if (ws.jeton < 1) return;
      ws.jeton -= 1;

      let m;
      try {
        m = JSON.parse(veri.toString());
      } catch {
        return;
      }
      if (m && typeof m === "object") isle(ws, m);
    });
  });

  // Yanıt vermeyen (kopmuş) bağlantıları temizle
  const nabiz = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.canli) {
        ws.terminate();
        continue;
      }
      ws.canli = false;
      ws.ping();
    }
  }, 30000);
  nabiz.unref();

  function kapat() {
    clearInterval(nabiz);
    for (const ws of wss.clients) ws.terminate();
    return new Promise((tamam) => wss.close(() => http.close(() => tamam())));
  }

  return { http, wss, kapat };
}
