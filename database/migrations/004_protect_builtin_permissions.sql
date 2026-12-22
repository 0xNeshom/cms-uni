SET XACT_ABORT ON;
BEGIN TRANSACTION;
ALTER TABLE dbo.Permissions ADD IsBuiltIn bit NOT NULL CONSTRAINT DF_Permissions_IsBuiltIn DEFAULT 0;
EXEC(N'UPDATE dbo.Permissions SET IsBuiltIn=1 WHERE Name IN (
    ''content.create'',''content.view_own'',''content.edit_own'',''content.delete_own'',
    ''content.publish'',''content.edit_any'',''content.delete_any'',''category.manage'',
    ''user.manage'',''role.manage'',''tag.manage'')');
COMMIT;
GO
