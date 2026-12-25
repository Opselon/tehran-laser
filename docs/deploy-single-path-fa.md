# مسیر دیپلوی واحد تهران لیزر (برابری هیمورا)

- **دیپلوی خودکار فقط Cloudflare Workers Builds** روی push به `main`؛ ریپو
  `Opselon/tehran-laser` وصل است.
- GitHub Actions فقط **CI** است؛ ورک‌فلوهای دیپلوی (`cd.yml`) و مهاجرت دستی
  (`db-migrate.yml`) حذف شدند تا دو مسیر با هم race نکنند.
- علت fail قبلی Builds: دستور دیپلوی `cf deploy --prebuilt` بود ولی
  `@astrojs/cloudflare` نسخه ۱۴ خروجی `.cloudflare/output` نمی‌ساخت
  («No Build Output found»). آداپتور به v15 ارتقا یافت و
  `cloudflare.config.ts` اضافه شد؛ پکیج `cf` در devDependencies پین است.
- تنظیمات Builds: Build command ‏`npm run build`؛ Deploy command:
  `npx cf d1 migrations apply bcbc46f0-16dd-4aec-82da-8201496b9036 --dir migrations && npx cf deploy --prebuilt --force`
  — مهاجرت D1 قبل از کد، fail-closed. Build caching روشن.
- `wrangler.jsonc` فقط برای دستورهای CLI دیتابیس می‌ماند؛ کانفیگ واقعی
  Worker در `cloudflare.config.ts` است (کش، Smart Placement،
  observability با redact query string).
- HTTP/3 روی زون عمداً خاموش است (مکث سفید QUIC روی اینترنت موبایل ایران).
