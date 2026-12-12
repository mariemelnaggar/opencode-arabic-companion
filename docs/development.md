# التطوير · Development

## المتطلبات

Node 22، pnpm 10.

```bash
pnpm install
pnpm build
pnpm test
pnpm typecheck
```

## البنية

```text
apps/companion        خادم Fastify + CLI + جسر الأحداث
apps/companion-ui     React 18 + Vite 5
packages/arabic-text  منطق العربية وBiDi وMarkdown الآمن
packages/bidi        اتجاه، تطبيع بحث، كشف محارف التحكم
```

## الاختبارات

| الحزمة | الملفات | التغطية |
|---|---|---|
| `@ocac/bidi` | `packages/bidi/test` | الاتجاه، التطبيع، محارف التحكم |
| `@ocac/arabic-text` | `packages/arabic-text/test` | مقاطع الاتجاه، BiDi، Markdown الآمن، النسخ، التنسيق |
| `@ocac/companion` | `apps/companion/test` | الاكتشاف، المصادقة، تحويل الأحداث، محلل SSE، خادم HTTP، أمان، إعادة الاتصال، تكامل حي اختياري |
| `@ocac/companion-ui` | `apps/companion-ui/test` | مخفّض الرسائل الحية، عرض Markdown/RTL، بطاقة الرسالة، الإعدادات، تكامل App مع بث وهمي |

- اختبار التكامل الحي `apps/companion/test/opencode-live.test.ts` يتخطى نفسه إن لم يوجد خادم OpenCode محلي، ولا يطبع أي بيانات اعتماد.
- اختبارات الواجهة تعمل في jsdom.

## إضافة نوع حدث جديد

1. تحقق من وجوده في تعداد `/api/event` لدى OpenAPI للخادم المستهدف.
2. أضفه إلى `FORWARDED_EVENT_TYPES` في `apps/companion/src/events.ts`.
3. حوّله في `mapOpenCodeEvent` إلى `CompanionEvent` محدود الحقول (لا تمرر `native` أو نصوصًا غير محدودة).
4. أضف معالجة في مخفّض الواجهة إن كان يؤثر في العرض.
5. أضف اختبارات في `apps/companion/test/events.test.ts` و`apps/companion-ui/test/messages.test.ts`.
6. وثّقه في `docs/capabilities.md`.

## قواعد الكود

- لا تعكس النصوص العربية يدويًا ولا تُدخل أشكال الحروف التقديمية.
- حافظ على النص المنطقي الأصلي في كل مسار عرض/نسخ.
- لا تُضف أي اتصال شبكي خارجي أو تيليمترية.
- أي طلب إلى OpenCode يجب أن يبقى `GET`.
- لا تُسجّل الأسرار؛ استخدم `redactFields` عند الحاجة.
- الأنماط: خصائص CSS منطقية (`margin-inline`, `padding-inline`, `border-inline`) لا `left/right`.

## التنسيق

المشروع يستخدم Prettier بإعدادات `.prettierrc.json`:

```bash
pnpm dlx prettier --write .
```
