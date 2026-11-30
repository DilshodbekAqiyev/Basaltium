# Basaltium — brigada oylik hisobot tizimi

Ishlab chiqarish brigadalarining smena hisobotlarini (xom ashyo sarfi va tayyor mahsulot) yig'ib, oy oxirida
asl **"2-БРИГАДА ОЙЛИК ХИСОБОТ"** Excel faylini piksel va rangigacha bir xil ko'rinishda chiqaradigan web ilova.

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui (`client/`)
- **Backend:** Express 5 + MongoDB (mongoose) + zod (`server/`), Vercel Function sifatida `api/index.ts`
- **Excel:** ExcelJS — asl fayl shablon sifatida ichiga joylangan, har bir qator undan nusxalanadi

## Imkoniyatlar

| Rol | Nima qila oladi |
|---|---|
| **Superadmin** | Hammasi: foydalanuvchilar va parollar, ma'lumotnomalar (xom ashyo, mahsulot), sozlamalar (brigadir va ombor mudiri ismlari → ustun harflari), smena jadvali, ombor kirim/sotuv, oy boshi qoldiqlari, oyni yopish, Excel eksport |
| **Brigadir** | Faqat **o'z brigadasi** smena hisobotini kiritadi va o'zgartiradi; boshqa brigadalarni faqat ko'radi |

- Smenalar: **kunduzgi 08:00–20:00**, **tungi 20:00–08:00** (tungi smena boshlangan sanaga yoziladi, vaqt mintaqasi `Asia/Tashkent`).
- Brigadir kelajakdagi smenaga, yopilgan oyga va jadval bo'yicha boshqa brigadaga tegishli smenaga yoza olmaydi.
- Oy boshi qoldig'i avtomatik ravishda o'tgan oy oxiridagi qoldiqdan olinadi (superadmin qo'lda o'zgartira oladi).
- Excel ustun sarlavhalari: **С** = ombor mudiri ismining bosh harfi, **Д/Ж/У/О** = 4 brigadir ismlarining bosh harflari (Sozlamalarda).
- Har bir o'zgarish audit jurnaliga yoziladi.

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

## Vercel'ga deploy

1. Vercel'da yangi loyiha → GitHub `Basaltium` reposini ulang (Framework: *Other*; `vercel.json` hammasini sozlaydi).
2. **MongoDB Atlas** ulang: Vercel Marketplace → MongoDB Atlas (yoki Atlas'dan connection string oling).
3. Environment Variables (`.env.example` ga qarang):
   - `MONGODB_URI` — Atlas connection string
   - `JWT_SECRET` — uzun tasodifiy satr (`openssl rand -hex 32`)
   - `SUPERADMIN_USERNAME`, `SUPERADMIN_PASSWORD` — birinchi superadmin
4. Deploy. Birinchi so'rovda superadmin va standart ma'lumotnoma (asl fayldagi 17 xom ashyo, 11 mahsulot) yaratiladi.

## Tuzilma

```
api/index.ts                 Vercel Function → server/src/app.ts
server/src/domain/           hisob-kitob (report.ts), smenalar (time.ts), standart qiymatlar
server/src/export/           Excel eksport: shablon, qator rejasi, varaq yozuvchilari
server/src/routes/           REST API (docs/API.md)
server/src/services/         ruxsatlar, hisobot yuklash, sozlamalar, audit
client/src/                  React ilova
docs/API.md                  API shartnomasi
files/                       asl Excel fayl
```
