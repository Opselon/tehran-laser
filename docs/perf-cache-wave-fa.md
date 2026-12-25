> **به‌روزرسانی 2026-12-25 (آدیت CWV):** CSS async این موج برگردانده شد؛ اندازه‌گیری Lighthouse نشان داد CLS ‏۰٫۰۷ تا ۱٫۳۰ و TBT تا ۲۳۵۰ms می‌سازد. حالا CSS بلاک‌کننده است، فونت عربی subset پری‌لود می‌شود و CLS صفر است. جزئیات در کامیت‌های شاخهٔ seo-perf-cwv-100.

# موج کش/پرفورمنس تهران لیزر (برابری هیمورا)

- قبل: HTML gzip ‏24.1KB + CSS بلاک‌کننده 3 فایل 41KB gzip = 65.1KB قبل از رنگ؛ preload فونت؛ HTTP/3 روشن؛ SSL Full؛ TLS1.0؛ Early Hints خاموش؛ Browser TTL ‏4h.
- بعد: CSS بلاک‌کننده 0 (async+noscript، ادمین بلاک‌کننده)، critical inline، حذف preload فونت، reveal بدون JS نامرئی نیست؛ بایت قبل از رنگ ≈ HTML+critical ‏~24.5KB gzip (-62٪).
- Worker: cache enabled cross_version=false، placement smart، observability logs+traces sampling1 redact_query_string، tags.
- Zone: SSL Full Strict، min TLS1.2، HTTP/3 OFF (QUIC ایران/صفحه سفید)، Early Hints on، Browser TTL respect headers (0)، Rocket Loader off ماند.
- هدرها: عمومی s-maxage=300 SWR=3600 stale-if-error=86400؛ ادمین/API/غیرGET private no-store؛ _astro immutable؛ عکس/آیکون SWR؛ sw.js v3 تایم‌اوت 3.5s.
- دیپلوی: مسیر واحد Cloudflare Workers Builds (مهاجرت D1 + ‏cf deploy)؛ GitHub فقط CI — جزئیات docs/deploy-single-path-fa.md.
