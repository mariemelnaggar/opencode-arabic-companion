# البنية · Architecture

## نظرة عامة

```text
┌────────────────────────────────────────────────────────────┐
│ OpenCode V2 server (127.0.0.1, HTTP Basic)                  │
│   GET /api/info · /api/session · /api/session/:id/message   │
│   GET /api/event (SSE)                                      │
└───────────────────────────┬────────────────────────────────┘
                            │ read-only GET
                            ▼
┌────────────────────────────────────────────────────────────┐
│ @ocac/companion (Node backend, 127.0.0.1 only)              │
│   discovery.ts   service.json → loopback URL + credentials │
│   opencode/      HTTP client + SSE frame parser             │
│   bridge.ts      reconnect/backoff, event mapping, status  │
│   hub.ts         fan-out to browser SSE clients            │
│   server/        Fastify, token cookie, Host/Origin, CSP    │
└───────────────────────────┬────────────────────────────────┘
                            │ GET /api/* + SSE (cookie auth)
                            ▼
┌────────────────────────────────────────────────────────────┐
│ @ocac/companion-ui (React, RTL-first)                       │
│   session sidebar · live reader · search · copy · settings  │
│   live reducer: deltas, dedupe, reconciliation              │
└───────────────────────────┬────────────────────────────────┘
                            │ pure functions
                            ▼
┌────────────────────────────────────────────────────────────┐
│ @ocac/arabic-text                                          │
│   direction · bidi safety · safe Markdown AST · copy        │
│   formatting (Arabic locale, Latin digits)                 │
│ @ocac/bidi: first-strong direction, Arabic folding, controls│
└────────────────────────────────────────────────────────────┘
```

## المكوّنات

### `apps/companion` — الخادم الخلفي وCLI
- **`discovery.ts`**: يقرأ ملف خدمة OpenAPI الرسمي، يتحقق أن العنوان loopback فقط، يفحص `/api/info`، ويصنّف توافق الإصدار. كلمة المرور تُخفى من التعداد (non-enumerable) حتى لا تظهر في السجلات أو الأخطاء.
- **`opencode/client.ts`**: عميل قراءة فقط. لا يصدر إلا طلبات `GET`. يحلل SSE يدويًا مع حدود حجم، ويتجاهل الأطر المشوّهة.
- **`bridge.ts`**: اشتراك SSE واحد دائم، مع إعادة اكتشاف الخادم وإعادة الاتصال بتراجع تدريجي (500ms → 15s). عند نجاح إعادة الاتصال يبث `sync.required` لتُعيد الواجهة المزامنة.
- **`events.ts`**: يحوّل أحداث OpenCode الخام إلى مجموعة صغيرة محققة ومحدودة الحقول. الأحداث غير المعروفة تُهمل.
- **`hub.ts`**: توزيع الأحداث على نوافذ المتصفح المتصلة، مع نبضات كل 15 ثانية.
- **`server/`**: خادم Fastify على loopback، كوكي جلسة `HttpOnly; SameSite=Strict`، فحص صارم لـ`Host` و`Origin` (يُقبل `localhost` بجانب `127.0.0.1`/`::1` لأن متصفح Windows يصل إلى WSL عبر تمرير localhost)، رؤوس أمان، وخدمة الواجهة المبنية.
- **`browser.ts`**: يفتح الرابط في متصفح المستخدم الحقيقي. داخل WSL يستخدم interop الخاص بـWindows (`wslview` → `cmd.exe start` → `explorer.exe` → `powershell.exe`)؛ خارج WSL يستخدم حزمة `open`.

### `apps/companion-ui` — نافذة القراءة
- `App.tsx` تنسّق الجلسات والاختيار والأحداث وحالات التحميل والأخطاء.
- `state/messages.ts` مخفّض نقي (pure reducer) للرسائل الحية:
  - دمج الرسائل بالمعرّف (لا تكرار).
  - تتبّع النص المتدفق بمفتاح `messageID:ordinal`.
  - تجاهل الفواصل المكررة أو المتأخرة، وطلب إعادة جلب عند وجود فجوة.
  - استبدال النص الحي بالنص النهائي عند `text.ended`.
- `components/` عرض آمن: Markdown من شجرة AST، جزر LTR للأكواد، شرائح لمحارف BiDi الخطرة، أزرار نسخ.

### `packages/arabic-text` و`packages/bidi`
منطق نقي قابل للاختبار بلا متصفح: كشف الاتجاه، تقسيم المقاطع للتحليل فقط، سلامة محارف التحكم، محلل Markdown آمن، وتنسيق التواريخ والأعداد.

## مسار البيانات والأحداث

1. **الاكتشاف**: `service.json` → عنوان loopback + كلمة المرور (داخل العملية فقط).
2. **الاشتراك**: `/api/event?types=...` مع تكرار معامل `types` لكل نوع (الصيغة المفصولة بفواصل مرفوضة من الخادم).
3. **التحويل**: حدث خام → `CompanionEvent` محدود (انظر `docs/capabilities.md`).
4. **التوزيع**: SSE إلى المتصفح.
5. **التطبيق**: المخفّض يدمج الدلتا، وعند أي حدث غير نصي يعيد جلب أحدث صفحة رسائل (debounce ‏700ms) لضمان التطابق.
6. **إعادة المزامنة**: بعد أي انقطاع، أو عند فتح الصفحة، تُجلب صفحة الرسائل الحديثة مرة أخرى وتُدمج دون تكرار.

## نموذج الرسائل

- الصفحة الأولى تُجلب بترتيب تنازلي (`order=desc`) ثم تُعكس للعرض تصاعديًا.
- «تحميل رسائل أقدم» يستخدم `cursor.next` دون تمرير `order` (كما تشترط الواجهة).
- صفحات أقدم تُضاف إلى بداية القائمة فقط إن لم تكن موجودة.
- الرسالة تُعرَّف بمعرّفها `msg_...`؛ لا تكرار حتى مع إعادة الجلب.

## قرارات معمارية

| القرار | السبب |
|---|---|
| `fetch` مباشرة بدل SDK | خادم 2.4.1 مقابل SDK 2.5.0 في المتجر؛ نستخدم المجموعة الجزئية المستقرة المنشورة في OpenAPI |
| SSE فقط | هو ما يقدمه OpenCode؛ لا WebSocket رسمي |
| لا قاعدة بيانات | لا حفظ للمحادثات؛ الحالة في الذاكرة فقط |
| JSON وليس HTML للمنطق | فصل صارم بين البيانات والعرض يمنع XSS |
| جزر LTR مع `unicode-bidi: isolate` | الحل الصحيح لخلط الأكواد داخل العربية |
| كلمة المرور غير قابلة للتعداد | منع تسربها عبر logs/JSON/errors |
| `127.0.0.1` دائمًا | لا تعرض النافذة على الشبكة |
