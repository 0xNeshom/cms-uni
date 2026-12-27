using System.Text;
using System.Text.RegularExpressions;

public static partial class PublicEndpoints
{
    const string Projection = """
        c.Id,c.Title,c.Slug,c.Status,c.BodyFormat,c.ContentType,c.CoverImageId,c.PublishedAt,c.CreatedAt,c.UpdatedAt,c.AuthorId,c.RowVersion,
        CASE WHEN c.BodyFormat='plain' THEN c.Body ELSE c.BodyText END AS BodyText,
        u.FullName AS AuthorName,m.Alt AS CoverAlt,m.Width AS CoverWidth,m.Height AS CoverHeight
        """;
    const string Joins = """
        FROM dbo.PublicContents c
        JOIN dbo.Users u ON u.Id=c.AuthorId
        LEFT JOIN dbo.Media m ON m.Id=c.CoverImageId
        """;
    const string Filter = """
        WHERE (@q='' OR REPLACE(REPLACE(c.Title,N'ي',N'ی'),N'ك',N'ک') LIKE @pattern ESCAPE '~'
          OR REPLACE(REPLACE(CASE WHEN c.BodyFormat='plain' THEN c.Body ELSE c.BodyText END,N'ي',N'ی'),N'ك',N'ک') LIKE @pattern ESCAPE '~')
          AND (@type='' OR c.ContentType=@type)
          AND (@category=0 OR EXISTS(SELECT 1 FROM dbo.ContentCategories cc WHERE cc.ContentId=c.Id AND cc.CategoryId=@category))
          AND (@tag=0 OR EXISTS(SELECT 1 FROM dbo.ContentTags ct WHERE ct.ContentId=c.Id AND ct.TagId=@tag))
        """;

    public static void Map(WebApplication app)
    {
        var group = app.MapGroup("/api/contents");
        group.AddEndpointFilter(async (context,next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            return await next(context);
        });
        group.MapGet("/", List);
        group.MapGet("/{slug}/related", Related);
        group.MapGet("/{slug}", async (string slug, Db db) => await Detail("c.Slug=@value",slug,db));
        group.MapGet("/id/{id:long}", async (long id, Db db) => await Detail("c.Id=@value",id,db));
    }

    static async Task<IResult> List(string? q, long? categoryId, long? tagId, string? type,
        int? page, int? pageSize, Db db)
    {
        if (page is < 1 or > 100000 || pageSize is < 1 or > 50 || q?.Length > 300 ||
            categoryId is < 1 || tagId is < 1 || type is not (null or "" or "article" or "page"))
            return Results.BadRequest(new {error="Invalid search or pagination."});
        var paginated = page.HasValue || pageSize.HasValue;
        var current = page ?? 1;
        var size = pageSize ?? 9;
        var term = (q ?? "").Normalize(NormalizationForm.FormKC).Replace('ي','ی').Replace('ك','ک').Trim();
        var pattern = "%" + term.Replace("~","~~").Replace("%","~%").Replace("_","~_").Replace("[","~[") + "%";
        (string,object)[] parameters = [("q",term),("pattern",pattern),("category",categoryId ?? 0),
            ("tag",tagId ?? 0),("type",type ?? ""),("offset",paginated ? (current-1)*size : 0),("size",paginated ? size : 100)];
        var rows = await db.Query($"""
            SELECT {Projection} {Joins} {Filter}
            ORDER BY CASE WHEN @q<>'' AND REPLACE(REPLACE(c.Title,N'ي',N'ی'),N'ك',N'ک') LIKE @pattern ESCAPE '~'
                THEN 0 ELSE 1 END,c.PublishedAt DESC,c.Id DESC
            OFFSET @offset ROWS FETCH NEXT @size ROWS ONLY
            """,parameters);
        await Decorate(db,rows,false);
        if (!paginated) return Results.Ok(rows);
        var counts = await db.Query($"SELECT COUNT(*) AS Total FROM dbo.PublicContents c {Filter}",parameters);
        var total = Convert.ToInt32(counts[0]["total"]);
        return Results.Ok(new {items=rows,total,page=current,pageSize=size,totalPages=(int)Math.Ceiling(total/(double)size)});
    }

    static async Task<IResult> Detail(string predicate, object value, Db db)
    {
        var rows = await db.Query($"SELECT {Projection},c.Body {Joins} WHERE {predicate}",("value",value));
        if (rows.Count==0) return Results.NotFound();
        await Decorate(db,rows,true);
        return Results.Ok(rows[0]);
    }

    static async Task<IResult> Related(string slug, Db db)
    {
        var source = await db.Query("SELECT Id FROM dbo.PublicContents WHERE Slug=@slug",("slug",slug));
        if (source.Count==0) return Results.NotFound();
        var rows = await db.Query($"""
            SELECT TOP (3) {Projection} {Joins}
            WHERE c.Id<>@id AND c.ContentType='article'
            ORDER BY (
                SELECT COUNT(*) FROM dbo.ContentCategories a
                JOIN dbo.ContentCategories b ON a.CategoryId=b.CategoryId AND b.ContentId=@id WHERE a.ContentId=c.Id
            ) + (
                SELECT COUNT(*) FROM dbo.ContentTags a
                JOIN dbo.ContentTags b ON a.TagId=b.TagId AND b.ContentId=@id WHERE a.ContentId=c.Id
            ) DESC,c.PublishedAt DESC,c.Id DESC
            """,("id",source[0]["id"]!));
        await Decorate(db,rows,false);
        return Results.Ok(rows);
    }

    static async Task Decorate(Db db, List<Dictionary<string,object?>> rows, bool detail)
    {
        if (rows.Count==0) return;
        var ids=string.Join(',',rows.Select(row=>Convert.ToInt64(row["id"])));
        var categories=await db.Query("""
            SELECT cc.ContentId,cat.Id,cat.Name,cat.Slug FROM dbo.ContentCategories cc
            JOIN dbo.Categories cat ON cat.Id=cc.CategoryId
            WHERE cc.ContentId IN (SELECT CONVERT(BIGINT,value) FROM STRING_SPLIT(@ids,','))
            ORDER BY cat.Name,cat.Id
            """,("ids",ids));
        var tags=await db.Query("""
            SELECT ct.ContentId,t.Id,t.Name FROM dbo.ContentTags ct JOIN dbo.Tags t ON t.Id=ct.TagId
            WHERE ct.ContentId IN (SELECT CONVERT(BIGINT,value) FROM STRING_SPLIT(@ids,','))
            ORDER BY t.Name,t.Id
            """,("ids",ids));
        foreach (var row in rows)
        {
            var text=(string)row["bodyText"]!;
            var count=Words().Matches(text).Count;
            row["wordCount"]=count;
            row["readingMinutes"]=Math.Max(1,(int)Math.Ceiling(count/200d));
            row["excerpt"]=text.Length > 220 ? text[..220] + "…" : text;
            if (!detail) row.Remove("bodyText");
            if (row["coverImageId"] is object cover)
                row["coverImage"]=new {id=cover,url=$"/api/media/{cover}",thumbnailUrl=$"/api/media/{cover}?size=thumb",
                    alt=row["coverAlt"],width=row["coverWidth"],height=row["coverHeight"]};
            else row["coverImage"]=null;
            row.Remove("coverAlt"); row.Remove("coverWidth"); row.Remove("coverHeight");
            var id=Convert.ToInt64(row["id"]);
            var matchingCategories=categories.Where(c=>Convert.ToInt64(c["contentId"])==id).ToArray();
            var matchingTags=tags.Where(t=>Convert.ToInt64(t["contentId"])==id).ToArray();
            row["categoryIds"]=matchingCategories.Select(c=>c["id"]).ToArray();
            row["tagIds"]=matchingTags.Select(t=>t["id"]).ToArray();
            row["categories"]=matchingCategories.Select(c=>new {id=c["id"],name=c["name"],slug=c["slug"]}).ToArray();
            row["tags"]=matchingTags.Select(t=>new {id=t["id"],name=t["name"]}).ToArray();
        }
    }

    [GeneratedRegex(@"\S+")]
    private static partial Regex Words();
}
