# Basaltium — ishlab chiqarish korxonasi boshqaruv tizimi

Basaltium bazalt tolali plita ishlab chiqaradigan korxona uchun yagona ish joyi: brigadalar smena hisobotini kiritadi,
tizim xom ashyo sarfi, tayyor mahsulot, ombor qoldig'i, sotuv, xodimlar davomati va oylik hisobni o'zi hisoblaydi.
Oy oxirida asl **"ОЙЛИК ХИСОБОТ"** Excel fayli piksel va rangigacha bir xil ko'rinishda chiqadi.

## Tizim nima uchun

- **Qog'oz va Excel o'rniga bitta manba.** Smena hisoboti, ombor, sotuv va tabel alohida fayllarda yuritilmaydi: bir marta kiritilgan ma'lumot hamma joyda ishlatiladi.
- **Ombor va hisobot mos kelsin.** Brigadir kiritgan mahsulot ombor mudiri tasdiqlagandan keyingina oylik hisobotga qo'shiladi.
- **Rahbarga tezkor ko'rinish.** Bosh sahifada brigadalar solishtirmasi, me'yordan chetlanish, qoldiq, sotuv, ish haqi va oylik reja bajarilishi.
- **Muammo o'zi xabar beradi.** Xom ashyo tugab borayotgani, me'yordan ortiqcha sarf va kiritilmagan smena hisoboti haqida kerakli odamlarga bildirishnoma, push va Telegram orqali xabar boradi.
- **Har kim faqat o'ziga kerakli narsani ko'radi.** Sahifalar va bo'limlar ruxsatlar jadvali orqali rol yoki alohida foydalanuvchi uchun ko'rsatiladi yoki yashiriladi.
- **Izsiz o'zgarish yo'q.** Har bir o'zgarish audit jurnaliga yoziladi.

## Imkoniyatlar

| Bo'lim | Nima qiladi |
|---|---|
| Smena hisoboti | Brigadir xom ashyo sarfi va tayyor mahsulotni kiritadi; tarix va oylik hisobot; smenalar: kunduzgi 08:00–20:00, tungi 20:00–08:00 (`Asia/Tashkent`) |
| Smena tasdiqlash | Ombor mudiri brigadir hisobotini tasdiqlaydi; tasdiqlangani omborga va oylik hisobotga o'tadi |
| Ombor | Xom ashyo kirimi, oy boshi qoldiqlari, tayyor mahsulot qoldig'i kunma-kun |
| Sotuv | Nakladnoylar (PDF va Excel), mijozlar, narx, Telegramga yuborish |
| Ichki ombor | Ehtiyot qismlar kirimi va chiqimi |
| Tabel va oylik | Xodimlar davomati, ish haqi hisobi, smena jadvali |
| Ishlab chiqarish rejasi | Oylik reja (tonna), bosh sahifada bajarilish foizi va prognoz |
| To'xtab qolish va brak | Smena bo'yicha sabablari bilan yozuvlar, oy jami |
| Qarzdorlik | Mijozga sotilgan summadan to'lovlar ayirilib, qarz hisoblanadi |
| Ogohlantirishlar | Kam qoldiq, me'yordan ortiqcha sarf, kechikkan smena hisoboti; kimga borishi, chegara va kutish vaqtini admin sozlaydi |
| Telegram | Bot orqali kirish, eslatmalar, kunlik va oylik Excel hisobotlar, zaxira nusxa |
| Ruxsatlar | Rol va foydalanuvchi uchun huquqlar jadvali; sahifalarni ko'rinadigan yoki yashirin qilish; huquq nomi bo'yicha qidiruv |
| Tillar | O'zbek (lotin va kirill), ruscha, inglizcha; matnlarni admin tahrirlaydi |
| Mobil ilova | Android uchun Expo ilovasi, barmoq izi yoki yuz bilan kirish (admin yoqadi), push bildirishnomalar |

Rollar: superadmin, brigadir, ishlab chiqarish direktori, ombor mudiri, bosh direktor, HR, sotuv, ichki ombor. Standart huquqlar
`server/src/domain/permissionRegistry.ts` da; superadmin ularni **Ruxsatlar** sahifasida o'zgartiradi. Yangi bo'lim qo'shilganda uning kaliti shu ro'yxatga yoziladi va jadvalda o'zi paydo bo'ladi.

## Texnologiyalar

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, TanStack Query (`client/`)
- **Backend:** Express 5, MongoDB (mongoose), zod; Vercel Function sifatida `api/index.ts`
- **Excel va PDF:** ExcelJS (asl fayl shablon), PDF nakladnoy
- **Mobil:** Expo SDK 58, React Native (`mobile/`); umumiy fayllar `npm run sync` bilan `client/src` dan ko'chiriladi

## Lokal ishga tushirish

```bash
npm install
npm run dev          # API: http://localhost:4000/api, Web: http://localhost:5173
```

`MONGODB_URI` berilmasa, `npm run dev` lokal MongoDB'ni o'zi ishga tushiradi (ma'lumotlar `server/.data/` da saqlanadi).
Birinchi kirish: login `admin`, parol `admin12345` (faqat lokal; productionda `SUPERADMIN_PASSWORD` majburiy).

```bash
npm test             # backend: domen, Excel eksport va to'liq API testlari
npm run typecheck
npm run build        # frontend build (client/dist)
```

Mobil ilova:

```bash
cd mobile
npm run sync         # umumiy fayllarni client/src dan yangilash
npm run typecheck
npm run web          # brauzerda sinash
```

Android APK EAS orqali quriladi (`mobile/eas.json`, `preview` profili).

## Vercel'ga deploy

1. Vercel'da yangi loyiha → GitHub `Basaltium` reposini ulang (Framework: *Other*; `vercel.json` hammasini sozlaydi).
2. **MongoDB Atlas** ulang: Vercel Marketplace → MongoDB Atlas (yoki Atlas'dan connection string oling).
3. Environment Variables (`.env.example` ga qarang):
   - `MONGODB_URI` — Atlas connection string
   - `JWT_SECRET` — uzun tasodifiy satr (`openssl rand -hex 32`)
   - `SUPERADMIN_USERNAME`, `SUPERADMIN_PASSWORD` — birinchi superadmin
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` — Telegram bot (ixtiyoriy)
   - `CRON_SECRET` — Vercel Cron so'rovlarini tasdiqlaydi
4. Deploy. Birinchi so'rovda superadmin va standart ma'lumotnoma yaratiladi.

Vercel Hobby rejasida faqat kuniga bir marta ishlaydigan cron'lar ruxsat etiladi, shuning uchun `vercel.json` ga tez-tez ishlaydigan cron qo'shmang (deploy xato bilan to'xtaydi). Kechikkan smena hisoboti tekshiruvi kuniga ikki cron'da va ilova ishlatilayotganda ham bajariladi.

## Xavfsizlik

- **Kirish:** parollar bcrypt (12 raund) bilan saqlanadi, eski xesh keyingi kirishda yangilanadi. Yangi parol kamida 8 belgi, harf va raqam bilan, keng tarqalgan parollar rad etiladi. Noto'g'ri parol 10 marta kiritilsa login 15 daqiqaga bloklanadi va adminlarga bildirishnoma boradi.
- **Sessiya:** JWT, 12 soat; veb'da `HttpOnly` + `SameSite=Strict` cookie, mobilda Bearer token (OS xavfsiz xotirasida). Chiqishda token serverda bekor qilinadi, parol almashtirilsa barcha qurilmalar chiqib ketadi. Har so'rovda foydalanuvchi, faolligi va ruxsatlari qayta tekshiriladi.
- **So'rovlar:** barcha ma'lumot zod sxemalari bilan tekshiriladi; boshqa saytdan kelgan o'zgartiruvchi so'rovlar (`Origin`, `Sec-Fetch-Site`) rad etiladi; faqat JSON qabul qilinadi; har IP uchun umumiy tezlik chegarasi (`API_RATE_PER_MINUTE`, standart 1500/daqiqa) va Telegram orqali kirish, parol almashtirish, xabar yuborish uchun MongoDB'da umumiy hisoblagichlar.
- **Sarlavhalar:** API javoblarida HSTS, CSP, `nosniff`, `X-Frame-Options: DENY`, CORP/COOP, Permissions-Policy; veb-sahifada qat'iy CSP (`vercel.json`, ichki skript yo'q).
- **Ruxsatlar:** har marshrut ruxsatlar jadvali bo'yicha serverda tekshiriladi, mobil va veb menyulari faqat ko'rsatadi.
- **Mobil:** faqat HTTPS, Android zaxira nusxasi o'chirilgan, iOS Keychain'da `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. Biometrik kirish qurilma siri bilan ishlaydi; sir serverda xesh sifatida saqlanadi va admin o'chirsa darhol ishlamay qoladi.
- **Ma'lumotlar:** kunlik zaxira nusxa `BACKUP_PASSWORD` bilan shifrlanib Telegram'ga yuboriladi; maxfiy qiymatlar faqat muhit o'zgaruvchilarida.

## Tuzilma

```
api/index.ts                 Vercel Function → server/src/app.ts
server/src/domain/           hisob-kitob, smenalar, ruxsatlar ro'yxati, standart qiymatlar
server/src/models/           MongoDB modellari
server/src/export/           Excel eksport: shablon, qator rejasi, varaq yozuvchilari
server/src/routes/           REST API (docs/API.md)
server/src/services/         ogohlantirishlar, bildirishnomalar, hisobot yuklash, qarzdorlik, reja, audit
client/src/                  React ilova (features/ — bo'limlar, i18n/messages/ — tarjimalar)
mobile/                      Expo mobil ilova
docs/API.md                  API shartnomasi
files/                       asl Excel fayl
```
