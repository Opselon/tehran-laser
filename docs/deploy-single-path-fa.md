# مسیر دیپلوی واحد تهران لیزر (همه‌چیز روی Cloudflare)

- **دیپلوی خودکار فقط Cloudflare Workers Builds** روی push به `main`؛ ریپو
  `Opselon/tehran-laser` وصل است.
- **تست‌ها هم روی خود Cloudflare اجرا می‌شوند** (تصمیم مالک، 2026-12-25):
  Build command در Workers Builds برابر `npm run ci:verify` است؛ یعنی
  lint + format:check + audit + typecheck + test + build، همه fail-closed
  و قبل از دیپلوی. اگر هر گیت قرمز باشد بیلد می‌شکند، Deploy command
  اجرا نمی‌شود و نسخهٔ قبلی زنده می‌ماند. توجه: کد بد می‌تواند روی
  `main` بنشیند ولی هرگز زنده نمی‌شود.
- **GitHub Actions وجود ندارد** (حذف شد): هیچ دقیقهٔ گیت‌هابی مصرف
  نمی‌شود و مسیر تست دومی با Builds race نمی‌کند.
- **پیش‌نمایش شاخه‌ها (Previews) فعال است**: push به شاخه‌های غیر main
  هم همان `npm run ci:verify` را در Workers Builds می‌گیرد و پیش‌نمایش
  می‌سازد، پس کد قبل از مرج تست می‌خورد.
- تنظیمات Builds: Build command ‏`npm run ci:verify`؛ Deploy command:
  `npx cf d1 migrations apply bcbc46f0-16dd-4aec-82da-8201496b9036 --dir migrations && npx cf deploy --prebuilt --force`
  — مهاجرت D1 قبل از کد، fail-closed. Build caching روشن.
- علت fail قبلی Builds: دستور دیپلوی `cf deploy --prebuilt` بود ولی
  `@astrojs/cloudflare` نسخه ۱۴ خروجی `.cloudflare/output` نمی‌ساخت
  («No Build Output found»). آداپتور به v15 ارتقا یافت و
  `cloudflare.config.ts` اضافه شد؛ پکیج `cf` در devDependencies پین است.
- `wrangler.jsonc` فقط برای دستورهای CLI دیتابیس می‌ماند؛ کانفیگ واقعی
  Worker در `cloudflare.config.ts` است (کش، Smart Placement،
  observability با redact query string).
- HTTP/3 روی زون عمداً خاموش است (مکث سفید QUIC روی اینترنت موبایل ایران).
