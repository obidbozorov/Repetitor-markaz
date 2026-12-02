# Repetitor Markaz

O‘quvchilar, guruhlar, davomat, baholar, uyga vazifalar, to‘lovlar, foydalanuvchilar va sessiyalar SQLite bazasida saqlanadi. Brauzer ma’lumotlarni Node.js serveridan oladi.

## Ishga tushirish

Node.js 22.13 yoki undan yangi versiya kerak. Qo‘shimcha SQLite o‘rnatish shart emas: server Node.js tarkibidagi `node:sqlite` modulidan foydalanadi.

```powershell
npm install
npm start
```

Brauzerda **http://localhost:3000** manzilini oching. `index.html` faylini bevosita yoki Live Server orqali ochish API serverini ishga tushirmaydi.

Baza birinchi ishga tushishda avtomatik yaratiladi: **data/repetitor.sqlite**. Server qayta ishga tushganda mavjud baza saqlanadi. Serverni to‘xtatish: `Ctrl+C`.

Demo loginlar: `admin / admin123`, `ustoz / ustoz123`, `oquvchi / oquvchi123`, `otaona / otaona123`. Login serverda tekshiriladi; bazada parolning salt bilan hisoblangan scrypt xeshi saqlanadi. Sessiya HttpOnly cookie orqali ishlaydi. Demo akkauntlar mavjudligicha qolgan; server odatda faqat mahalliy kompyuterda (`127.0.0.1`) tinglaydi.

## Avvalgi ma’lumotlar

Administrator yangi, hali o‘zgartirilmagan bazaga kirganda shu brauzer manzilidagi `repetitorDataV3`, `repetitorGroups` va `repetitorStudents` ma’lumotlari avtomatik ko‘chiriladi. Avvalgi kalitlar o‘chirilmaydi. Ko‘chirish va keyingi yozuvlar tranzaksiya bilan bajariladi; mavjud o‘zgartirilgan bazaning ustiga avtomatik import qilinmaydi.

Brauzer xotirasi manzilga bog‘liq: eski sahifa boshqa portda, boshqa hostda yoki `file://` orqali ochilgan bo‘lsa, yangi manzil uning xotirasini o‘qiy olmaydi. Bunday holatda eski sahifadagi kalitlarni zaxiralab, yangi manzilning `localStorage` xotirasiga ko‘chirish kerak; so‘ng administrator sifatida yangi bazaga kiring. Asl ma’lumotlarni ko‘chirish tugamaguncha o‘chirmang.

## Saqlash va tekshirish

Har bir ma’lumot turi alohida SQLite jadvaliga, har bir yozuv JSON maydoniga saqlanadi. JSON avvalgi ixtiyoriy maydonlarni saqlab qoladi. Ruxsatlar serverda tekshiriladi; o‘quvchi va ota-ona faqat o‘ziga tegishli yozuvlarni oladi. Parallel oynalardan eskirgan versiyani saqlashga urinishda xato ko‘rsatiladi: sahifani yangilab qayta kiriting.

Zaxira nusxa uchun serverni to‘xtating va `data/repetitor.sqlite` faylini nusxalang. Ishlayotgan serverning faqat asosiy SQLite faylini nusxalash yetarli emas, chunki yangi yozuvlar WAL faylida bo‘lishi mumkin.

`PORT`, `HOST` va `DB_PATH` muhit o‘zgaruvchilari orqali server porti, manzili va baza yo‘lini o‘zgartirish mumkin.

```powershell
npm test
```

Testlar vaqtinchalik SQLite bazalarida UI amallarini, ruxsatlarni, importni, yozish xatolarini, versiya to‘qnashuvlarini va server qayta ishga tushgandan keyingi saqlanishni tekshiradi. Asosiy bazaga tegmaydi.
