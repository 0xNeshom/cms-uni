-- SQL Server 2016+ examples for the SQL-first CMS schema.
-- Run against the intended database after schema.sql and seed.sql.
-- GO is a sqlcmd/SSMS batch separator, not a Microsoft.Data.SqlClient command.
-- In application code execute individual queries and bind typed SqlParameter values.
-- Authentication, ownership and permission checks must precede management queries.
SET NOCOUNT ON;

-- 1. Get all public published content.
SELECT Id, Title, Slug, ContentType, PublishedAt, AuthorId
FROM dbo.Contents
WHERE Status = 'published'
ORDER BY PublishedAt DESC, Id DESC;
GO

-- 2a. Public full-text title/body search, when a full-text index is installed.
-- @FullTextCondition uses CONTAINS grammar, not arbitrary literal substring text.
-- The example searches for a phrase. Validate/construct grammar in the backend
-- and return a validation error for malformed input. Parameterization prevents
-- SQL injection but does not make malformed CONTAINS expressions valid.
-- Neutral language processing makes no promise of Persian stemming.
-- Dynamic SQL defers compilation until the optional full-text index is present.
DECLARE @FullTextCondition NVARCHAR(4000) = N'"دانشگاه"';
IF FULLTEXTSERVICEPROPERTY('IsFullTextInstalled') = 1
   AND EXISTS (SELECT 1 FROM sys.fulltext_indexes
               WHERE object_id = OBJECT_ID(N'dbo.Contents') AND is_enabled = 1)
BEGIN
    IF NULLIF(LTRIM(RTRIM(@FullTextCondition)), N'') IS NOT NULL
        EXEC sys.sp_executesql
            N'SELECT Id, Title, Slug, ContentType, PublishedAt
              FROM dbo.Contents
              WHERE Status = ''published''
                AND CONTAINS((Title, Body), @Condition)
              ORDER BY PublishedAt DESC, Id DESC;',
            N'@Condition NVARCHAR(4000)', @Condition = @FullTextCondition;
    ELSE
        SELECT Id, Title, Slug, ContentType, PublishedAt
        FROM dbo.Contents WHERE Status = 'published' AND 1 = 0;
END
ELSE
    PRINT N'Full-text search is unavailable. Use query 2b below.';
GO

-- 2b. Independently runnable public LIKE fallback: Unicode literal substring.
-- Use this instead of 2a when Full-Text Search is unavailable.
-- Escape metacharacters to treat the input as text. Empty input returns no rows.
-- Leading wildcards may scan; no stemming, ranking or Persian normalization.
DECLARE @SearchTerm NVARCHAR(255) = N'دانشگاه';
DECLARE @Pattern NVARCHAR(520) = N'%' +
    REPLACE(REPLACE(REPLACE(REPLACE(@SearchTerm,
        N'~', N'~~'), N'%', N'~%'), N'_', N'~_'), N'[', N'~[') + N'%';
SELECT Id, Title, Slug, ContentType, PublishedAt
FROM dbo.Contents
WHERE Status = 'published'
  AND NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NOT NULL
  AND (Title LIKE @Pattern ESCAPE N'~' OR Body LIKE @Pattern ESCAPE N'~')
ORDER BY PublishedAt DESC, Id DESC;
GO

-- 3. Get content by author for authenticated author management.
-- Bind the authenticated user's ID after checking content.view_own.
-- Another author's private content requires an explicit backend policy.
DECLARE @AuthorId BIGINT = 1;
SELECT Id, Title, Slug, ContentType, Status, PublishedAt, CreatedAt, UpdatedAt
FROM dbo.Contents
WHERE AuthorId = @AuthorId
ORDER BY UpdatedAt DESC, Id DESC;
GO

-- 4. Get public content with categories. JSON avoids duplicating content rows.
-- A missing/non-public ID returns no row; no categories gives an empty array.
DECLARE @ContentId BIGINT = 1;
SELECT c.Id, c.Title, c.Slug, c.Body, c.ContentType, c.PublishedAt,
    JSON_QUERY((
        SELECT cat.Id, cat.Name, cat.Slug
        FROM dbo.ContentCategories AS cc
        INNER JOIN dbo.Categories AS cat ON cat.Id = cc.CategoryId
        WHERE cc.ContentId = c.Id
        ORDER BY cat.Name, cat.Id
        FOR JSON PATH
    )) AS Categories
FROM dbo.Contents AS c
WHERE c.Id = @ContentId AND c.Status = 'published';
GO

-- 5. Get public content with tags.
DECLARE @ContentId BIGINT = 1;
SELECT c.Id, c.Title, c.Slug, c.Body, c.ContentType, c.PublishedAt,
    JSON_QUERY((
        SELECT t.Id, t.Name
        FROM dbo.ContentTags AS ct
        INNER JOIN dbo.Tags AS t ON t.Id = ct.TagId
        WHERE ct.ContentId = c.Id
        ORDER BY t.Name, t.Id
        FOR JSON PATH
    )) AS Tags
FROM dbo.Contents AS c
WHERE c.Id = @ContentId AND c.Status = 'published';
GO

-- 6. Get permissions assigned to a role (administrative inspection).
-- A role without permissions appears with a NULL PermissionName.
DECLARE @RoleName NVARCHAR(50) = N'Author';
SELECT r.Id AS RoleId, r.Name AS RoleName,
       p.Name AS PermissionName, p.Description AS PermissionDescription
FROM dbo.Roles AS r
LEFT JOIN dbo.RolePermissions AS rp ON rp.RoleId = r.Id
LEFT JOIN dbo.Permissions AS p ON p.Id = rp.PermissionId
WHERE r.Name = @RoleName
ORDER BY p.Name;
GO

-- 7. Get roles assigned to a user (authorized account/administrative access).
DECLARE @UserId BIGINT = 1;
SELECT r.Id AS RoleId, r.Name AS RoleName, r.Description
FROM dbo.UserRoles AS ur
INNER JOIN dbo.Roles AS r ON r.Id = ur.RoleId
WHERE ur.UserId = @UserId
ORDER BY r.Name;
GO

-- 8. Get public content by slug. Private/draft slugs return no row.
DECLARE @Slug NVARCHAR(255) = N'example-article';
SELECT Id, Title, Slug, Body, ContentType, AuthorId, PublishedAt
FROM dbo.Contents
WHERE Slug = @Slug AND Status = 'published';
GO

-- 9. Get drafts for an author (authenticated ownership check required).
DECLARE @AuthorId BIGINT = 1;
SELECT Id, Title, Slug, ContentType, CreatedAt, UpdatedAt
FROM dbo.Contents
WHERE AuthorId = @AuthorId AND Status = 'draft'
ORDER BY UpdatedAt DESC, Id DESC;
GO

-- 10. Get content pending publication (content.publish permission required).
-- The required status model has no submitted/approval state. Here "pending"
-- means all drafts, including unfinished drafts; this is a management listing,
-- not evidence that an author submitted content for review. The publication
-- command must validate fields, authorization and current state again.
SELECT Id, Title, Slug, ContentType, AuthorId, CreatedAt, UpdatedAt
FROM dbo.Contents
WHERE Status = 'draft'
ORDER BY CreatedAt, Id;
GO
