import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import WebSocket from "ws";
import { createBoardServer } from "./tahta.js";

async function sunucuAc() {
  const sunucu = createBoardServer();
  sunucu.http.listen(0, "127.0.0.1");
  await once(sunucu.http, "listening");
  sunucu.adres = `ws://127.0.0.1:${sunucu.http.address().port}/ws`;
  return sunucu;
}

// Gelen mesajları biriktiren ve beklemeyi sağlayan istemci
function istemci(adres, secenek) {
  const ws = new WebSocket(adres, secenek);
  ws.kuyruk = [];
  const bekleyenler = [];
  ws.on("message", (veri) => {
    const m = JSON.parse(veri.toString());
    const i = bekleyenler.findIndex((b) => b.kosul(m));
    if (i >= 0) bekleyenler.splice(i, 1)[0].coz(m);
    else ws.kuyruk.push(m);
  });
  ws.yolla = (m) => ws.send(JSON.stringify(m));
  ws.bekle = (kosul) => {
    const i = ws.kuyruk.findIndex(kosul);
    if (i >= 0) return Promise.resolve(ws.kuyruk.splice(i, 1)[0]);
    return new Promise((coz, red) => {
      const b = { kosul, coz };
      bekleyenler.push(b);
      setTimeout(() => {
        const j = bekleyenler.indexOf(b);
        if (j >= 0) {
          bekleyenler.splice(j, 1);
          red(new Error("zaman aşımı"));
        }
      }, 2000).unref();
    });
  };
  return new Promise((coz, red) => {
    ws.once("open", () => coz(ws));
    ws.once("error", red);
  });
}

async function katil(adres, ad, oda = "Genel") {
  const ws = await istemci(adres);
  ws.yolla({ t: "katil", ad, oda });
  ws.durum = await ws.bekle((m) => m.t === "durum");
  return ws;
}

const ornek = (id, noktalar = [[10, 10], [20, 20]]) => ({
  t: "nokta", id, renk: "#ff0000", kalinlik: 4, noktalar,
});

// Mesajların sırayla işlendiğinden yararlanarak "hiçbir şey olmadı" kontrolü
async function eslesme(gonderen, alici) {
  gonderen.yolla({ t: "imlec", x: 1, y: 1 });
  await alici.bekle((m) => m.t === "imlec");
}

test("çizim, silme, temizleme ve geç katılan kullanıcı", async () => {
  const sunucu = await sunucuAc();
  const tum = [];
  try {
    const ayse = await katil(sunucu.adres, "Ayşe");
    const ali = await katil(sunucu.adres, "Ali", "genel");
    tum.push(ayse, ali);
    assert.equal(ayse.durum.cizgiler.length, 0);
    assert.equal((await ayse.bekle((m) => m.t === "kullanicilar")).liste.length, 2);

    ayse.yolla(ornek("cizgi-0001"));
    const gelen = await ali.bekle((m) => m.t === "nokta");
    assert.equal(gelen.sira, 1);
    assert.equal(gelen.sahip, ayse.durum.ben);
    assert.equal((await ayse.bekle((m) => m.t === "onay")).sira, 1);

    ayse.yolla(ornek("cizgi-0001", [[30, 30]]));
    await ali.bekle((m) => m.t === "nokta");

    const gec = await katil(sunucu.adres, "Can");
    tum.push(gec);
    assert.equal(gec.durum.cizgiler.length, 1);
    assert.equal(gec.durum.cizgiler[0].noktalar.length, 3);

    // Silinen çizgiye geç gelen noktalar çizgiyi geri getirmez
    ali.yolla({ t: "sil", id: "cizgi-0001" });
    await ayse.bekle((m) => m.t === "sil");
    ayse.yolla(ornek("cizgi-0001", [[40, 40]]));
    await eslesme(ayse, ali);
    assert.equal(ali.kuyruk.filter((m) => m.t === "nokta").length, 0);
    assert.equal((await katil(sunucu.adres, "Deniz")).durum.cizgiler.length, 0);

    ayse.yolla(ornek("cizgi-0002"));
    await ali.bekle((m) => m.t === "nokta");
    ali.yolla({ t: "temizle" });
    await ayse.bekle((m) => m.t === "temizle");
    assert.equal((await katil(sunucu.adres, "Ece")).durum.cizgiler.length, 0);
  } finally {
    await sunucu.kapat();
  }
});

test("geçersiz veya yetkisiz mesajlar reddedilir", async () => {
  const sunucu = await sunucuAc();
  try {
    const ayse = await katil(sunucu.adres, "Ayşe");
    const ali = await katil(sunucu.adres, "Ali");
    ayse.yolla(ornek("cizgi-0001"));
    await ali.bekle((m) => m.t === "nokta");

    ali.yolla(ornek("cizgi-0001", [[99, 99]]));                    // başkasının çizgisi
    ali.yolla({ ...ornek("cizgi-0002"), renk: "kırmızı" });         // kötü renk
    ali.yolla(ornek("cizgi-0003", [[5000, 5]]));                    // tahta dışı
    ali.yolla({ ...ornek("cizgi-0004"), kalinlik: 999 });           // kalınlık
    ali.yolla(ornek("x", [[1, 1]]));                                // kısa kimlik
    ali.send("bu json değil");
    await eslesme(ali, ayse);
    assert.equal(ayse.kuyruk.filter((m) => m.t === "nokta").length, 0);

    const yeni = await katil(sunucu.adres, "Can");
    assert.equal(yeni.durum.cizgiler.length, 1);
    assert.equal(yeni.durum.cizgiler[0].noktalar.length, 2);
  } finally {
    await sunucu.kapat();
  }
});

test("başka sitenin sayfasından gelen bağlantı reddedilir", async () => {
  const sunucu = await sunucuAc();
  try {
    await assert.rejects(
      istemci(sunucu.adres, { headers: { Origin: "http://kotu.example" } }));
  } finally {
    await sunucu.kapat();
  }
});
