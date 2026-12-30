# Ortak Beyaz Tahta

React, Canvas, WebSocket ve Node.js ile hazırlanmış, birden çok kişinin aynı
anda çizebildiği beyaz tahta.

## Özellikler
- Odaya girenler aynı tahtada anlık çizer
- Kalem, silgi, renk, kalınlık, geri al ve temizle
- Diğer kişilerin imleci ve çevrimiçi listesi
- Bağlantı koparsa otomatik yeniden bağlanma
- Dokunmatik ekran ve kalem desteği

## Çakışmalar nasıl çözülür?
- Her çizgiye istemcide benzersiz bir kimlik verilir; iki kişinin çizgisi
  hiçbir zaman birbirinin üzerine yazılmaz.
- Sunucu tek gerçek tahtayı tutar ve çizgilere sıra numarası verir; herkes
  üst üste binen çizgileri aynı sırayla görür.
- Bir çizgiye yalnızca sahibi nokta ekleyebilir.
- Silinen çizginin kimliği hatırlanır; sahibinden geç gelen noktalar çizgiyi
  geri getirmez. Aynı çizgiyi iki kişi silerse ikincisi etkisiz kalır.
- Bağlantı kopup geri gelince sunucudaki güncel tahta yeniden alınır.

## Gereksinim
Node.js 22.12 veya üzeri.

## Çalıştırma
Birinci terminal (sunucu):
```
cd server
npm install
npm start
```
İkinci terminal (arayüz):
```
cd client
npm install
npm run dev
```
Terminalde yazan adresi (genellikle http://localhost:5173) iki sekmede açıp
aynı oda adıyla girin.

## Test
```
cd server
npm test
```

> Not: Tahta sunucunun belleğinde tutulur; sunucu kapanınca silinir. Oda boşalınca
> 10 dakika sonra silinir. Kullanıcı girişi yoktur; yerel kullanım ve öğrenme
> içindir.
