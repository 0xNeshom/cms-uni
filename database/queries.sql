-- Use bound Npgsql parameters in application code.
SELECT * FROM public_contents ORDER BY published_at DESC;
-- Published search, with optional category filter. Parameters: @query, @category_id.
SELECT c.* FROM contents c WHERE c.status='published'
 AND (@query='' OR c.search_vector @@ plainto_tsquery('simple',@query))
 AND (@category_id IS NULL OR EXISTS (SELECT FROM content_categories cc WHERE cc.content_id=c.id AND cc.category_id=@category_id))
 ORDER BY c.published_at DESC;
SELECT * FROM contents WHERE author_id=@author_id ORDER BY updated_at DESC;
SELECT c.* FROM public_contents c WHERE slug=@slug;
SELECT cat.* FROM categories cat JOIN content_categories cc ON cc.category_id=cat.id WHERE cc.content_id=@content_id;
SELECT t.* FROM tags t JOIN content_tags ct ON ct.tag_id=t.id WHERE ct.content_id=@content_id;
SELECT p.name FROM permissions p JOIN role_permissions rp ON rp.permission_id=p.id JOIN roles r ON r.id=rp.role_id WHERE r.name=@role_name;
SELECT r.name FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=@user_id;
SELECT * FROM contents WHERE status='draft' AND author_id=@author_id;
-- Admin review queue. Every draft is pending because no submission state exists.
SELECT * FROM contents WHERE status='draft' ORDER BY created_at;
