# التشغيل السريع · Quick start

## المتطلبات

| الأداة | الإصدار |
|---|---|
| Node.js | 22.x |
| pnpm | 10.x |
| OpenCode | V2 (اختُبر مع `2.4.1`) |
| متصفح | حديث |

## 1. تثبيت OpenCode وتشغيله

شغّل OpenCode كما تعتاد (خدمة خلفية أو `opencode serve`). يتطلب الرفيق أن يكون الخادم المحلي جاريًا.

## 2. تثبيت الرفيق

```bash
git clone <repo-url> opencode-arabic-companion
cd opencode-arabic-companion
pnpm install
```

## 3. التشغيل

```bash
pnpm companion
```

هذا يبني الحزم ثم يشغّل الخادم المحلي ويفتح المتصفح على رابط فيه توكن لمرة واحدة.

إن لم يفتح المتصفح:

```bash
pnpm companion --no-open   # أو
pnpm build && pnpm start -- --no-open
```

ثم افتح الرابط المطبوع في الطرفية.

### على WSL (VS Code + Ubuntu على Windows)

- شغّل الأمر نفسه داخل WSL: `pnpm companion`.
- يطبع الرفيق رابطًا مثل `http://localhost:<port>/open?token=…` ويفتح متصفح Windows تلقائيًا.
- لا تفتح `127.0.0.1` من Windows؛ استخدم `localhost` لأن Windows يمرّره إلى WSL.
- إذا ظهرت نافذة جدار حماية Windows، اسمح للاتصال على الشبكة الخاصة.

## 4. الاستخدام

1. شغّل الرفيق؛ يختار تلقائيًا الجلسة النشطة ويتابعها.
2. اقرأ الرسائل؛ تُحدَّث تلقائيًا عند وصول أحداث جديدة، مع تدفق نص المساعد.
3. مرّر لأعلى للتوقف عن المتابعة التلقائية، أو إلى الأسفل لمتابعة أحدث النص.
4. حدّد النص من الصفحة لتنسخه عبر المتصفح إن احتجت (لا توجد أزرار نسخ).
5. الصفحة للعرض فقط: لا إعدادات ولا أدوات تفاعل.

## 5. التطوير

```bash
pnpm test
pnpm typecheck
pnpm build
```

## إعدادات شائعة

```bash
# منفذ مخصص
pnpm start -- --port 48000

# خادم OpenCode على عنوان صريح (loopback فقط) مع كلمة المرور من البيئة
OPENCODE_SERVER_URL=http://127.0.0.1:49374 OPENCODE_SERVER_PASSWORD=... pnpm start

# ملف خدمة غير افتراضي
OPENCODE_SERVICE_FILE=/path/to/service.json pnpm start
```

المزيد: [troubleshooting.md](troubleshooting.md) · [architecture.md](architecture.md) · [capabilities.md](capabilities.md)
