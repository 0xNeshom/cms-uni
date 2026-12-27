SET XACT_ABORT ON;
BEGIN TRANSACTION;
ALTER TABLE dbo.Contents ADD BodyFormat VARCHAR(10) NOT NULL CONSTRAINT DF_Contents_BodyFormat DEFAULT 'plain',
    BodyText NVARCHAR(MAX) NOT NULL CONSTRAINT DF_Contents_BodyText DEFAULT '',
    RowVersion ROWVERSION;
EXEC(N'ALTER TABLE dbo.Contents ADD CONSTRAINT CK_Contents_BodyFormat CHECK (BodyFormat IN (''plain'',''html''))');
DISABLE TRIGGER dbo.TR_Contents_UpdatedAt ON dbo.Contents;
EXEC(N'UPDATE dbo.Contents SET BodyText=Body');
ENABLE TRIGGER dbo.TR_Contents_UpdatedAt ON dbo.Contents;
CREATE TABLE dbo.ContentDrafts (
    Id UNIQUEIDENTIFIER NOT NULL,
    OwnerId BIGINT NOT NULL,
    ContentId BIGINT NULL,
    Data NVARCHAR(MAX) NOT NULL,
    UpdatedAt DATETIME2 NOT NULL CONSTRAINT DF_ContentDrafts_Updated DEFAULT SYSUTCDATETIME(),
    RowVersion ROWVERSION,
    CONSTRAINT PK_ContentDrafts PRIMARY KEY (OwnerId,Id),
    CONSTRAINT FK_ContentDrafts_Owner FOREIGN KEY (OwnerId) REFERENCES dbo.Users(Id),
    CONSTRAINT FK_ContentDrafts_Content FOREIGN KEY (ContentId) REFERENCES dbo.Contents(Id) ON DELETE CASCADE,
    CONSTRAINT CK_ContentDrafts_Json CHECK(ISJSON(Data)=1)
);
CREATE UNIQUE INDEX UX_ContentDrafts_Content ON dbo.ContentDrafts(OwnerId,ContentId) WHERE ContentId IS NOT NULL;
CREATE TABLE dbo.SavedDrafts (
    OwnerId BIGINT NOT NULL,
    DraftId UNIQUEIDENTIFIER NOT NULL,
    ContentId BIGINT NOT NULL,
    CONSTRAINT PK_SavedDrafts PRIMARY KEY(OwnerId,DraftId)
);
-- Recreate the public projection to include the new presentation fields.
EXEC(N'ALTER VIEW dbo.PublicContents AS
    SELECT Id,Title,Slug,Body,ContentType,Status,AuthorId,PublishedAt,CreatedAt,UpdatedAt,
           BodyFormat,BodyText,CoverImageId,RowVersion
    FROM dbo.Contents WHERE Status=''published''');
COMMIT;
GO
