using System.Security.Claims;
using static Accounts;

public static class DashboardEndpoints
{
    public static void Map(WebApplication app)
    {
        var dashboard = app.MapGroup("/api/dashboard").RequireAuthorization();
        dashboard.MapGet("/summary", Summary);
        dashboard.MapGet("/statistics", Statistics);
        dashboard.MapGet("/activities", Activities);
    }

    static async Task<(long User, bool Any, bool Own, bool Users)> Visibility(HttpContext context, Db db)
    {
        var user = long.Parse(context.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
        var access = await Access(db, user);
        return (user, access.Overlaps(["content.edit_any", "content.delete_any"]),
            access.Overlaps(["content.view_own", "content.edit_own", "content.delete_own", "content.publish"]),
            access.Contains("user.manage"));
    }

    static async Task<IResult> Summary(HttpContext context, Db db)
    {
        var scope = await Visibility(context, db);
        var counts = await db.Query("""
            SELECT COUNT(*) AS Total,
                COALESCE(SUM(CASE WHEN Status='draft' THEN 1 ELSE 0 END),0) AS Draft,
                COALESCE(SUM(CASE WHEN Status='published' THEN 1 ELSE 0 END),0) AS Published,
                COALESCE(SUM(CASE WHEN Status='unpublished' THEN 1 ELSE 0 END),0) AS Unpublished,
                (SELECT COUNT(*) FROM dbo.Categories) AS Categories,
                (SELECT COUNT(*) FROM dbo.Tags) AS Tags
            FROM dbo.Contents WHERE @any=1 OR (@own=1 AND AuthorId=@user)
            """, ("any", scope.Any), ("own", scope.Own), ("user", scope.User));
        var result = counts[0];
        if (scope.Users)
            result["users"] = (await db.Query("SELECT COUNT(*) AS Total FROM dbo.Users"))[0]["total"];
        result["recent"] = await db.Query("""
            SELECT TOP (5) c.Id,c.Title,c.Slug,c.Status,c.ContentType,c.UpdatedAt,c.PublishedAt,c.AuthorId,
                u.FullName AS AuthorName
            FROM dbo.Contents c JOIN dbo.Users u ON u.Id=c.AuthorId
            WHERE @any=1 OR (@own=1 AND c.AuthorId=@user)
            ORDER BY c.UpdatedAt DESC,c.Id DESC
            """, ("any", scope.Any), ("own", scope.Own), ("user", scope.User));
        return Results.Ok(result);
    }

    static async Task<IResult> Statistics(int? days, HttpContext context, Db db)
    {
        var range = days ?? 30;
        if (range is not (7 or 30 or 90))
            return Results.BadRequest(new { error = "Choose a range of 7, 30, or 90 days." });
        var scope = await Visibility(context, db);
        // All date buckets use Tehran's current UTC+03:30 offset.
        var trend = await db.Query("""
            DECLARE @today DATE=CONVERT(DATE,DATEADD(MINUTE,210,SYSUTCDATETIME()));
            WITH Dates AS (
                SELECT DATEADD(DAY,1-@days,@today) AS Day
                UNION ALL SELECT DATEADD(DAY,1,Day) FROM Dates WHERE Day<@today
            ), Publications AS (
                SELECT CONVERT(DATE,DATEADD(MINUTE,210,OccurredAt)) AS Day, COUNT(*) AS Total
                FROM dbo.ActivityLogs
                WHERE Action='publish' AND (@any=1 OR (@own=1 AND ContentOwnerId=@user))
                    AND OccurredAt >= DATEADD(MINUTE,-210,CONVERT(DATETIME2,DATEADD(DAY,1-@days,@today)))
                    AND OccurredAt < DATEADD(MINUTE,-210,CONVERT(DATETIME2,DATEADD(DAY,1,@today)))
                GROUP BY CONVERT(DATE,DATEADD(MINUTE,210,OccurredAt))
            )
            SELECT CONVERT(VARCHAR(10),d.Day,23) AS Date,COALESCE(p.Total,0) AS Count
            FROM Dates d LEFT JOIN Publications p ON p.Day=d.Day ORDER BY d.Day
            OPTION (MAXRECURSION 100)
            """, ("days", range), ("any", scope.Any), ("own", scope.Own), ("user", scope.User));
        var categories = await db.Query("""
            SELECT cat.Name,COUNT(c.Id) AS Count
            FROM dbo.Categories cat
            LEFT JOIN dbo.ContentCategories cc ON cc.CategoryId=cat.Id
            LEFT JOIN dbo.Contents c ON c.Id=cc.ContentId AND (@any=1 OR (@own=1 AND c.AuthorId=@user))
            GROUP BY cat.Id,cat.Name ORDER BY Count DESC,cat.Name
            """, ("any", scope.Any), ("own", scope.Own), ("user", scope.User));
        return Results.Ok(new { trend, categories });
    }

    static async Task<IResult> Activities(HttpContext context, Db db)
    {
        var scope = await Visibility(context, db);
        return Results.Ok(await db.Query("""
            SELECT TOP (5) a.Id,a.ContentId,a.Title,a.Action,a.OccurredAt,u.FullName AS ActorName
            FROM dbo.ActivityLogs a JOIN dbo.Users u ON u.Id=a.ActorId
            WHERE a.IsLegacy=0 AND (@any=1 OR (@own=1 AND a.ContentOwnerId=@user))
            ORDER BY a.OccurredAt DESC,a.Id DESC
            """, ("any", scope.Any), ("own", scope.Own), ("user", scope.User)));
    }
}
