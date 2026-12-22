SET XACT_ABORT OFF;
SET NOCOUNT ON;
BEGIN TRANSACTION;
BEGIN TRY
    INSERT dbo.Users(FullName, Email, PasswordHash) VALUES ('Fixture Author', 'fixture-validation@example.test', 'fixture-hash');
    DECLARE @AuthorId BIGINT = SCOPE_IDENTITY();
    INSERT dbo.Contents(Title,Slug,Body,ContentType,AuthorId)
    VALUES (N'نمونهٔ دانشگاه', 'validation-article', N'متن آزمایشی', 'article', @AuthorId);
    DECLARE @ContentId BIGINT = SCOPE_IDENTITY();

    IF EXISTS (SELECT 1 FROM dbo.PublicContents WHERE Id=@ContentId)
        THROW 51000, 'Draft is publicly visible.', 1;
    UPDATE dbo.Contents SET Status='published', PublishedAt=SYSUTCDATETIME() WHERE Id=@ContentId;
    IF NOT EXISTS (SELECT 1 FROM dbo.PublicContents WHERE Id=@ContentId AND Body LIKE N'%آزمایشی%')
        THROW 51000, 'Published content could not be found.', 1;
    UPDATE dbo.Contents SET Status='unpublished' WHERE Id=@ContentId;
    IF EXISTS (SELECT 1 FROM dbo.PublicContents WHERE Id=@ContentId)
        THROW 51000, 'Unpublished content is publicly visible.', 1;

    BEGIN TRY
        INSERT dbo.Users(FullName, Email, PasswordHash) VALUES ('Duplicate', 'FIXTURE-VALIDATION@example.test', 'fixture-hash');
        THROW 51000, 'Duplicate email accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() <> 2627 THROW;
    END CATCH;

    BEGIN TRY
        INSERT dbo.ContentTags(ContentId,TagId) VALUES (@ContentId,-1);
        THROW 51000, 'Invalid tag accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() <> 547 THROW;
    END CATCH;

    ROLLBACK;
    PRINT 'PASS SQL Server integrity and publication checks.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK;
    THROW;
END CATCH;
GO
