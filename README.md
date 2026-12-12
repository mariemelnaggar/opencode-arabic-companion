# رفيق OpenCode العربي · OpenCode Arabic Companion

نافذة متصفح محلية، عربية أولًا، تقرأ جلسات ورسائل OpenCode V2 في الوقت شبه الحقيقي، وتعرض العربية بحروفها المتصلة واتجاهها الصحيح مع النصوص المختلطة (عربي/إنجليزي)، والأكواد والمسارات والأوامر باتجاه LTR معزول.

**للقراءة فقط** تجاه OpenCode: لا يرسل موجّهات، ولا يوافق على أذونات، ولا يشغّل أدوات، ولا يعدّل الجلسات. ولا يستدعي أي نموذج ذكاء اصطناعي أثناء التشغيل.

> English summary at the end of this file.

## المزايا

- صفحة قراءة واحدة كاملة الشاشة: **بلا أزرار أو قوائم أو إعدادات أو مدخلات أو بحث أو منتقي جلسات**.
- تختار الجلسة النشطة تلقائيًا (النشطة في المشروع الحالي أولًا) وتتابعها دون أي تدخل.
- تعرض رسائل المستخدم والمساعد والأدوات والطرفية والنظام وضغط السياق.
- **تدفق حي** لنص المساعد عبر أحداث `session.text.*` الرسمية (عندما ينشرها الخادم).
- استدعاءات الأدوات ونتائجها وحالتها، وأوامر الطرفية، وحالة التنفيذ (`busy/retry/idle`).
- العربية بحروف متصلة واتجاه RTL عبر محرك المتصفح الأصلي (HarfBuzz/Unicode BiDi)، بلا عكس يدوي.
- جزر LTR معزولة للأكواد والمسارات والأوامر، والأرقام لاتينية في العدادات والتواريخ.
- محارف التحكم الخطرة (RLO/LRO/PDF/ALM/LRM/RLM) تُعرض كشارات مرئية دون تغيير النص الأصلي.
- Markdown آمن: محلّل خاص ينتج شجرة عرض، لا يُفسّر HTML خامًا، والروابط تُعرض كنص غير قابل للنقر.
- تمرير تلقائي يتبع أحدث النص، ويتوقف عندما يمرّر القارئ لأعلى.
- إعادة اتصال تلقائية وإعادة مزامنة بعد الانقطاع أو إعادة تشغيل الخادم، دون تكرار الرسائل.
- لا تيليمترية، لا طلبات خارجية، لا حفظ للمحادثات.

## المتطلبات

- Node.js 22.x وpnpm 10.x.
- OpenCode V2 يعمل محليًا (اختُبر مع `v2.4.1`). يكتشف الرفيق الخادم من ملف الخدمة الرسمي `service.json`.
- متصفح حديث (Chrome/Firefox/Edge/Safari).

لا يحتاج التطبيق إلى مفتاح API ولا إلى اشتراك مدفوع.

## التشغيل السريع

```bash
pnpm install
pnpm companion
```

يفتح الأمر نافذة المتصفح على رابط محلي يحتوي توكنًا لمرة واحدة:

```text
http://127.0.0.1:<port>/open?token=...
```

يُستبدل التوكن بكوكي `HttpOnly; SameSite=Strict` ثم يُزال من شريط العنوان. إذا لم يُفتح المتصفح تلقائيًا، افتح الرابط المطبوع يدويًا.

### أوامر أخرى

```bash
pnpm start                 # تشغيل الخادم المحلي فقط (UI مبنية مسبقًا)
pnpm dev                   # تطوير الخادم عبر tsx
pnpm ui:dev                # تطوير الواجهة عبر Vite
pnpm test                  # كل الاختبارات
pnpm typecheck             # فحص الأنواع
pnpm build                 # بناء كل الحزم
```

## خيارات التشغيل (CLI)

| العلم / المتغيّر | الافتراضي | الوظيفة |
|---|---|---|
| `--port` / `OC_COMPANION_PORT` | `47822` | منفذ الخادم المحلي (`0` = منفذ حر تلقائي) |
| `--no-open` / `OC_COMPANION_NO_OPEN=1` | يفتح المتصفح | عدم فتح المتصفح تلقائيًا |
| `--server <url>` / `OPENCODE_SERVER_URL` | الاكتشاف التلقائي | عنوان خادم OpenCode (loopback فقط) |
| `OPENCODE_SERVER_PASSWORD` | من ملف الخدمة | كلمة مرور خادم OpenCode |
| `--service-file <path>` / `OPENCODE_SERVICE_FILE` | مسارات XDG | ملف خدمة OpenCode |
| `--log-level` / `OC_COMPANION_LOG_LEVEL` | `info` | `debug` · `info` · `warn` · `error` |
| `--ui-dir <path>` / `OC_COMPANION_UI_DIR` | `apps/companion-ui/dist` | مجلد الواجهة المبنية |

يبقى الخادم على `127.0.0.1` دائمًا ولا يمكن تجاوز ذلك.

### WSL (VS Code على Windows)

إذا شغّلت المشروع داخل Ubuntu/WSL، فإن الرفيق:

- يكتشف WSL تلقائيًا (`WSL_DISTRO_NAME` أو نواة Microsoft).
- يفتح الرابط في **متصفح Windows الحقيقي**: Chrome إن وُجد في مساره القياسي، وإلا المتصفح الافتراضي، عبر `wslview` أو `cmd.exe start` أو `explorer.exe` أو `powershell.exe Start-Process`.
- يطبع الرابط بصيغة `http://localhost:<port>/open?token=…` لأن Windows يمرّر `localhost` إلى WSL تلقائيًا، بينما الخادم يستمع على loopback داخل WSL.
- يقبل ترويسة `Host: localhost:<port>` لهذا السبب فقط، مع بقاء فحص المنفذ والمضيف المحليين صارمًا.

إن لم يفتح المتصفح تلقائيًا، افتح الرابط المطبوع يدويًا في Chrome على Windows.

لفحص الاتصال من Windows قبل ذلك:

```text
http://localhost:<port>/healthz
```

يجب أن يعيد `{"ok":true,...}`. إن لم يفتح، فالمشكلة في تمرير localhost أو جدار حماية Windows، وليست في التوكن. لا تستخدم `127.0.0.1` من Windows؛ فهي تشير إلى Windows نفسه وليس إلى WSL. ولكل تشغيل توكن جديد: انسخ الرابط من الطرفية بعد كل إعادة تشغيل.

## كيف يتصل بـOpenCode

1. يقرأ ملف الاكتشاف الرسمي: `~/.local/state/opencode/service.json` (أو `$XDG_STATE_HOME`، أو `~/.config/opencode/service.json`).
2. يتحقق أن العنوان loopback فقط، ويجري فحص `/api/info` لمعرفة الإصدار.
3. يستخدم HTTP Basic داخليًا (`opencode` + كلمة المرور). **كلمة المرور لا تصل إلى المتصفح ولا تُسجَّل أبدًا.**
4. يشترك في `/api/event` (SSE) ويقرأ الجلسات والرسائل عبر نقاط API للقراءة فقط (`GET`).

## العربية والعرض

- النص يُعرض كما وصل؛ لا عكس ولا إدخال لأشكال الحروف التقديمية.
- التوجيه لكل فقرة عبر `dir="auto"` و`unicode-bidi: plaintext`.
- الأكواد والمسارات والأوامر في جزر LTR معزولة (`unicode-bidi: isolate`).
- الأرقام لاتينية في العدادات والتواريخ، حفاظًا على الاتساق مع الكود.
- الترقيم العربي يبقى داخل النص كما هو.

## الأمان والخصوصية

- الخادم المحلي على `127.0.0.1` فقط، مع فحص صارم لـ`Host` و`Origin`، وكوكي جلسة عشوائي 256-bit.
- CSP صارم، بلا موارد خارجية، وبلا سكربتات مضمّنة.
- كلمة مرور OpenCode تبقى في عملية الخادم الخلفي فقط.
- لا تُحفظ المحادثات ولا أي إعدادات؛ لا شيء يُخزَّن في المتصفح.
- Markdown آمن ضد XSS، ومحارف BiDi الخطرة تُعرض بشفافية.

راجع [docs/security.md](docs/security.md) للتفاصيل ونموذج التهديد.

## البنية

```text
apps/companion       خادم محلي + CLI + جسر أحداث OpenCode
apps/companion-ui    واجهة React/Vite عربية RTL
apps/browser-extension إضافة Chrome/Edge تفتح الرفيق بضغطة واحدة
packages/arabic-text محرك النص العربي: الاتجاه، BiDi، Markdown الآمن، النسخ، التنسيق
packages/bidi        تتبّع الاتجاه وتطبيع البحث العربي وكشف محارف التحكم
```

اقرأ [docs/architecture.md](docs/architecture.md) و[docs/capabilities.md](docs/capabilities.md).

## الاختبارات

```bash
pnpm test        # 154 اختبارًا: 16 لـbidi، 31 للنص العربي، 60 للخادم، 40 للواجهة، 7 للإضافة
pnpm typecheck
```

يشمل ذلك اختبار تكامل حيًا اختياريًا يتخطى نفسه تلقائيًا إن لم يوجد خادم OpenCode محلي. الاختبار الحي للقراءة فقط ولا يطبع أي بيانات اعتماد.

## التحديث والإزالة

```bash
git pull
pnpm install
pnpm build
```

للإزالة: أوقف الخادم (`Ctrl+C`)، ثم احذف مجلد المشروع:

```bash
# أوقف الخادم ثم احذف مجلد المشروع
rm -rf opencode-arabic-companion
```

لا يكتب التطبيق أي بيانات في مجلد OpenCode.

## الحدود المعروفة

- لا يلتقط ما لم يُرسل بعد في طرفية OpenCode، ولا التفكير المخفي/المشفّر.
- لا يتحكم في OpenCode ولا يصلح واجهة الطرفية.
- تدفق النص يعتمد على ما ينشره الخادم؛ بعض الأحداث الدائمة غير قابلة للاشتراك عبر مرشح `/api/event`، ويُلحقها الرفيق بإعادة جلب عند الخمول.
- واجهة OpenCode V2 توصف رسميًا بأنها تجريبية، وقد تتغيّر بين الإصدارات.

---

## English summary

A local-only, Arabic-first, read-only browser companion for OpenCode V2. It discovers the running OpenCode server through its official `service.json`, authenticates server-side, streams sessions and messages over SSE, and renders Arabic with native shaping and Unicode BiDi. Code, paths, commands and logs stay in isolated LTR islands. Dangerous bidi controls are shown as visible chips while the original text is preserved for copying. No AI inference is used at runtime, no conversation data is persisted, and nothing is ever written to OpenCode.

Quick start: `pnpm install && pnpm companion`. Requires Node 22, pnpm 10, and a locally running OpenCode V2 (`v2.4.1` tested). Licensed AGPL-3.0-or-later; see `LICENSE` and `NOTICE`.
