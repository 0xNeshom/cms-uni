-- SQL Server 2016+; run against an empty cms_db using sqlcmd -b.
-- SQL is the schema source of truth. Core schema creation is atomic and refuses reruns.
-- Optional full-text DDL runs after COMMIT because SQL Server requires autocommit.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET ARITHABORT ON;
SET NUMERIC_ROUNDABORT OFF;
IF @@TRANCOUNT <> 0
    THROW 50005, 'Run schema.sql without an existing transaction; full-text setup requires autocommit.', 1;
SET IMPLICIT_TRANSACTIONS OFF;

BEGIN TRY
    BEGIN TRANSACTION;

    IF EXISTS (
        SELECT 1 FROM sys.objects
        WHERE schema_id = SCHEMA_ID(N'dbo')
          AND name IN (N'Users', N'Roles', N'Permissions', N'UserRoles',
                       N'RolePermissions', N'Contents', N'Categories',
                       N'ContentCategories', N'Tags', N'ContentTags',
                       N'PublicContents', N'TR_Contents_UpdatedAt')
    )
        THROW 50001, 'CMS objects already exist. Use a reviewed SQL migration; nothing was overwritten.', 1;

    -- Nonblank checks recognize Unicode White_Space characters using binary matching.
    CREATE TABLE dbo.Users (
        Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Users PRIMARY KEY,
        FullName NVARCHAR(150) NOT NULL,
        Email NVARCHAR(255) COLLATE Latin1_General_100_CI_AS_SC NOT NULL,
        PasswordHash NVARCHAR(255) NOT NULL,
        IsActive BIT NOT NULL CONSTRAINT DF_Users_IsActive DEFAULT (1),
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_Users_CreatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT UQ_Users_Email UNIQUE (Email),
        CONSTRAINT CK_Users_FullName CHECK (FullName COLLATE Latin1_General_100_BIN2 LIKE (N'%[^ ' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(133) + NCHAR(160) + NCHAR(5760) + NCHAR(8192) + N'-' + NCHAR(8202) + NCHAR(8232) + NCHAR(8233) + NCHAR(8239) + NCHAR(8287) + NCHAR(12288) + N']%') COLLATE Latin1_General_100_BIN2),
        CONSTRAINT CK_Users_Email CHECK (LEN(Email) > 0 AND Email = LTRIM(RTRIM(Email)) AND Email LIKE N'%_@_%._%' AND Email NOT LIKE N'% %'),
        CONSTRAINT CK_Users_PasswordHash CHECK (LEN(PasswordHash) > 0)
    );

    CREATE TABLE dbo.Roles (
        Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Roles PRIMARY KEY,
        Name NVARCHAR(50) COLLATE Latin1_General_100_CI_AS_SC NOT NULL,
        Description NVARCHAR(255) NULL,
        CONSTRAINT UQ_Roles_Name UNIQUE (Name),
        CONSTRAINT CK_Roles_Name CHECK (LEN(LTRIM(RTRIM(Name))) > 0)
    );

    CREATE TABLE dbo.Permissions (
        Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Permissions PRIMARY KEY,
        Name NVARCHAR(100) COLLATE Latin1_General_100_CI_AS_SC NOT NULL,
        Description NVARCHAR(255) NULL,
        CONSTRAINT UQ_Permissions_Name UNIQUE (Name),
        CONSTRAINT CK_Permissions_Name CHECK (LEN(LTRIM(RTRIM(Name))) > 0)
    );

    CREATE TABLE dbo.UserRoles (
        UserId BIGINT NOT NULL,
        RoleId BIGINT NOT NULL,
        CONSTRAINT PK_UserRoles PRIMARY KEY (UserId, RoleId),
        CONSTRAINT FK_UserRoles_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(Id) ON DELETE CASCADE,
        CONSTRAINT FK_UserRoles_Roles FOREIGN KEY (RoleId) REFERENCES dbo.Roles(Id) ON DELETE CASCADE
    );

    CREATE TABLE dbo.RolePermissions (
        RoleId BIGINT NOT NULL,
        PermissionId BIGINT NOT NULL,
        CONSTRAINT PK_RolePermissions PRIMARY KEY (RoleId, PermissionId),
        CONSTRAINT FK_RolePermissions_Roles FOREIGN KEY (RoleId) REFERENCES dbo.Roles(Id) ON DELETE CASCADE,
        CONSTRAINT FK_RolePermissions_Permissions FOREIGN KEY (PermissionId) REFERENCES dbo.Permissions(Id) ON DELETE CASCADE
    );

    CREATE TABLE dbo.Contents (
        Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Contents PRIMARY KEY,
        Title NVARCHAR(255) NOT NULL,
        Slug NVARCHAR(255) COLLATE Latin1_General_100_CI_AS_SC NOT NULL,
        Body NVARCHAR(MAX) NOT NULL,
        ContentType VARCHAR(20) COLLATE Latin1_General_100_BIN2 NOT NULL,
        Status VARCHAR(20) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT DF_Contents_Status DEFAULT ('draft'),
        AuthorId BIGINT NOT NULL,
        PublishedAt DATETIME2(7) NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_Contents_CreatedAt DEFAULT (SYSUTCDATETIME()),
        UpdatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_Contents_UpdatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT UQ_Contents_Slug UNIQUE (Slug),
        CONSTRAINT FK_Contents_Users FOREIGN KEY (AuthorId) REFERENCES dbo.Users(Id) ON DELETE NO ACTION,
        CONSTRAINT CK_Contents_ContentType CHECK (ContentType IN ('article', 'page')),
        CONSTRAINT CK_Contents_Status CHECK (Status IN ('draft', 'published', 'unpublished')),
        CONSTRAINT CK_Contents_Title CHECK (Title COLLATE Latin1_General_100_BIN2 LIKE (N'%[^ ' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(133) + NCHAR(160) + NCHAR(5760) + NCHAR(8192) + N'-' + NCHAR(8202) + NCHAR(8232) + NCHAR(8233) + NCHAR(8239) + NCHAR(8287) + NCHAR(12288) + N']%') COLLATE Latin1_General_100_BIN2),
        CONSTRAINT CK_Contents_Slug CHECK (LEN(LTRIM(RTRIM(Slug))) > 0 AND Slug NOT LIKE N'%[ /?#]%' AND CHARINDEX(NCHAR(9), Slug) = 0 AND CHARINDEX(NCHAR(10), Slug) = 0 AND CHARINDEX(NCHAR(13), Slug) = 0),
        CONSTRAINT CK_Contents_Publication CHECK (Status <> 'published' OR (PublishedAt IS NOT NULL AND Body COLLATE Latin1_General_100_BIN2 LIKE (N'%[^ ' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(133) + NCHAR(160) + NCHAR(5760) + NCHAR(8192) + N'-' + NCHAR(8202) + NCHAR(8232) + NCHAR(8233) + NCHAR(8239) + NCHAR(8287) + NCHAR(12288) + N']%') COLLATE Latin1_General_100_BIN2))
    );

    CREATE TABLE dbo.Categories (
        Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Categories PRIMARY KEY,
        Name NVARCHAR(100) COLLATE Latin1_General_100_CI_AS_SC NOT NULL,
        Slug NVARCHAR(150) COLLATE Latin1_General_100_CI_AS_SC NOT NULL,
        Description NVARCHAR(MAX) NULL,
        CreatedAt DATETIME2(7) NOT NULL CONSTRAINT DF_Categories_CreatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT UQ_Categories_Name UNIQUE (Name),
        CONSTRAINT UQ_Categories_Slug UNIQUE (Slug),
        CONSTRAINT CK_Categories_Name CHECK (LEN(LTRIM(RTRIM(Name))) > 0),
        CONSTRAINT CK_Categories_Slug CHECK (LEN(LTRIM(RTRIM(Slug))) > 0 AND Slug NOT LIKE N'%[ /?#]%' AND CHARINDEX(NCHAR(9), Slug) = 0 AND CHARINDEX(NCHAR(10), Slug) = 0 AND CHARINDEX(NCHAR(13), Slug) = 0)
    );

    CREATE TABLE dbo.ContentCategories (
        ContentId BIGINT NOT NULL,
        CategoryId BIGINT NOT NULL,
        CONSTRAINT PK_ContentCategories PRIMARY KEY (ContentId, CategoryId),
        CONSTRAINT FK_ContentCategories_Contents FOREIGN KEY (ContentId) REFERENCES dbo.Contents(Id) ON DELETE CASCADE,
        CONSTRAINT FK_ContentCategories_Categories FOREIGN KEY (CategoryId) REFERENCES dbo.Categories(Id) ON DELETE CASCADE
    );

    CREATE TABLE dbo.Tags (
        Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Tags PRIMARY KEY,
        Name NVARCHAR(100) COLLATE Latin1_General_100_CI_AS_SC NOT NULL,
        CONSTRAINT UQ_Tags_Name UNIQUE (Name),
        CONSTRAINT CK_Tags_Name CHECK (Name COLLATE Latin1_General_100_BIN2 LIKE (N'%[^ ' + NCHAR(9) + NCHAR(10) + NCHAR(11) + NCHAR(12) + NCHAR(13) + NCHAR(133) + NCHAR(160) + NCHAR(5760) + NCHAR(8192) + N'-' + NCHAR(8202) + NCHAR(8232) + NCHAR(8233) + NCHAR(8239) + NCHAR(8287) + NCHAR(12288) + N']%') COLLATE Latin1_General_100_BIN2)
    );

    CREATE TABLE dbo.ContentTags (
        ContentId BIGINT NOT NULL,
        TagId BIGINT NOT NULL,
        CONSTRAINT PK_ContentTags PRIMARY KEY (ContentId, TagId),
        CONSTRAINT FK_ContentTags_Contents FOREIGN KEY (ContentId) REFERENCES dbo.Contents(Id) ON DELETE CASCADE,
        CONSTRAINT FK_ContentTags_Tags FOREIGN KEY (TagId) REFERENCES dbo.Tags(Id) ON DELETE CASCADE
    );

    -- Composite primary keys already index the first foreign key in each junction.
    CREATE INDEX IX_UserRoles_RoleId ON dbo.UserRoles(RoleId);
    CREATE INDEX IX_RolePermissions_PermissionId ON dbo.RolePermissions(PermissionId);
    CREATE INDEX IX_ContentCategories_CategoryId ON dbo.ContentCategories(CategoryId);
    CREATE INDEX IX_ContentTags_TagId ON dbo.ContentTags(TagId);
    CREATE INDEX IX_Contents_AuthorId_CreatedAt ON dbo.Contents(AuthorId, CreatedAt DESC, Id DESC);
    CREATE INDEX IX_Contents_Publication ON dbo.Contents(PublishedAt DESC, Id DESC)
        INCLUDE (Title, Slug, ContentType, AuthorId) WHERE Status = 'published';

    -- Dynamic DDL allows each module's CREATE to start its own batch while
    -- remaining in the same atomic schema transaction.
    EXEC(N'CREATE VIEW dbo.PublicContents AS
        SELECT Id, Title, Slug, Body, ContentType, Status, AuthorId,
               PublishedAt, CreatedAt, UpdatedAt
        FROM dbo.Contents
        WHERE Status = ''published'';');

    EXEC(N'CREATE TRIGGER dbo.TR_Contents_UpdatedAt
        ON dbo.Contents AFTER UPDATE AS
        BEGIN
            IF ROWCOUNT_BIG() = 0 RETURN;
            SET NOCOUNT ON;
            IF TRIGGER_NESTLEVEL(OBJECT_ID(N''dbo.TR_Contents_UpdatedAt''), ''AFTER'', ''DML'') > 1 RETURN;
            UPDATE c SET UpdatedAt = SYSUTCDATETIME()
            FROM dbo.Contents AS c
            INNER JOIN inserted AS i ON i.Id = c.Id;
        END;');

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- Full-text setup must remain outside the core transaction and any caller-owned
-- transaction. PK_Contents is a single-column, unique, non-null BIGINT key index;
-- a second redundant unique index is unnecessary.
-- Neutral language avoids promising unvalidated Persian linguistic behavior.
-- AUTO population is asynchronous: allow it to finish before search validation.
DECLARE @FullTextInstalled INT = FULLTEXTSERVICEPROPERTY('IsFullTextInstalled');
IF @FullTextInstalled IS NULL
    THROW 50004, 'Unable to determine Full-Text Search availability. Inspect the instance before continuing.', 1;

IF @FullTextInstalled = 1
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.fulltext_catalogs WHERE name = N'CmsContentSearch')
        EXEC(N'CREATE FULLTEXT CATALOG CmsContentSearch WITH ACCENT_SENSITIVITY = ON;');

    IF NOT EXISTS (SELECT 1 FROM sys.fulltext_indexes WHERE object_id = OBJECT_ID(N'dbo.Contents'))
        EXEC(N'CREATE FULLTEXT INDEX ON dbo.Contents
            (Title LANGUAGE 0, Body LANGUAGE 0)
            KEY INDEX PK_Contents ON CmsContentSearch
            WITH (CHANGE_TRACKING = AUTO, STOPLIST = OFF);');

    PRINT N'Full-Text Search configured; check population status before testing search results.';
END
ELSE
    PRINT N'Full-Text Search is not installed. Use the documented Unicode LIKE fallback in queries.sql.';
-- If optional setup fails after core COMMIT, the core objects remain intact.
-- Diagnose the failure and apply the search migration; do not rerun this schema.
GO
