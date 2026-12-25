-- 0018_blog_covers_versioned.sql
-- Blog covers moved to versioned filenames (-v1) so /images/* can be cached
-- immutable for a year (see public/_headers and scripts/optimize-images.mjs).
-- Only the two self-hosted seeded covers change; admin-set covers untouched.
UPDATE blog_posts
SET cover_image = '/images/blog/laser-hair-removal-guide-1200-v1.jpg'
WHERE cover_image = '/images/blog/laser-hair-removal-guide-1200.jpg';

UPDATE blog_posts
SET cover_image = '/images/blog/skin-preparation-laser-safety-1200-v1.jpg'
WHERE cover_image = '/images/blog/skin-preparation-laser-safety-1200.jpg';
