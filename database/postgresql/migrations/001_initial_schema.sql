-- PostgreSQL 15+. SQL-first schema; apply once to an empty database.
BEGIN;
CREATE TABLE users (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 full_name varchar(150) NOT NULL CHECK (full_name ~ '[^[:space:]]'),
 email varchar(255) NOT NULL CHECK (email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 password_hash varchar(255) NOT NULL CHECK (length(password_hash)>0),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users(lower(email));
CREATE TABLE roles (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name varchar(50) NOT NULL UNIQUE CHECK (length(btrim(name)) > 0), description varchar(255));
CREATE TABLE permissions (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name varchar(100) NOT NULL UNIQUE CHECK (length(btrim(name)) > 0), description varchar(255), is_built_in boolean NOT NULL DEFAULT false);
CREATE UNIQUE INDEX roles_name_unique ON roles(lower(name));
CREATE UNIQUE INDEX permissions_name_unique ON permissions(lower(name));
CREATE TABLE user_roles (
 user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
 role_id bigint NOT NULL REFERENCES roles ON DELETE CASCADE,
 PRIMARY KEY(user_id,role_id)
);
CREATE TABLE role_permissions (
 role_id bigint NOT NULL REFERENCES roles ON DELETE CASCADE,
 permission_id bigint NOT NULL REFERENCES permissions ON DELETE CASCADE,
 PRIMARY KEY(role_id,permission_id)
);
CREATE TABLE contents (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 title varchar(255) NOT NULL CHECK (title ~ '[^[:space:]]'),
 slug varchar(255) NOT NULL UNIQUE CHECK (length(btrim(slug)) > 0 AND slug !~ '[ /?#\t\n\r]'),
 body text NOT NULL DEFAULT '',
 content_type varchar(20) NOT NULL DEFAULT 'article' CHECK(content_type IN ('article','page')),
 status varchar(20) NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','unpublished')),
 author_id bigint NOT NULL REFERENCES users ON DELETE RESTRICT,
 published_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 search_vector tsvector GENERATED ALWAYS AS (setweight(to_tsvector('simple',title),'A') || setweight(to_tsvector('simple',body),'B')) STORED,
 CONSTRAINT contents_publication_valid CHECK(status <> 'published' OR (published_at IS NOT NULL AND body ~ '[^[:space:]]'))
);
CREATE UNIQUE INDEX contents_slug_unique ON contents(lower(slug));
CREATE TABLE categories (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name varchar(100) NOT NULL CHECK(name ~ '[^[:space:]]'),
 slug varchar(150) NOT NULL UNIQUE CHECK(length(btrim(slug)) > 0 AND slug !~ '[ /?#\t\n\r]'),
 description text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE content_categories (
 content_id bigint NOT NULL REFERENCES contents ON DELETE CASCADE,
 category_id bigint NOT NULL REFERENCES categories ON DELETE CASCADE,
 PRIMARY KEY(content_id,category_id)
);
CREATE TABLE tags (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name varchar(100) NOT NULL CHECK(name ~ '[^[:space:]]'));
CREATE UNIQUE INDEX categories_name_unique ON categories(lower(name));
CREATE UNIQUE INDEX categories_slug_unique ON categories(lower(slug));
CREATE UNIQUE INDEX tags_name_unique ON tags(lower(name));
CREATE TABLE content_tags (
 content_id bigint NOT NULL REFERENCES contents ON DELETE CASCADE,
 tag_id bigint NOT NULL REFERENCES tags ON DELETE CASCADE,
 PRIMARY KEY(content_id,tag_id)
);
CREATE INDEX user_roles_role_idx ON user_roles(role_id);
CREATE INDEX role_permissions_permission_idx ON role_permissions(permission_id);
CREATE INDEX content_categories_category_idx ON content_categories(category_id);
CREATE INDEX content_tags_tag_idx ON content_tags(tag_id);
CREATE INDEX contents_author_idx ON contents(author_id,updated_at DESC);
CREATE INDEX contents_public_idx ON contents(published_at DESC,id DESC) WHERE status='published';
CREATE INDEX contents_search_idx ON contents USING gin(search_vector);
CREATE FUNCTION set_content_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at=clock_timestamp(); RETURN NEW; END;
$$;
CREATE TRIGGER contents_updated_at BEFORE UPDATE ON contents FOR EACH ROW EXECUTE FUNCTION set_content_updated_at();
CREATE VIEW public_contents AS SELECT id,title,slug,body,content_type,status,author_id,published_at,created_at,updated_at FROM contents WHERE status='published';
COMMIT;
