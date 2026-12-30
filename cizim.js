// Tahtanın iç ölçüsü sabittir; ekrana sığdırılırken ölçeklenir.
// Sunucu da aynı sınırları kullanır.
export const GENISLIK = 1600;
export const YUKSEKLIK = 900;

export function yeniId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Array.from({ length: 4 },
    () => Math.random().toString(36).slice(2, 8).padEnd(6, "0")).join("-");
}

function cizgiCiz(ctx, c) {
  const n = c.noktalar;
  ctx.strokeStyle = c.renk;
  ctx.fillStyle = c.renk;
  ctx.lineWidth = c.kalinlik;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (n.length === 1) {
    ctx.beginPath();
    ctx.arc(n[0][0], n[0][1], c.kalinlik / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(n[0][0], n[0][1]);
  for (let i = 1; i < n.length; i++) ctx.lineTo(n[i][0], n[i][1]);
  ctx.stroke();
}

// Sunucu sırası olanlar önce çizilir; henüz onaylanmayanlar en üste gelir
function sirala(a, b) {
  const x = a.sira ?? Infinity;
  const y = b.sira ?? Infinity;
  if (x !== y) return x < y ? -1 : 1;
  return (a.yerel ?? 0) - (b.yerel ?? 0);
}

export function tahtaCiz(ctx, cizgiler) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, GENISLIK, YUKSEKLIK);
  for (const c of [...cizgiler.values()].sort(sirala)) {
    if (c.noktalar.length) cizgiCiz(ctx, c);
  }
}

function parcaMesafesi(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const uzunluk = dx * dx + dy * dy;
  let t = uzunluk ? ((px - ax) * dx + (py - ay) * dy) / uzunluk : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Silgi bu çizgiye değiyor mu?
export function vurdu(c, x, y, pay) {
  const yaricap = c.kalinlik / 2 + pay;
  const n = c.noktalar;
  if (n.length === 1) return Math.hypot(n[0][0] - x, n[0][1] - y) <= yaricap;
  for (let i = 1; i < n.length; i++) {
    if (parcaMesafesi(x, y, n[i - 1], n[i]) <= yaricap) return true;
  }
  return false;
}
