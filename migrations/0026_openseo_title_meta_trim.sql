-- 0026: OpenSEO audit 2026-12-31 fixes. Audit of 97 pages found only
-- info-severity issues: 9 titles >60 chars and 4 meta descriptions >160.
-- Blog H1s stay unchanged; only seo_title/seo_description are trimmed so
-- rendered <title> (seo_title + " — تهران لیزر") fits 60 chars and metas
-- fit 160, keeping the city keyword in every title.
UPDATE blog_posts SET seo_title = 'لیزر بیکینی در تهران؛ تعرفه و تعداد جلسه' WHERE slug = 'bikini-laser-hair-removal-tehran-guide';
UPDATE blog_posts SET seo_title = 'لیزر کل بدن ارزان در تهران؛ تعرفه واقعی' WHERE slug = 'cheap-full-body-laser-tehran-guide';
UPDATE blog_posts SET seo_title = 'لیزر موهای زائد صورت در تهران؛ تعرفه قیطریه',
  seo_description = 'راهنمای لیزر موهای زائد صورت در تهران و قیطریه: تعرفه صورت کامل، پشت لب، چانه و گردن با رادو پلاس و دکا، احتیاط هورمونی و مراقبت پیش از رزرو.'
  WHERE slug = 'facial-laser-hair-removal-tehran-guide';
UPDATE blog_posts SET seo_title = 'لیزر فول‌بادی بانوان در تهران؛ تعرفه قیطریه' WHERE slug = 'full-body-laser-hair-removal-women-tehran';
UPDATE blog_posts SET seo_title = 'قیمت لیزر موهای زائد تهران؛ نحوه محاسبه' WHERE slug = 'laser-hair-removal-price-guide-tehran';
UPDATE blog_posts SET seo_title = 'رادو پلاس یا دکا؟ مقایسه دستگاه لیزر قیطریه',
  seo_description = 'مقایسه رادو پلاس دایود ۸۰۸ و دکا الکساندرایت ۷۵۵ و Nd:YAG ۱۰۶۴ در تهران لیزر قیطریه: تفاوت طول موج، شیوه شات، تعرفه فول‌بادی و معیار انتخاب.'
  WHERE slug = 'rado-plus-vs-deka-laser-comparison';
