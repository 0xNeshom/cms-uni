-- Apply after importing existing data. Only initialize empty reference tables.
BEGIN;
SELECT pg_advisory_xact_lock(91743620);
LOCK TABLE roles, permissions, role_permissions IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO roles(name,description)
SELECT name,description FROM (VALUES
 ('Admin','Manages the CMS'), ('Author','Creates and manages own drafts')
) AS seed(name,description) WHERE NOT EXISTS (SELECT FROM roles);
INSERT INTO permissions(name,is_built_in)
SELECT name,true FROM (VALUES
 ('content.create'),('content.view_own'),('content.edit_own'),('content.delete_own'),
 ('content.publish'),('content.edit_any'),('content.delete_any'),('category.manage'),
 ('user.manage'),('role.manage'),('tag.manage')
) AS seed(name) WHERE NOT EXISTS (SELECT FROM permissions);
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE NOT EXISTS (SELECT FROM role_permissions)
 AND ((r.name='Admin' AND p.is_built_in) OR
 (r.name='Author' AND p.name IN ('content.create','content.view_own','content.edit_own','content.delete_own')));
COMMIT;
