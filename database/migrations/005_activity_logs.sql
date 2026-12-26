SET XACT_ABORT ON;
BEGIN TRANSACTION;

CREATE TABLE dbo.ActivityLogs (
    Id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ActivityLogs PRIMARY KEY,
    ContentId BIGINT NOT NULL,
    ContentOwnerId BIGINT NOT NULL,
    ActorId BIGINT NOT NULL,
    Title NVARCHAR(255) NOT NULL,
    Action VARCHAR(20) NOT NULL,
    OccurredAt DATETIME2(7) NOT NULL CONSTRAINT DF_ActivityLogs_OccurredAt DEFAULT SYSUTCDATETIME(),
    IsLegacy BIT NOT NULL CONSTRAINT DF_ActivityLogs_IsLegacy DEFAULT 0,
    CONSTRAINT CK_ActivityLogs_Action CHECK (Action IN ('create','update','publish','unpublish','delete'))
);
-- Content identifiers and title snapshots survive content deletion.
CREATE INDEX IX_ActivityLogs_Owner_Time ON dbo.ActivityLogs(ContentOwnerId,OccurredAt DESC,Id DESC);
CREATE INDEX IX_ActivityLogs_Action_Time ON dbo.ActivityLogs(Action,OccurredAt) INCLUDE (ContentOwnerId,ContentId);

-- Preserve the one publication timestamp available before activity recording began.
-- This baseline is excluded from the recent activity feed.
INSERT dbo.ActivityLogs(ContentId,ContentOwnerId,ActorId,Title,Action,OccurredAt,IsLegacy)
SELECT Id,AuthorId,AuthorId,Title,'publish',PublishedAt,1
FROM dbo.Contents WHERE PublishedAt IS NOT NULL;

COMMIT;
GO
