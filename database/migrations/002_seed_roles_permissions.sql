-- Repeatable reference data. No accounts, credentials, or role memberships.
SET NOCOUNT ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;
    -- Serialize concurrent seed executions; business role editing must be controlled
    -- by the future backend, not by running this deployment script as a request.
    DECLARE @LockResult INT;
    EXEC @LockResult = sys.sp_getapplock @Resource = N'cms_db.seed',
        @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;
    IF @LockResult < 0 THROW 50002, 'Could not acquire CMS seed lock.', 1;

    INSERT dbo.Roles (Name, Description)
    SELECT v.Name, v.Description
    FROM (VALUES
        (N'Admin', N'Manages users, roles, categories, and all content; may publish.'),
        (N'Author', N'Creates, views, edits, and deletes own content; cannot publish.')
    ) AS v(Name, Description)
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Roles AS r WHERE r.Name = v.Name);

    INSERT dbo.Permissions (Name, Description)
    SELECT v.Name, v.Description
    FROM (VALUES
        (N'content.create', N'Create articles and pages.'),
        (N'content.view_own', N'View own content, including drafts.'),
        (N'content.edit_own', N'Edit own content.'),
        (N'content.delete_own', N'Delete own content.'),
        (N'content.publish', N'Publish and unpublish content.'),
        (N'content.edit_any', N'Edit content owned by any author.'),
        (N'content.delete_any', N'Delete content owned by any author.'),
        (N'category.manage', N'Create, edit, and delete categories.'),
        (N'user.manage', N'Manage users and their role memberships.'),
        (N'role.manage', N'Manage roles and permission assignments.')
    ) AS v(Name, Description)
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Permissions AS p WHERE p.Name = v.Name);

    -- Grant only the known baseline permissions; newly added permissions require
    -- an explicit reviewed assignment rather than an implicit Admin wildcard.
    INSERT dbo.RolePermissions (RoleId, PermissionId)
    SELECT r.Id, p.Id
    FROM dbo.Roles AS r CROSS JOIN dbo.Permissions AS p
    WHERE ((r.Name = N'Admin' AND p.Name IN (
        N'content.create', N'content.view_own', N'content.edit_own', N'content.delete_own',
        N'content.publish', N'content.edit_any', N'content.delete_any',
        N'category.manage', N'user.manage', N'role.manage'))
        OR (r.Name = N'Author' AND p.Name IN (
            N'content.create', N'content.view_own', N'content.edit_own', N'content.delete_own')))
      AND NOT EXISTS (
          SELECT 1 FROM dbo.RolePermissions AS rp
          WHERE rp.RoleId = r.Id AND rp.PermissionId = p.Id
      );

    -- Never silently remove a potentially intentional existing assignment.
    -- A changed baseline must be resolved through a reviewed SQL migration.
    IF EXISTS (
        SELECT 1 FROM dbo.RolePermissions AS rp
        JOIN dbo.Roles AS r ON r.Id = rp.RoleId
        JOIN dbo.Permissions AS p ON p.Id = rp.PermissionId
        WHERE r.Name = N'Author' AND p.Name = N'content.publish'
    )
        THROW 50003, 'Author has publication permission; review existing grants before seeding.', 1;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
