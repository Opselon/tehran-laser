# موج کش/پرفورمنس تهران لیزر (برابری هیمورا)

- قبل: HTML gzip ‏24.1KB + CSS بلاک‌کننده 3 فایل 41KB gzip = 65.1KB قبل از رنگ؛ preload فونت؛ HTTP/3 روشن؛ SSL Full؛ TLS1.0؛ Early Hints خاموش؛ Browser TTL ‏4h.
- بعد: CSS بلاک‌کننده 0 (async+noscript، ادمین بلاک‌کننده)، critical inline، حذف preload فونت، reveal بدون JS نامرئی نیست؛ بایت قبل از رنگ ≈ HTML+critical ‏~24.5KB gzip (-62٪).
- Worker: cache enabled cross_version=false، placement smart، observability logs+traces sampling1 redact_query_string، tags.
- Zone: SSL Full Strict، min TLS1.2، HTTP/3 OFF (QUIC ایران/صفحه سفید)، Early Hints on، Browser TTL respect headers (0)، Rocket Loader off ماند.
- هدرها: عمومی s-maxage=300 SWR=3600 stale-if-error=86400؛ ادمین/API/غیرGET private no-store؛ _astro immutable؛ عکس/آیکون SWR؛ sw.js v3 تایم‌اوت 3.5s.
- دیپلوی: مسیر واحد موجود GitHub CI→CD (سکرت توکن از قبل هست، آخرین CD موفق 2026-12-17)؛ Cloudflare Builds وصل نشد تا دیپلوی تکراری نشود. مهاجرت D1 در CD عمداً دستی/انسانی است (یادداشت cd.yml) و دست نخورد.
