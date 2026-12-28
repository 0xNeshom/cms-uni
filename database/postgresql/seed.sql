-- Optional Persian sample data, applied after migration verification.
-- Each table is populated only if empty. Existing user accounts supply authors.
BEGIN;
SELECT pg_advisory_xact_lock(91743620);
LOCK TABLE users, categories, tags, contents, content_categories, content_tags IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO categories(name,slug,description)
SELECT name,slug,description FROM (VALUES
 ('راهنما','guides','راهنماها و آموزش‌های کاربردی'),
 ('تازه‌ها','updates','آخرین خبرها و تغییرات محصول')
) AS seed(name,slug,description) WHERE NOT EXISTS (SELECT FROM categories);
INSERT INTO tags(name)
SELECT name FROM (VALUES ('مدیریت محتوا'),('شروع کار')) AS seed(name)
WHERE NOT EXISTS (SELECT FROM tags);
INSERT INTO contents(title,slug,body,content_type,author_id)
SELECT 'به فضای کاری خوش آمدید','getting-started',
 'این پیش‌نویس نمونه را ویرایش کنید و نخستین مطلب خود را آماده کنید.', 'article',id
FROM users WHERE is_active AND NOT EXISTS (SELECT FROM contents)
ORDER BY id LIMIT 1;
INSERT INTO content_categories(content_id,category_id)
SELECT c.id,k.id FROM contents c CROSS JOIN categories k
WHERE NOT EXISTS (SELECT FROM content_categories)
ORDER BY c.id,k.id LIMIT 1;
INSERT INTO content_tags(content_id,tag_id)
SELECT c.id,t.id FROM contents c CROSS JOIN tags t
WHERE NOT EXISTS (SELECT FROM content_tags)
ORDER BY c.id,t.id LIMIT 1;
COMMIT;
