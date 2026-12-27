using Microsoft.Data.SqlClient;
using System.Security.Claims;
using System.Text.Json;
using static Accounts;

public static class DraftEndpoints
{
    static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    public static void Map(WebApplication app)
    {
        var group = app.MapGroup("/api/workspace/drafts").RequireAuthorization();
        group.MapGet("/", async (long contentId, HttpContext c, Db db) =>
        {
            var user = UserId(c);
            if (!await CanEdit(db, user, contentId)) return Results.NotFound();
            var rows = await db.Query("SELECT * FROM dbo.ContentDrafts WHERE OwnerId=@user AND ContentId=@content",
                ("user", user), ("content", contentId));
            return rows.Count == 0 ? Results.NoContent() : Results.Ok(Response(rows[0]));
        });
        group.MapGet("/{draftId:guid}", async (Guid draftId, HttpContext c, Db db) =>
        {
            var rows = await db.Query("SELECT * FROM dbo.ContentDrafts WHERE OwnerId=@user AND Id=@id",
                ("user", UserId(c)), ("id", draftId));
            if (rows.Count == 0 || !await CanEdit(db, UserId(c), ContentId(rows[0]))) return Results.NotFound();
            return Results.Ok(Response(rows[0]));
        });
        group.MapPut("/{draftId:guid}", Put);
        group.MapDelete("/{draftId:guid}", async (Guid draftId, HttpContext c, Db db) =>
        {
            await db.Exec("DELETE FROM dbo.ContentDrafts WHERE OwnerId=@user AND Id=@id",
                ("user", UserId(c)), ("id", draftId));
            return Results.NoContent();
        });
    }

    static long UserId(HttpContext c) => long.Parse(c.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    static long? ContentId(Dictionary<string,object?> row) => row["contentId"] is null ? null : Convert.ToInt64(row["contentId"]);
    static object Response(Dictionary<string,object?> row) => new
    {
        id = row["id"],
        contentId = row["contentId"],
        data = JsonSerializer.Deserialize<JsonElement>((string)row["data"]!),
        rowVersion = row["rowVersion"],
        contentRowVersion = row["contentRowVersion"]
    };

    public static async Task<bool> CanEdit(Db db, long user, long? contentId)
    {
        var access = await Access(db, user);
        if (contentId is null) return access.Contains("content.create");
        var rows = await db.Query("SELECT AuthorId,Status FROM dbo.Contents WHERE Id=@id", ("id", contentId.Value));
        return rows.Count > 0 && ((string)rows[0]["status"]! != "published" || access.Contains("content.publish")) &&
            (access.Contains("content.edit_any") ||
            (Convert.ToInt64(rows[0]["authorId"]) == user && access.Contains("content.edit_own")));
    }

    static async Task<IResult> Put(Guid draftId, DraftInput input, HttpContext c, Db db)
    {
        var user = UserId(c);
        if (!await CanEdit(db, user, input.ContentId)) return Results.NotFound();
        if (input.Data.ValueKind != JsonValueKind.Object || input.Data.GetRawText().Length > 300000)
            return Results.BadRequest();
        ContentInput? data;
        try { data = input.Data.Deserialize<ContentInput>(JsonOptions); }
        catch (JsonException) { return Results.BadRequest(); }
        if (data is null || data.Title?.Length > 255 || data.Slug?.Length > 150 || data.Body?.Length > 200000 ||
            (data.BodyFormat is not null && data.BodyFormat is not ("plain" or "html"))) return Results.BadRequest();
        await using var connection = await db.Open();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
        var saved = await db.QueryOn(connection, transaction,
            "SELECT ContentId FROM dbo.SavedDrafts WITH(UPDLOCK,HOLDLOCK) WHERE OwnerId=@user AND DraftId=@id",
            ("user", user), ("id", draftId));
        if (saved.Count > 0) return Results.Conflict(new {error="This draft has already been saved."});
        var existing = await db.QueryOn(connection, transaction,
            "SELECT * FROM dbo.ContentDrafts WITH(UPDLOCK,HOLDLOCK) WHERE OwnerId=@user AND Id=@id",
            ("user", user), ("id", draftId));
        if (existing.Count > 0)
        {
            if (ContentId(existing[0]) != input.ContentId || input.RowVersion != Convert.ToBase64String((byte[])existing[0]["rowVersion"]!))
                return Results.Conflict(new {error="This draft was changed in another tab."});
        }
        else if (input.RowVersion is not null) return Results.Conflict();
        byte[]? contentVersion = null;
        if (input.ContentId is long contentId)
        {
            var another = await db.QueryOn(connection, transaction,
                "SELECT Id FROM dbo.ContentDrafts WITH(UPDLOCK,HOLDLOCK) WHERE OwnerId=@user AND ContentId=@content",
                ("user", user), ("content", contentId));
            if (another.Count > 0 && (Guid)another[0]["id"]! != draftId) return Results.Conflict();
            if (existing.Count == 0)
            {
                var current = await db.QueryOn(connection, transaction, "SELECT RowVersion FROM dbo.Contents WHERE Id=@id", ("id", contentId));
                if (current.Count == 0) return Results.NotFound();
                contentVersion = (byte[])current[0]["rowVersion"]!;
                if (input.ContentRowVersion is not null && input.ContentRowVersion != Convert.ToBase64String(contentVersion))
                    return Results.Conflict(new {error="This content was changed in another tab."});
            }
        }
        var format = data.BodyFormat ?? "plain";
        var prepared = RichContent.Prepare(data.Body ?? "",format);
        foreach (var mediaId in prepared.MediaIds.Concat(data.CoverImageId is long cover ? new[] { cover } : Array.Empty<long>()).Distinct())
            if (!await MediaEndpoints.CanAttachAsync(db,connection,transaction,user,input.ContentId,mediaId))
                return Results.BadRequest(new {error="This media cannot be attached."});
        var payload = JsonSerializer.Serialize(data with {Body=prepared.Body,BodyFormat=format},JsonOptions);
        if (existing.Count == 0)
            await db.ExecOn(connection, transaction,
                "INSERT dbo.ContentDrafts(Id,OwnerId,ContentId,Data,ContentRowVersion) VALUES(@id,@user,@content,@data,TRY_CONVERT(binary(8),@version))",
                ("id", draftId), ("user", user), ("content", (object?)input.ContentId ?? DBNull.Value), ("data", payload), ("version", (object?)contentVersion ?? DBNull.Value));
        else
            await db.ExecOn(connection, transaction,
                "UPDATE dbo.ContentDrafts SET Data=@data,UpdatedAt=SYSUTCDATETIME() WHERE OwnerId=@user AND Id=@id",
                ("id", draftId), ("user", user), ("data", payload));
        var rows = await db.QueryOn(connection, transaction, "SELECT * FROM dbo.ContentDrafts WHERE OwnerId=@user AND Id=@id",
            ("user", user), ("id", draftId));
        await transaction.CommitAsync();
        return Results.Ok(Response(rows[0]));
    }

    public sealed record DraftInput(long? ContentId, JsonElement Data, string? RowVersion, string? ContentRowVersion);
}
