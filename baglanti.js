// WebSocket bağlantısı: koparsa kendiliğinden yeniden bağlanır
export function baglan({ oda, ad, mesajGeldi, durumDegisti }) {
  let ws = null;
  let kapali = false;
  let deneme = 0;
  let zamanlayici = null;

  function ac() {
    durumDegisti("baglaniyor");
    const protokol = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${protokol}://${location.host}/ws`);

    ws.onopen = () => {
      deneme = 0;
      ws.send(JSON.stringify({ t: "katil", oda, ad }));
    };
    ws.onmessage = (olay) => {
      try {
        mesajGeldi(JSON.parse(olay.data));
      } catch (e) {
        console.error(e);
      }
    };
    ws.onclose = () => {
      if (kapali) return;
      durumDegisti("koptu");
      const bekle = Math.min(5000, 500 * 2 ** deneme++);
      zamanlayici = setTimeout(ac, bekle);
    };
  }

  ac();

  return {
    gonder(veri) {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(veri));
      return true;
    },
    kapat() {
      kapali = true;
      clearTimeout(zamanlayici);
      ws?.close();
    },
  };
}
