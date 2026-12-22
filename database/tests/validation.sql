\set ON_ERROR_STOP on
-- Rollback-only fixtures. Execute on an isolated test database.
BEGIN;
DO $$
DECLARE a bigint; c bigint; old_time timestamptz;
BEGIN
 IF (SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE') <> 10 THEN RAISE EXCEPTION 'table count'; END IF;
 INSERT INTO users(full_name,email,password_hash) VALUES ('Test','db-test@example.test','test-hash') RETURNING id INTO a;
 BEGIN
 INSERT INTO users(full_name,email,password_hash) VALUES ('Test','DB-TEST@example.test','test-hash');
 RAISE EXCEPTION 'duplicate email accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
 INSERT INTO contents(title,slug,author_id) VALUES ('Missing author','missing-author',-1);
 RAISE EXCEPTION 'invalid FK accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
 INSERT INTO contents(title,slug,author_id) VALUES ('  ','invalid-title',a);
 RAISE EXCEPTION 'blank title accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO contents(title,slug,author_id,status,body) VALUES ('Invalid publish','invalid-publish',a,'published','body');
 RAISE EXCEPTION 'missing publication timestamp accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO contents(title,slug,author_id,status,published_at,body) VALUES ('Invalid body','invalid-body',a,'published',now(),'  ');
 RAISE EXCEPTION 'blank publication body accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO contents(title,slug,author_id,body) VALUES ('Secret test','db-private-fixture',a,'privatequartz') RETURNING id INTO c;
 IF EXISTS(SELECT FROM public_contents WHERE id=c) THEN RAISE EXCEPTION 'draft publicly visible'; END IF;
 UPDATE contents SET status='unpublished' WHERE id=c;
 IF EXISTS(SELECT FROM public_contents WHERE id=c) THEN RAISE EXCEPTION 'unpublished publicly visible'; END IF;
 UPDATE contents SET title='Published test',status='published',published_at=now(),body='searchquartz university' WHERE id=c;
 IF NOT EXISTS(SELECT FROM contents WHERE status='published' AND search_vector @@ plainto_tsquery('simple','searchquartz') AND id=c) THEN RAISE EXCEPTION 'search failed'; END IF;
 IF NOT EXISTS(SELECT FROM public_contents WHERE id=c) THEN RAISE EXCEPTION 'published hidden'; END IF;
 SELECT updated_at INTO old_time FROM contents WHERE id=c;
 PERFORM pg_sleep(0.01);
 UPDATE contents SET body='Updated body' WHERE id=c;
 IF (SELECT updated_at FROM contents WHERE id=c) <= old_time THEN RAISE EXCEPTION 'timestamp trigger failed'; END IF;
 BEGIN
 DELETE FROM users WHERE id=a;
 RAISE EXCEPTION 'author deletion accepted';
 EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN NULL; END;
 IF EXISTS(SELECT FROM role_permissions rp JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id WHERE r.name='Author' AND p.name='content.publish') THEN RAISE EXCEPTION 'author publish grant'; END IF;
 IF (SELECT count(*) FROM role_permissions rp JOIN roles r ON r.id=rp.role_id WHERE r.name='Admin') <> 10 THEN RAISE EXCEPTION 'admin grants'; END IF;
 RAISE NOTICE 'PASS schema, email uniqueness, FK, invalid content, publication validation, public filtering, full-text search, updated_at, author restriction, role assignments';
END $$;
ROLLBACK;
