SET XACT_ABORT ON;
BEGIN TRANSACTION;
INSERT dbo.Permissions (Name, Description) VALUES ('tag.manage', 'Manage content tags.');
INSERT dbo.RolePermissions (RoleId, PermissionId)
SELECT r.Id, p.Id FROM dbo.Roles r CROSS JOIN dbo.Permissions p
WHERE r.Name = 'Admin' AND p.Name = 'tag.manage';
COMMIT;
GO
