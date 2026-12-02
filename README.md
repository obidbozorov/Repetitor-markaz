# Repetitor Markaz

O‘quvchilar, guruhlar, davomat, baholar, uyga vazifalar, to‘lovlar, foydalanuvchilar va sessiyalar PostgreSQL bazasida (masalan, Neon) saqlanadi. Brauzer ma’lumotlarni Node.js serveridan oladi.

## Ishga tushirish

Node.js 22.13 yoki undan yangi versiya va PostgreSQL bazasi kerak. Loyiha papkasida `.env` fayli yarating va unga ulanish manzilini yozing:

```
DATABASE_URL=postgresql://foydalanuvchi:parol@host/baza?sslmode=verify-full
```

`.env` fayli `.gitignore`da: uni GitHub’ga yuklamang va hech kimga yubormang.

```powershell
npm install
npm start
```

Brauzerda **http://localhost:3000** manzilini oching. `index.html` faylini bevosita yoki Live Server orqali ochish API serverini ishga tushirmaydi.

Jadvallar birinchi ishga tushishda avtomatik yaratiladi. Ma’lumotlar bulutdagi bazada saqlanadi, shuning uchun server qayta ishga tushsa yoki boshqa hostingga ko‘chirilsa ham yo‘qolmaydi. Serverni to‘xtatish: `Ctrl+C`.

Demo loginlar: `admin / admin123`, `ustoz / ustoz123`, `oquvchi / oquvchi123`, `otaona / otaona123`. Login serverda tekshiriladi; bazada parolning salt bilan hisoblangan scrypt xeshi saqlanadi. Sessiya HttpOnly cookie orqali ishlaydi. Server odatda faqat mahalliy kompyuterda (`127.0.0.1`) tinglaydi.

**Saytni internetga chiqarishdan oldin demo parollarni albatta o‘zgartiring**, aks holda `admin123`ni bilgan har kim administrator bo‘lib kiradi:

```powershell
npm run set-password -- admin
npm run set-password -- ustoz
npm run set-password -- oquvchi
npm run set-password -- otaona
```

Yangi parol klaviaturadan so‘raladi (kamida 8 belgi); o‘sha foydalanuvchining barcha sessiyalari yopiladi.

## Avvalgi ma’lumotlar

Administrator yangi, hali o‘zgartirilmagan bazaga kirganda shu brauzer manzilidagi `repetitorDataV3`, `repetitorGroups` va `repetitorStudents` ma’lumotlari avtomatik ko‘chiriladi. Avvalgi kalitlar o‘chirilmaydi. Ko‘chirish va keyingi yozuvlar tranzaksiya bilan bajariladi; mavjud o‘zgartirilgan bazaning ustiga avtomatik import qilinmaydi.

Brauzer xotirasi manzilga bog‘liq: eski sahifa boshqa portda, boshqa hostda yoki `file://` orqali ochilgan bo‘lsa, yangi manzil uning xotirasini o‘qiy olmaydi. Bunday holatda eski sahifadagi kalitlarni zaxiralab, yangi manzilning `localStorage` xotirasiga ko‘chirish kerak; so‘ng administrator sifatida yangi bazaga kiring. Asl ma’lumotlarni ko‘chirish tugamaguncha o‘chirmang.

## Saqlash va tekshirish

Har bir ma’lumot turi alohida Postgres jadvaliga, har bir yozuv JSON maydoniga saqlanadi. JSON avvalgi ixtiyoriy maydonlarni saqlab qoladi. Ruxsatlar serverda tekshiriladi; o‘quvchi va ota-ona faqat o‘ziga tegishli yozuvlarni oladi. Parallel oynalardan eskirgan versiyani saqlashga urinishda xato ko‘rsatiladi: sahifani yangilab qayta kiriting.

Zaxira nusxa: Neon’da avtomatik tiklash nuqtalari (restore) bor; qo‘shimcha nusxa uchun `pg_dump "$DATABASE_URL" > zaxira.sql` buyrug‘idan foydalaning.

Muhit o‘zgaruvchilari: `DATABASE_URL` (majburiy), `PORT`, `HOST` (hostingda `0.0.0.0` qiling), `PG_POOL_MAX` (bazaga parallel ulanishlar soni, standart 5).

```powershell
npm test
```

Testlar UI amallarini, ruxsatlarni, importni, yozish xatolarini, versiya to‘qnashuvlarini va server qayta ishga tushgandan keyingi saqlanishni tekshiradi. Ular `TEST_DATABASE_URL` (bo‘lmasa `DATABASE_URL`) bazasida har bir test uchun alohida vaqtinchalik `test_…` sxemasini yaratadi va oxirida o‘chiradi, asosiy jadvallarga tegmaydi. Baza manzili berilmasa, bazaga bog‘liq testlar o‘tkazib yuboriladi. Baza uzoqda bo‘lsa (masalan, AQShda), testlar bir necha daqiqa davom etadi.

## Vercel’ga joylash

Sayt Vercel’da ishlaydi, ma’lumotlar Neon Postgres’da saqlanadi:

- `vercel.json` build vaqtida faqat brauzer fayllarini `public/` papkasiga nusxalaydi (`vercel-build.cjs`), shuning uchun server kodi va sozlamalar ochiq ko‘rinmaydi.
- Barcha `/api/*` so‘rovlari `api/index.js` funksiyasiga yo‘naltiriladi; u mahalliy server bilan bir xil kodni ishlatadi.
- Funksiya `cle1` (Ohio) regionida ishlaydi, Neon bazasi `us-east-2` (Ohio) da bo‘lgani uchun kechikish minimal.

Vercel loyihasida **Settings → Environment Variables** bo‘limiga `DATABASE_URL` qo‘shing (Neon’ning `-pooler` manzili). Neon Vercel orqali ulangan bo‘lsa, bu o‘zgaruvchi avtomatik qo‘shilgan bo‘ladi. So‘ng GitHub’ga push qiling: Vercel o‘zi yangidan joylaydi.
