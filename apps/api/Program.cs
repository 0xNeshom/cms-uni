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
app.MapGet("/api/contents", (string? q, long? categoryId, string? type, Db db) =>
{
    var term = q?.Trim() ?? "";
    var pattern = "%" + term.Replace("~", "~~").Replace("%", "~%").Replace("_", "~_").Replace("[", "~[") + "%";
    return db.Query("""
        SELECT TOP (100) c.Id,c.Title,c.Slug,LEFT(c.Body,220) AS Excerpt,c.ContentType,c.PublishedAt,u.FullName AS AuthorName
        FROM dbo.PublicContents c JOIN dbo.Users u ON u.Id=c.AuthorId
        WHERE (@q='' OR c.Title LIKE @pattern ESCAPE '~' OR c.Body LIKE @pattern ESCAPE '~')
          AND (@type='' OR c.ContentType=@type)
          AND (@category=0 OR EXISTS(SELECT 1 FROM dbo.ContentCategories cc WHERE cc.ContentId=c.Id AND cc.CategoryId=@category))
        ORDER BY CASE WHEN @q<>'' AND c.Title LIKE @pattern ESCAPE '~' THEN 0 ELSE 1 END,c.PublishedAt DESC,c.Id DESC
        """, ("q", term), ("pattern", pattern), ("category", categoryId ?? 0), ("type", type ?? ""));
});
app.MapGet("/api/contents/{slug}", async (string slug, Db db) =>
{
    var rows = await db.Query("SELECT c.*,u.FullName AS AuthorName FROM dbo.PublicContents c JOIN dbo.Users u ON u.Id=c.AuthorId WHERE c.Slug=@slug", ("slug", slug));
    return rows.Count == 0 ? Results.NotFound() : Results.Ok(await Detail(db, rows[0]));
});

app.MapGet("/api/contents/id/{id:long}", async (long id, Db db) =>
{
    var rows = await db.Query("SELECT c.*,u.FullName AS AuthorName FROM dbo.PublicContents c JOIN dbo.Users u ON u.Id=c.AuthorId WHERE c.Id=@id", ("id", id));
    return rows.Count == 0 ? Results.NotFound() : Results.Ok(await Detail(db, rows[0]));
});

var work = app.MapGroup("/api/workspace").RequireAuthorization();
work.MapGet("/contents", async (HttpContext c, Db db) =>
{
    var access = await Access(db, Id(c));
    return Results.Ok(await db.Query("""
        SELECT c.Id,c.Title,c.Slug,c.Status,c.ContentType,c.CreatedAt,c.UpdatedAt,c.AuthorId,u.FullName AS AuthorName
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
        await using var connection = await db.Open();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
        var affected = await db.ExecOn(connection, transaction, """
            DECLARE @events TABLE(ContentId BIGINT,ContentOwnerId BIGINT,ActorId BIGINT,Title NVARCHAR(255),Action VARCHAR(20));
            UPDATE dbo.Contents SET Status=@status,
                PublishedAt=CASE WHEN @status='published' THEN SYSUTCDATETIME() ELSE PublishedAt END
            OUTPUT inserted.Id,inserted.AuthorId,@user,inserted.Title,@action
            INTO @events(ContentId,ContentOwnerId,ActorId,Title,Action)
            WHERE Id=@id AND (AuthorId=@user OR @any=1) AND Status<>@status;
            INSERT dbo.ActivityLogs(ContentId,ContentOwnerId,ActorId,Title,Action)
            SELECT ContentId,ContentOwnerId,ActorId,Title,Action FROM @events;
            """, ("id", id), ("status", status), ("action", action), ("user", Id(c)),
            ("any", access.Contains("content.edit_any")));
        if (affected == 0)
        {
            var existing = await db.QueryOn(connection, transaction,
                "SELECT Id FROM dbo.Contents WHERE Id=@id AND (AuthorId=@user OR @any=1)",
                ("id", id), ("user", Id(c)), ("any", access.Contains("content.edit_any")));
            if (existing.Count == 0) return Results.NotFound();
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
    (string, object)[] values = [("title", i.Title.Trim()), ("slug", i.Slug!), ("body", i.Body), ("type", i.ContentType), ("user", Id(c))];
    var action = id is null ? "create" : "update";
    if (id is null)
    {
        var rows = await db.QueryOn(conn, tx, "INSERT dbo.Contents(Title,Slug,Body,ContentType,AuthorId) OUTPUT inserted.Id VALUES(@title,@slug,@body,@type,@user)", values);
        id = Convert.ToInt64(rows[0]["id"]);
    }
    else if (await db.ExecOn(conn, tx, """
        UPDATE dbo.Contents SET Title=@title,Slug=@slug,Body=@body,ContentType=@type
        WHERE Id=@id AND (@any=1 OR (AuthorId=@user AND @own=1)) AND (Status<>'published' OR @publish=1)
        """, [.. values, ("id", id.Value), ("any", access.Contains("content.edit_any")),
        ("own", access.Contains("content.edit_own")), ("publish", access.Contains("content.publish"))]) == 0)
        return Results.NotFound();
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
    await tx.CommitAsync();
    return Results.Ok(new { id });
}
record Credentials(string? Email, string? Password, string? FullName);
record ContentInput(string? Title, string? Slug, string? Body, string? ContentType, long[]? CategoryIds, long[]? TagIds);
public partial class Program { }
