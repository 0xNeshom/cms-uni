-- Repeatable reference seed. Accounts are created by the API's explicit admin command.
BEGIN;
INSERT INTO roles(name,description) VALUES ('Admin','Manages the CMS'),('Author','Creates and manages own drafts') ON CONFLICT(name) DO NOTHING;
INSERT INTO permissions(name) VALUES ('content.create'),('content.view_own'),('content.edit_own'),('content.delete_own'),('content.publish'),('content.edit_any'),('content.delete_any'),('category.manage'),('user.manage'),('role.manage') ON CONFLICT(name) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE (r.name='Admin' AND p.name IN ('content.create','content.view_own','content.edit_own','content.delete_own','content.publish','content.edit_any','content.delete_any','category.manage','user.manage','role.manage'))
 OR (r.name='Author' AND p.name IN ('content.create','content.view_own','content.edit_own','content.delete_own'))
ON CONFLICT DO NOTHING;
INSERT INTO categories(name,slug,description) VALUES ('Campus','campus','News and stories from campus'),('Learning','learning','Ideas, notes and discoveries'),('Community','community','People and shared experiences') ON CONFLICT DO NOTHING;
COMMIT;
