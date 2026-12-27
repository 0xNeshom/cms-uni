using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using static Accounts;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton(new Db(builder.Configuration.GetConnectionString("Cms")
    ?? throw new InvalidOperationException("Set ConnectionStrings__Cms.")));
var securePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
builder.Services.AddAuthentication("session").AddCookie("session", o =>
{
    o.Cookie.Name = "cms.session";
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Lax;
    o.Cookie.SecurePolicy = securePolicy;
    o.ExpireTimeSpan = TimeSpan.FromHours(8);
    o.Events.OnValidatePrincipal = async context =>
    {
        var id = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        var db = context.HttpContext.RequestServices.GetRequiredService<Db>();
        if (!long.TryParse(id, out var userId) ||
            (await db.Query("SELECT Id FROM dbo.Users WHERE Id=@id AND IsActive=1", ("id", userId))).Count == 0)
            context.RejectPrincipal();
    };
    o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
    o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
});
builder.Services.AddAuthorization();
builder.Services.AddAntiforgery(o =>
{
    o.HeaderName = "X-CSRF-TOKEN";
    o.Cookie.Name = "cms.csrf";
    o.Cookie.SameSite = SameSiteMode.Lax;
    o.Cookie.SecurePolicy = securePolicy;
});
var app = builder.Build();
if (args.Contains("create-admin"))
{
    var input = new Credentials(Environment.GetEnvironmentVariable("CMS_ADMIN_EMAIL"),
        Environment.GetEnvironmentVariable("CMS_ADMIN_PASSWORD"), "Administrator");
    if (!ValidAccount(input) || !ValidPassword(input.Password))
        throw new InvalidOperationException("Provide a valid email and a password of 10–128 characters.");
    await CreateUser(app.Services.GetRequiredService<Db>(), input, "Admin");
    Console.WriteLine("Administrator created.");
    return;
}
app.Use(async (ctx, next) =>
{
    try { await next(); }
    catch (SqlException e) when (e.Number is 2601 or 2627 or 547 or 2628 or 8152)
    {
        ctx.Response.StatusCode = 400;
        await ctx.Response.WriteAsJsonAsync(new { error = "The values conflict with an existing record or database rule." });
    }
    catch (AntiforgeryValidationException)
    {
        ctx.Response.StatusCode = 400;
        await ctx.Response.WriteAsJsonAsync(new { error = "Refresh the page and try again." });
    }
});
app.UseAuthentication();
app.UseAuthorization();
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Path.StartsWithSegments("/api") && !HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method))
        await ctx.RequestServices.GetRequiredService<IAntiforgery>().ValidateRequestAsync(ctx);
    await next();
});
app.MapGet("/api/health", async (Db db) =>
{
    await db.Query("SELECT TOP (1) Id FROM dbo.Roles");
    return new { status = "ok" };
});
app.MapGet("/api/auth/csrf", (HttpContext c, IAntiforgery a) => new { token = a.GetAndStoreTokens(c).RequestToken });
app.MapGet("/api/auth/me", async (HttpContext c, Db db) =>
{
    var user = await UserInfo(db, Id(c));
    return user is null ? Results.Unauthorized() : Results.Ok(user);
}).RequireAuthorization();
app.MapPost("/api/auth/register", async (Credentials input, HttpContext c, Db db) =>
{
    if (!ValidAccount(input) || !ValidPassword(input.Password)) return InvalidAccount();
    var id = await CreateUser(db, input, "Author");
    await SignIn(c, id);
    return Results.Ok(await UserInfo(db, id));
});
app.MapPost("/api/auth/login", async (Credentials input, HttpContext c, Db db) =>
{
    var invalid = Results.Json(new { error = "Email or password is incorrect." }, statusCode: 401);
    if (!ValidEmail(input.Email) || string.IsNullOrEmpty(input.Password) || input.Password.Length > 128) return invalid;
    var email = NormalizeEmail(input.Email!);
    var users = await db.Query("SELECT Id, PasswordHash FROM dbo.Users WHERE Email=@email AND IsActive=1", ("email", email));
    if (users.Count == 0 || new PasswordHasher<string>().VerifyHashedPassword(email, (string)users[0]["passwordHash"]!, input.Password) == PasswordVerificationResult.Failed) return invalid;
    var id = Convert.ToInt64(users[0]["id"]);
    await SignIn(c, id);
    return Results.Ok(await UserInfo(db, id));
});
app.MapPost("/api/auth/logout", async (HttpContext c) => { await c.SignOutAsync("session"); return Results.NoContent(); });
app.MapGet("/api/categories", (Db db) => db.Query("SELECT Id,Name,Slug,Description FROM dbo.Categories ORDER BY Name"));
app.MapGet("/api/tags", (Db db) => db.Query("SELECT Id,Name FROM dbo.Tags ORDER BY Name"));
PublicEndpoints.Map(app);

var work = app.MapGroup("/api/workspace").RequireAuthorization();
work.MapGet("/slugs/available", async (string? slug, long? excludeId, HttpContext c, Db db) =>
{
    if (!ValidSlug(slug)) return Results.BadRequest(new {error="Enter a valid URL slug."});
    if (excludeId is long existingId && !await DraftEndpoints.CanEdit(db,Id(c),existingId))
        return Results.NotFound();
    var access = await Access(db,Id(c));
    if (!access.Overlaps(["content.create","content.edit_own","content.edit_any"])) return Results.Forbid();
    var rows = await db.Query("SELECT TOP (1) Id FROM dbo.Contents WHERE Slug=@slug AND (@exclude=0 OR Id<>@exclude)",
        ("slug",slug!),("exclude",excludeId ?? 0));
    return Results.Ok(new {available=rows.Count==0});
});
work.MapGet("/contents", async (HttpContext c, Db db) =>
{
    var access = await Access(db, Id(c));
    return Results.Ok(await db.Query("""
        SELECT c.Id,c.Title,c.Slug,c.Status,c.ContentType,c.CreatedAt,c.UpdatedAt,c.AuthorId,c.BodyFormat,c.CoverImageId,c.RowVersion,u.FullName AS AuthorName
        FROM dbo.Contents c JOIN dbo.Users u ON u.Id=c.AuthorId
        WHERE @any=1 OR (c.AuthorId=@user AND @own=1) ORDER BY c.UpdatedAt DESC,c.Id DESC
        """, ("user", Id(c)), ("any", CanViewAny(access)), ("own", CanViewOwn(access))));
});
work.MapGet("/contents/{id:long}", async (long id, HttpContext c, Db db) =>
{
    var access = await Access(db, Id(c));
    var rows = await db.Query("SELECT * FROM dbo.Contents WHERE Id=@id AND (@any=1 OR (AuthorId=@user AND @own=1))",
        ("id", id), ("user", Id(c)), ("any", CanViewAny(access)), ("own", CanViewOwn(access)));
    return rows.Count == 0 ? Results.NotFound() : Results.Ok(await Detail(db, rows[0]));
});
work.MapPost("/contents", (ContentInput input, HttpContext c, Db db) => Save(input, null, c, db));
work.MapPut("/contents/{id:long}", (long id, ContentInput input, HttpContext c, Db db) => Save(input, id, c, db));
work.MapDelete("/contents/{id:long}", async (long id, HttpContext c, Db db) =>
{
    var access = await Access(db, Id(c));
    await using var connection = await db.Open();
    await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
    var affected = await db.ExecOn(connection, transaction, """
        DECLARE @events TABLE(ContentId BIGINT,ContentOwnerId BIGINT,ActorId BIGINT,Title NVARCHAR(255),Action VARCHAR(20));
        DELETE FROM dbo.Contents
        OUTPUT deleted.Id,deleted.AuthorId,@user,deleted.Title,'delete'
        INTO @events(ContentId,ContentOwnerId,ActorId,Title,Action)
        WHERE Id=@id AND (@any=1 OR (AuthorId=@user AND @own=1));
        INSERT dbo.ActivityLogs(ContentId,ContentOwnerId,ActorId,Title,Action)
        SELECT ContentId,ContentOwnerId,ActorId,Title,Action FROM @events;
        """, ("id", id), ("user", Id(c)), ("own", access.Contains("content.delete_own")),
        ("any", access.Contains("content.delete_any")));
    await transaction.CommitAsync();
    return affected == 0 ? Results.NotFound() : Results.NoContent();
});
foreach (var action in new[] { "publish", "unpublish" })
{
    work.MapPost("/contents/{id:long}/" + action, async (long id, HttpContext c, Db db) =>
    {
        var access = await Access(db, Id(c));
        if (!access.Contains("content.publish")) return Results.Forbid();
        var status = action == "publish" ? "published" : "unpublished";
        if (action == "publish")
        {
            var readable = await db.Query("SELECT CASE WHEN BodyFormat='plain' THEN Body ELSE BodyText END AS BodyText FROM dbo.Contents WHERE Id=@id AND (AuthorId=@user OR @any=1)",
                ("id",id),("user",Id(c)),("any",access.Contains("content.edit_any")));
            if (readable.Count > 0 && string.IsNullOrWhiteSpace((string)readable[0]["bodyText"]!))
                return Results.BadRequest(new {error="Published content needs readable text."});
        }
        await using var connection = await db.Open();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
        var affected = await db.ExecOn(connection, transaction, """
            DECLARE @events TABLE(ContentId BIGINT,ContentOwnerId BIGINT,ActorId BIGINT,Title NVARCHAR(255),Action VARCHAR(20));
            UPDATE dbo.Contents SET Status=@status,
                PublishedAt=CASE WHEN @status='published' THEN SYSUTCDATETIME() ELSE PublishedAt END
            OUTPUT inserted.Id,inserted.AuthorId,@user,inserted.Title,@action
            INTO @events(ContentId,ContentOwnerId,ActorId,Title,Action)
            WHERE Id=@id AND (AuthorId=@user OR @any=1) AND Status<>@status AND (@action<>'publish' OR LEN(LTRIM(RTRIM(CASE WHEN BodyFormat='plain' THEN Body ELSE BodyText END)))>0);
            INSERT dbo.ActivityLogs(ContentId,ContentOwnerId,ActorId,Title,Action)
            SELECT ContentId,ContentOwnerId,ActorId,Title,Action FROM @events;
            """, ("id", id), ("status", status), ("action", action), ("user", Id(c)),
            ("any", access.Contains("content.edit_any")));
        if (affected == 0)
        {
            var existing = await db.QueryOn(connection, transaction,
                "SELECT Id,CASE WHEN BodyFormat='plain' THEN Body ELSE BodyText END AS BodyText FROM dbo.Contents WHERE Id=@id AND (AuthorId=@user OR @any=1)",
                ("id", id), ("user", Id(c)), ("any", access.Contains("content.edit_any")));
            if (existing.Count == 0) return Results.NotFound();
            if (action == "publish" && string.IsNullOrWhiteSpace((string)existing[0]["bodyText"]!))
                return Results.BadRequest(new {error="Published content needs readable text."});
        }
        await transaction.CommitAsync();
        return Results.NoContent();
    });
}

var admin = app.MapGroup("/api/admin").RequireAuthorization();
admin.AddEndpointFilter(async (ctx, next) =>
{
    var access = await Access(ctx.HttpContext.RequestServices.GetRequiredService<Db>(), Id(ctx.HttpContext));
    var section = ctx.HttpContext.Request.Path.Value!.Split('/')[3];
    var required = section switch
    {
        "categories" => "category.manage",
        "tags" => "tag.manage",
        "users" => "user.manage",
        _ => "role.manage"
    };
    return access.Contains(required) ? await next(ctx) : Results.Forbid();
});
AdminEndpoints.Map(admin);
DashboardEndpoints.Map(app);
DraftEndpoints.Map(app);
MediaEndpoints.Map(app);
app.Run();

static long Id(HttpContext c) => long.Parse(c.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
static bool CanViewAny(HashSet<string> access) => access.Contains("content.edit_any") || access.Contains("content.delete_any");
static bool CanViewOwn(HashSet<string> access) => access.Overlaps(["content.view_own", "content.edit_own", "content.delete_own", "content.publish"]);
static async Task<object?> UserInfo(Db db, long id)
{
    var rows = await db.Query("SELECT Id,FullName,Email FROM dbo.Users WHERE Id=@id AND IsActive=1", ("id", id));
    if (rows.Count == 0) return null;
    rows[0]["roles"] = await AdminEndpoints.RolesFor(db, id);
    rows[0]["permissions"] = await Access(db, id);
    return rows[0];
}
static Task SignIn(HttpContext c, long id)
{
    var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString())], "session"));
    return c.SignInAsync("session", principal);
}
static async Task<Dictionary<string, object?>> Detail(Db db, Dictionary<string, object?> row)
{
    var id = ("id", row["id"]!);
    row["categoryIds"] = (await db.Query("SELECT CategoryId FROM dbo.ContentCategories WHERE ContentId=@id", id)).Select(x => x["categoryId"]).ToArray();
    row["tagIds"] = (await db.Query("SELECT TagId FROM dbo.ContentTags WHERE ContentId=@id", id)).Select(x => x["tagId"]).ToArray();
    return row;
}
static async Task<IResult> Save(ContentInput i, long? id, HttpContext c, Db db)
{
    if (string.IsNullOrWhiteSpace(i.Title) || i.Title.Length > 255 || !ValidSlug(i.Slug) ||
        i.ContentType is not ("article" or "page") || i.Body is null || i.Body.Length > 200000 || i.CategoryIds is null)
        return Results.BadRequest(new { error = "Enter a valid title, slug, body, and content type." });
    var access = await Access(db, Id(c));
    if (id is null && !access.Contains("content.create")) return Results.Forbid();
    await using var conn = await db.Open();
    await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
    var user = Id(c);
    string? draftContentVersion = null;
    if (i.DraftId is Guid draftId)
    {
        var saved = await db.QueryOn(conn, tx, "SELECT ContentId FROM dbo.SavedDrafts WITH(UPDLOCK,HOLDLOCK) WHERE OwnerId=@user AND DraftId=@draft", ("user",user),("draft",draftId));
        if (saved.Count > 0)
        {
            var savedId=Convert.ToInt64(saved[0]["contentId"]);
            if (!await DraftEndpoints.CanEdit(db,user,savedId)) return Results.NotFound();
            var savedVersion=(await db.QueryOn(conn,tx,"SELECT RowVersion FROM dbo.Contents WHERE Id=@id",("id",savedId)))[0]["rowVersion"];
            return Results.Ok(new {id=savedId,rowVersion=savedVersion});
        }
        var draft = await db.QueryOn(conn, tx, "SELECT ContentId,RowVersion,ContentRowVersion FROM dbo.ContentDrafts WITH(UPDLOCK,HOLDLOCK) WHERE OwnerId=@user AND Id=@draft",("user",user),("draft",draftId));
        if (draft.Count == 0 && i.DraftRowVersion is not null)
            return Results.Conflict(new {error="This draft was changed in another tab."});
        if (draft.Count == 1 && draft[0]["contentRowVersion"] is byte[] baseline)
            draftContentVersion = Convert.ToBase64String(baseline);
        if (draft.Count > 0 && (i.DraftRowVersion != Convert.ToBase64String((byte[])draft[0]["rowVersion"]!) ||
            (draft[0]["contentId"] is null ? null : (long?)Convert.ToInt64(draft[0]["contentId"])) != id))
            return Results.Conflict(new {error="This draft was changed in another tab."});
    }
    Dictionary<string,object?>? existing = null;
    if (id is long existingId)
    {
        var rows = await db.QueryOn(conn, tx, "SELECT * FROM dbo.Contents WITH(UPDLOCK,HOLDLOCK) WHERE Id=@id",("id",existingId));
        if (rows.Count==0) return Results.NotFound();
        existing=rows[0];
        if (!access.Contains("content.edit_any") && !(Convert.ToInt64(existing["authorId"])==user && access.Contains("content.edit_own"))) return Results.NotFound();
        if ((string)existing["status"]! == "published" && !access.Contains("content.publish")) return Results.NotFound();
        var expectedVersion = draftContentVersion ?? i.RowVersion;
        if (expectedVersion is not null && expectedVersion!=Convert.ToBase64String((byte[])existing["rowVersion"]!)) return Results.Conflict(new {error="This content was changed in another tab."});
    }
    var format=i.BodyFormat ?? (string?)existing?["bodyFormat"] ?? "plain";
    if (format is not ("plain" or "html")) return Results.BadRequest();
    var prepared=RichContent.Prepare(i.Body!,format);
    if ((string?)existing?["status"] == "published" && string.IsNullOrWhiteSpace(prepared.Text))
        return Results.BadRequest(new {error="Published content needs readable text."});
    var cover=i.BodyFormat is null && i.CoverImageId is null ? (existing?["coverImageId"] as long?) : i.CoverImageId;
    var media=prepared.MediaIds.Concat(cover is long coverId ? new[]{coverId} : Array.Empty<long>()).Distinct().ToArray();
    foreach(var mediaId in media)
        if (!await MediaEndpoints.CanAttachAsync(db,conn,tx,user,id,mediaId)) return Results.BadRequest(new {error="This media cannot be attached."});
    (string, object)[] values = [("title", i.Title!.Trim()), ("slug", i.Slug!), ("body", prepared.Body),("text",prepared.Text),("format",format),("cover",(object?)cover ?? DBNull.Value), ("type", i.ContentType!), ("user", user)];
    var action = id is null ? "create" : "update";
    if (id is null)
    {
        var rows=await db.QueryOn(conn,tx,"INSERT dbo.Contents(Title,Slug,Body,BodyText,BodyFormat,CoverImageId,ContentType,AuthorId) OUTPUT inserted.Id VALUES(@title,@slug,@body,@text,@format,@cover,@type,@user)",values);
        id=Convert.ToInt64(rows[0]["id"]);
    }
    else
        await db.ExecOn(conn,tx,"UPDATE dbo.Contents SET Title=@title,Slug=@slug,Body=@body,BodyText=@text,BodyFormat=@format,CoverImageId=@cover,ContentType=@type WHERE Id=@id",[..values,("id",id.Value)]);
    await db.ExecOn(conn,tx,"DELETE dbo.ContentMedia WHERE ContentId=@id",("id",id.Value));
    foreach(var mediaId in media)
        await db.ExecOn(conn,tx,"INSERT dbo.ContentMedia(ContentId,MediaId) VALUES(@id,@media)",("id",id.Value),("media",mediaId));
    await db.ExecOn(conn, tx, "DELETE FROM dbo.ContentCategories WHERE ContentId=@id", ("id", id.Value));
    foreach (var category in i.CategoryIds.Distinct())
        await db.ExecOn(conn, tx, "INSERT dbo.ContentCategories(ContentId,CategoryId) VALUES(@id,@category)", ("id", id.Value), ("category", category));
    if (i.TagIds is not null)
    {
        await db.ExecOn(conn, tx, "DELETE FROM dbo.ContentTags WHERE ContentId=@id", ("id", id.Value));
        foreach (var tag in i.TagIds.Distinct())
            await db.ExecOn(conn, tx, "INSERT dbo.ContentTags(ContentId,TagId) VALUES(@id,@tag)", ("id", id.Value), ("tag", tag));
    }
    await db.ExecOn(conn, tx, """
        INSERT dbo.ActivityLogs(ContentId,ContentOwnerId,ActorId,Title,Action)
        SELECT Id,AuthorId,@actor,Title,@action FROM dbo.Contents WHERE Id=@id
        """, ("id", id.Value), ("actor", Id(c)), ("action", action));
    if(i.DraftId is Guid completedDraft)
    {
        await db.ExecOn(conn,tx,"DELETE dbo.ContentDrafts WHERE OwnerId=@user AND Id=@draft",("user",user),("draft",completedDraft));
        await db.ExecOn(conn,tx,"INSERT dbo.SavedDrafts(OwnerId,DraftId,ContentId) VALUES(@user,@draft,@id)",("user",user),("draft",completedDraft),("id",id.Value));
    }
    var version=(await db.QueryOn(conn,tx,"SELECT RowVersion FROM dbo.Contents WHERE Id=@id",("id",id.Value)))[0]["rowVersion"];
    await tx.CommitAsync();
    return Results.Ok(new { id, rowVersion=version });
}
record Credentials(string? Email, string? Password, string? FullName);
record ContentInput(string? Title, string? Slug, string? Body, string? ContentType, long[]? CategoryIds, long[]? TagIds, string? BodyFormat = null, long? CoverImageId = null, string? RowVersion = null, Guid? DraftId = null, string? DraftRowVersion = null);
public partial class Program { }
