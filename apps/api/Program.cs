using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;
using Npgsql;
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
            (await db.Query("SELECT id FROM users WHERE id=@id AND is_active=true", ("id", userId))).Count == 0)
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
    catch (PostgresException e) when (e.SqlState is "23505" or "23503" or "23514" or "22001" or "23502")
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
    await db.Query("SELECT id FROM roles LIMIT 1");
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
    var users = await db.Query("SELECT id, password_hash FROM users WHERE email=@email AND is_active=true", ("email", email));
    if (users.Count == 0 || new PasswordHasher<string>().VerifyHashedPassword(email, (string)users[0]["passwordHash"]!, input.Password) == PasswordVerificationResult.Failed) return invalid;
    var id = Convert.ToInt64(users[0]["id"]);
    await SignIn(c, id);
    return Results.Ok(await UserInfo(db, id));
});
app.MapPost("/api/auth/logout", async (HttpContext c) => { await c.SignOutAsync("session"); return Results.NoContent(); });
app.MapGet("/api/categories", (Db db) => db.Query("SELECT id,name,slug,description FROM categories ORDER BY name"));
app.MapGet("/api/tags", (Db db) => db.Query("SELECT id,name FROM tags ORDER BY name"));
app.MapGet("/api/contents", (string? q, long? categoryId, string? type, Db db) =>
{
    var term = q?.Trim() ?? "";
    var pattern = "%" + term.Replace("~", "~~").Replace("%", "~%").Replace("_", "~_").Replace("[", "~[") + "%";
    return db.Query("""
        SELECT c.id,c.title,c.slug,LEFT(c.body,220) AS excerpt,c.content_type,c.published_at,u.full_name AS author_name
        FROM public_contents c JOIN users u ON u.id=c.author_id
        WHERE (@q='' OR c.title LIKE @pattern ESCAPE '~' OR c.body LIKE @pattern ESCAPE '~')
          AND (@type='' OR c.content_type=@type)
          AND (@category=0 OR EXISTS(SELECT 1 FROM content_categories cc WHERE cc.content_id=c.id AND cc.category_id=@category))
        ORDER BY CASE WHEN @q<>'' AND c.title LIKE @pattern ESCAPE '~' THEN 0 ELSE 1 END,c.published_at DESC,c.id DESC
         LIMIT 100
        """, ("q", term), ("pattern", pattern), ("category", categoryId ?? 0), ("type", type ?? ""));
});
app.MapGet("/api/contents/{slug}", async (string slug, Db db) =>
{
    var rows = await db.Query("SELECT c.*,u.full_name AS author_name FROM public_contents c JOIN users u ON u.id=c.author_id WHERE c.slug=@slug", ("slug", slug));
    return rows.Count == 0 ? Results.NotFound() : Results.Ok(await Detail(db, rows[0]));
});

app.MapGet("/api/contents/id/{id:long}", async (long id, Db db) =>
{
    var rows = await db.Query("SELECT c.*,u.full_name AS author_name FROM public_contents c JOIN users u ON u.id=c.author_id WHERE c.id=@id", ("id", id));
    return rows.Count == 0 ? Results.NotFound() : Results.Ok(await Detail(db, rows[0]));
});

var work = app.MapGroup("/api/workspace").RequireAuthorization();
work.MapGet("/contents", async (HttpContext c, Db db) =>
{
    var access = await Access(db, Id(c));
    return Results.Ok(await db.Query("""
        SELECT c.id,c.title,c.slug,c.status,c.content_type,c.created_at,c.updated_at,c.author_id,u.full_name AS author_name
        FROM contents c JOIN users u ON u.id=c.author_id
        WHERE @any OR (c.author_id=@user AND @own) ORDER BY c.updated_at DESC,c.id DESC
        
        """, ("user", Id(c)), ("any", CanViewAny(access)), ("own", CanViewOwn(access))));
});
work.MapGet("/contents/{id:long}", async (long id, HttpContext c, Db db) =>
{
    var access = await Access(db, Id(c));
    var rows = await db.Query("SELECT * FROM contents WHERE id=@id AND (@any OR (author_id=@user AND @own))",
        ("id", id), ("user", Id(c)), ("any", CanViewAny(access)), ("own", CanViewOwn(access)));
    return rows.Count == 0 ? Results.NotFound() : Results.Ok(await Detail(db, rows[0]));
});
work.MapPost("/contents", (ContentInput input, HttpContext c, Db db) => Save(input, null, c, db));
work.MapPut("/contents/{id:long}", (long id, ContentInput input, HttpContext c, Db db) => Save(input, id, c, db));
work.MapDelete("/contents/{id:long}", async (long id, HttpContext c, Db db) =>
{
    var access = await Access(db, Id(c));
    return await db.Exec("DELETE FROM contents WHERE id=@id AND (@any OR (author_id=@user AND @own))",
        ("id", id), ("user", Id(c)), ("own", access.Contains("content.delete_own")), ("any", access.Contains("content.delete_any"))) == 0
        ? Results.NotFound() : Results.NoContent();
});
foreach (var action in new[] { "publish", "unpublish" })
{
    work.MapPost("/contents/{id:long}/" + action, async (long id, HttpContext c, Db db) =>
    {
        var access = await Access(db, Id(c));
        if (!access.Contains("content.publish")) return Results.Forbid();
        var status = action == "publish" ? "published" : "unpublished";
        return await db.Exec("""
            UPDATE contents SET status=@status, published_at=CASE WHEN @status='published' THEN now() ELSE published_at END
            WHERE id=@id AND (author_id=@user OR @any)
            
        """, ("id", id), ("status", status), ("user", Id(c)), ("any", access.Contains("content.edit_any"))) == 0
            ? Results.NotFound() : Results.NoContent();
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
app.Run();

static long Id(HttpContext c) => long.Parse(c.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
static bool CanViewAny(HashSet<string> access) => access.Contains("content.edit_any") || access.Contains("content.delete_any");
static bool CanViewOwn(HashSet<string> access) => access.Overlaps(["content.view_own", "content.edit_own", "content.delete_own", "content.publish"]);
static async Task<object?> UserInfo(Db db, long id)
{
    var rows = await db.Query("SELECT id,full_name,email FROM users WHERE id=@id AND is_active=true", ("id", id));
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
    row["categoryIds"] = (await db.Query("SELECT category_id FROM content_categories WHERE content_id=@id", id)).Select(x => x["categoryId"]).ToArray();
    row["tagIds"] = (await db.Query("SELECT tag_id FROM content_tags WHERE content_id=@id", id)).Select(x => x["tagId"]).ToArray();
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
    await using var tx = (NpgsqlTransaction)await conn.BeginTransactionAsync();
    (string, object)[] values = [("title", i.Title.Trim()), ("slug", i.Slug!), ("body", i.Body), ("type", i.ContentType), ("user", Id(c))];
    if (id is null)
    {
        var rows = await db.QueryOn(conn, tx, "INSERT INTO contents(title,slug,body,content_type,author_id) VALUES(@title,@slug,@body,@type,@user) RETURNING id", values);
        id = Convert.ToInt64(rows[0]["id"]);
    }
    else if (await db.ExecOn(conn, tx, """
        UPDATE contents SET title=@title,slug=@slug,body=@body,content_type=@type
        WHERE id=@id AND (@any OR (author_id=@user AND @own)) AND (status<>'published' OR @publish)
        
        """, [.. values, ("id", id.Value), ("any", access.Contains("content.edit_any")),
        ("own", access.Contains("content.edit_own")), ("publish", access.Contains("content.publish"))]) == 0)
        return Results.NotFound();
    await db.ExecOn(conn, tx, "DELETE FROM content_categories WHERE content_id=@id", ("id", id.Value));
    foreach (var category in i.CategoryIds.Distinct())
        await db.ExecOn(conn, tx, "INSERT INTO content_categories(content_id,category_id) VALUES(@id,@category)", ("id", id.Value), ("category", category));
    if (i.TagIds is not null)
    {
        await db.ExecOn(conn, tx, "DELETE FROM content_tags WHERE content_id=@id", ("id", id.Value));
        foreach (var tag in i.TagIds.Distinct())
            await db.ExecOn(conn, tx, "INSERT INTO content_tags(content_id,tag_id) VALUES(@id,@tag)", ("id", id.Value), ("tag", tag));
    }
    await tx.CommitAsync();
    return Results.Ok(new { id });
}
record Credentials(string? Email, string? Password, string? FullName);
record ContentInput(string? Title, string? Slug, string? Body, string? ContentType, long[]? CategoryIds, long[]? TagIds);
public partial class Program { }
