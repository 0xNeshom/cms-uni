-- Run with autocommit enabled against the database containing the baseline schema.
SET NOCOUNT ON;
SET IMPLICIT_TRANSACTIONS OFF;
IF @@TRANCOUNT <> 0 THROW 50005, 'Full-text setup requires no active transaction.', 1;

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
