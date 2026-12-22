using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton(NpgsqlDataSource.Create(builder.Configuration.GetConnectionString("Cms") ?? throw new InvalidOperationException("Set ConnectionStrings__Cms before starting the API.")));
builder.Services.AddSingleton<Db>();
builder.Services.AddAuthentication("session").AddCookie("session", o =>
{
    o.Cookie.Name = "cms.session"; o.Cookie.HttpOnly = true; o.Cookie.SameSite = SameSiteMode.Lax;
    o.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    o.ExpireTimeSpan = TimeSpan.FromHours(8); o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
    o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
});
builder.Services.AddAuthorization();
builder.Services.AddAntiforgery(o => { o.HeaderName = "X-CSRF-TOKEN"; o.Cookie.Name = "cms.csrf"; o.Cookie.SameSite = SameSiteMode.Lax; });
var app = builder.Build();
if (args.Contains("create-admin"))
{
    var email = Environment.GetEnvironmentVariable("CMS_ADMIN_EMAIL") ?? throw new Exception("Set CMS_ADMIN_EMAIL");
    var password = Environment.GetEnvironmentVariable("CMS_ADMIN_PASSWORD") ?? throw new Exception("Set CMS_ADMIN_PASSWORD");
    if (!ValidEmail(email) || password.Length is < 10 or > 128)
        throw new InvalidOperationException("Provide a valid email and a password of 10–128 characters.");
    var db = app.Services.GetRequiredService<Db>();
    var hash = new PasswordHasher<string>().HashPassword(email, password);
    var created = await db.Exec("""
        WITH u AS (
            INSERT INTO users(full_name,email,password_hash)
            SELECT 'Administrator', @email, @hash FROM roles WHERE name='Admin'
            RETURNING id
        )
        INSERT INTO user_roles(user_id,role_id)
        SELECT u.id,r.id FROM u CROSS JOIN roles r WHERE r.name='Admin'
        """, ("email", email.Trim().ToLowerInvariant()), ("hash", hash));
    if (created != 1) throw new InvalidOperationException("Apply the role seed before creating an administrator.");
    Console.WriteLine("Administrator created."); return;
}
app.Use(async (ctx, next) =>
{
    try { await next(); }
    catch (PostgresException e) when (e.SqlState is "23505" or "23503" or "23514" or "22001") { ctx.Response.StatusCode = 400; await ctx.Response.WriteAsJsonAsync(new { error = "The values conflict with an existing record or database rule." }); }
    catch (AntiforgeryValidationException) { ctx.Response.StatusCode = 400; await ctx.Response.WriteAsJsonAsync(new { error = "Refresh the page and try again." }); }
});
app.UseAuthentication(); app.UseAuthorization();
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Path.StartsWithSegments("/api") && !HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method))
        await ctx.RequestServices.GetRequiredService<IAntiforgery>().ValidateRequestAsync(ctx);
    await next();
});
app.MapGet("/api/health", () => new { status = "ok" });
app.MapGet("/api/auth/csrf", (HttpContext c, IAntiforgery a) => new { token = a.GetAndStoreTokens(c).RequestToken });
app.MapGet("/api/auth/me", async (HttpContext c, Db db) =>
{
    if (!c.User.Identity!.IsAuthenticated) return Results.Unauthorized();
    return Results.Ok(await UserInfo(db, Id(c)));
});
app.MapPost("/api/auth/register", async (Credentials input, HttpContext c, Db db) =>
{
    if (string.IsNullOrWhiteSpace(input.FullName) || input.FullName.Length > 150 || !ValidEmail(input.Email) || string.IsNullOrEmpty(input.Password) || input.Password.Length < 10 || input.Password.Length > 128) return Results.BadRequest(new { error = "Enter your name, a valid email, and a password of 10–128 characters." });
    var email = input.Email.Trim().ToLowerInvariant();
    var hash = new PasswordHasher<string>().HashPassword(email, input.Password);
    var rows = await db.Query("WITH u AS (INSERT INTO users(full_name,email,password_hash) VALUES (@name,@email,@hash) RETURNING id), ur AS (INSERT INTO user_roles(user_id,role_id) SELECT u.id,r.id FROM u CROSS JOIN roles r WHERE r.name='Author') SELECT id FROM u", ("name", input.FullName.Trim()), ("email", email), ("hash", hash));
    await SignIn(c, Convert.ToInt64(rows[0]["id"]), new[] { "Author" }); return Results.Ok(await UserInfo(db, Id(c)));
});
app.MapPost("/api/auth/login", async (Credentials input, HttpContext c, Db db) =>
{
    if (!ValidEmail(input.Email) || string.IsNullOrEmpty(input.Password)) return Results.Json(new { error = "Email or password is incorrect." }, statusCode: 401);
    var users = await db.Query("SELECT id,password_hash FROM users WHERE lower(email)=lower(@email) AND is_active", ("email", input.Email.Trim()));
    if (users.Count == 0 || new PasswordHasher<string>().VerifyHashedPassword(input.Email, (string)users[0]["passwordHash"]!, input.Password) == PasswordVerificationResult.Failed) return Results.Json(new { error = "Email or password is incorrect." }, statusCode: 401);
    var id = Convert.ToInt64(users[0]["id"]); var roles = await Roles(db, id); await SignIn(c, id, roles); return Results.Ok(await UserInfo(db, id));
});
app.MapPost("/api/auth/logout", async (HttpContext c) => { await c.SignOutAsync("session"); return Results.NoContent(); });
app.MapGet("/api/categories", (Db db) => db.Query("SELECT id,name,slug,description FROM categories ORDER BY name"));
app.MapGet("/api/contents", async (string? q, long? categoryId, Db db) => await db.Query("SELECT c.id,c.title,c.slug,left(c.body,220) AS excerpt,c.content_type,c.published_at,u.full_name AS author_name FROM contents c JOIN users u ON u.id=c.author_id WHERE c.status='published' AND (@q='' OR c.search_vector @@ websearch_to_tsquery('simple',@q)) AND (@category=0 OR EXISTS(SELECT 1 FROM content_categories cc WHERE cc.content_id=c.id AND cc.category_id=@category)) ORDER BY c.published_at DESC,c.id DESC LIMIT 100", ("q", q?.Trim() ?? ""), ("category", categoryId ?? 0)));
app.MapGet("/api/contents/{slug}", async (string slug, Db db) => { var rows = await db.Query("SELECT c.*,u.full_name AS author_name FROM contents c JOIN users u ON u.id=c.author_id WHERE c.slug=@slug AND c.status='published'", ("slug", slug)); return rows.Count == 0 ? Results.NotFound() : Results.Ok(await Detail(db, rows[0])); });
var work = app.MapGroup("/api/workspace").RequireAuthorization();
work.AddEndpointFilter(async (context, next) =>
{
    var c = context.HttpContext; var db = c.RequestServices.GetRequiredService<Db>();
    var user = await db.Query("SELECT id FROM users WHERE id=@id AND is_active", ("id", Id(c)));
    return user.Count == 0 ? Results.Unauthorized() : await next(context);
});
work.MapGet("/contents", async (HttpContext c, Db db) => await db.Query("SELECT id,title,slug,status,content_type,created_at,updated_at FROM contents WHERE author_id=@id OR @admin ORDER BY updated_at DESC", ("id", Id(c)), ("admin", await Admin(db, c))));
work.MapGet("/contents/{id:long}", async (long id, HttpContext c, Db db) => { var rows = await db.Query("SELECT * FROM contents WHERE id=@id AND (author_id=@user OR @admin)", ("id", id), ("user", Id(c)), ("admin", await Admin(db, c))); return rows.Count == 0 ? Results.NotFound() : Results.Ok(await Detail(db, rows[0])); });
work.MapPost("/contents", async (ContentInput input, HttpContext c, Db db) => await Save(input, null, c, db));
work.MapPut("/contents/{id:long}", async (long id, ContentInput input, HttpContext c, Db db) => await Save(input, id, c, db));
work.MapDelete("/contents/{id:long}", async (long id, HttpContext c, Db db) =>
{
    var n = await db.Exec("DELETE FROM contents WHERE id=@id AND ((author_id=@user AND status='draft') OR @admin)", ("id", id), ("user", Id(c)), ("admin", await Admin(db, c))); return n == 0 ? Results.NotFound() : Results.NoContent();
});
foreach (var action in new[] { "publish", "unpublish" }) work.MapPost("/contents/{id:long}/" + action, async (long id, HttpContext c, Db db) =>
{
    if (!await Admin(db, c)) return Results.Forbid();
    var n = await db.Exec("UPDATE contents SET status=@status,published_at=CASE WHEN @status='published' THEN now() ELSE published_at END WHERE id=@id", ("id", id), ("status", action == "publish" ? "published" : "unpublished")); return n == 0 ? Results.NotFound() : Results.NoContent();
});
var admin = app.MapGroup("/api/admin").RequireAuthorization();
admin.AddEndpointFilter(async (context, next) => await Admin(context.HttpContext.RequestServices.GetRequiredService<Db>(), context.HttpContext) ? await next(context) : Results.Forbid());
admin.MapGet("/users", async (Db db) => await db.Query("SELECT u.id,u.full_name,u.email,coalesce(array_agg(r.name) FILTER(WHERE r.id IS NOT NULL),'{}') AS roles FROM users u LEFT JOIN user_roles ur ON ur.user_id=u.id LEFT JOIN roles r ON r.id=ur.role_id GROUP BY u.id ORDER BY u.id"));
admin.MapPut("/users/{id:long}/roles", async (long id, RoleInput input, HttpContext c, Db db) =>
{
    if (input.Roles is null || input.Roles.Length == 0 || input.Roles.Any(x => x is not ("Admin" or "Author"))) return Results.BadRequest(new { error = "Choose Admin or Author." });
    if (id == Id(c) && !input.Roles.Contains("Admin")) return Results.BadRequest(new { error = "You cannot remove your own administrator role." });
    await using var conn = await db.Source.OpenConnectionAsync(); await using var tx = await conn.BeginTransactionAsync();
    await db.ExecOn(conn, tx, "DELETE FROM user_roles WHERE user_id=@id", ("id", id));
    await db.ExecOn(conn, tx, "INSERT INTO user_roles(user_id,role_id) SELECT @id,id FROM roles WHERE name=ANY(@roles)", ("id", id), ("roles", input.Roles.Distinct().ToArray())); await tx.CommitAsync(); return Results.NoContent();
});
admin.MapPost("/categories", async (CategoryInput input, Db db) => { if (!ValidCategory(input)) return Results.BadRequest(new { error = "Name and URL slug are required." }); return Results.Ok((await db.Query("INSERT INTO categories(name,slug,description) VALUES(@name,@slug,@description) RETURNING id", ("name", input.Name.Trim()), ("slug", input.Slug), ("description", input.Description ?? "")))[0]); });
admin.MapPut("/categories/{id:long}", async (long id, CategoryInput input, Db db) => { if (!ValidCategory(input)) return Results.BadRequest(new { error = "Name and URL slug are required." }); return await db.Exec("UPDATE categories SET name=@name,slug=@slug,description=@description WHERE id=@id", ("id", id), ("name", input.Name.Trim()), ("slug", input.Slug), ("description", input.Description ?? "")) == 0 ? Results.NotFound() : Results.NoContent(); });
admin.MapDelete("/categories/{id:long}", async (long id, Db db) => await db.Exec("DELETE FROM categories WHERE id=@id", ("id", id)) == 0 ? Results.NotFound() : Results.NoContent());
app.Run();

static long Id(HttpContext c) => long.Parse(c.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
static bool ValidEmail(string s) => !string.IsNullOrWhiteSpace(s) && s.Length <= 255 && System.Net.Mail.MailAddress.TryCreate(s, out _);
static bool ValidCategory(CategoryInput i) => !string.IsNullOrWhiteSpace(i.Name) && i.Name.Length <= 100 && ValidSlug(i.Slug);
static bool ValidSlug(string s) => s is not null && s.Length is > 0 and <= 150 && System.Text.RegularExpressions.Regex.IsMatch(s, "^[a-z0-9]+(?:-[a-z0-9]+)*$");
static async Task<string[]> Roles(Db db, long id) => (await db.Query("SELECT r.name FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=@id", ("id", id))).Select(x => (string)x["name"]!).ToArray();
static async Task<bool> Admin(Db db, HttpContext c) => c.User.Identity?.IsAuthenticated == true && (await db.Query("SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.id=@id AND u.is_active AND r.name='Admin'", ("id", Id(c)))).Count > 0;
static async Task<object?> UserInfo(Db db, long id) { var rows = await db.Query("SELECT id,full_name,email FROM users WHERE id=@id AND is_active", ("id", id)); if (rows.Count == 0) return null; rows[0]["roles"] = await Roles(db, id); return rows[0]; }
static async Task SignIn(HttpContext c, long id, string[] roles) { var claims = new List<Claim> { new(ClaimTypes.NameIdentifier, id.ToString()) }; claims.AddRange(roles.Select(r => new Claim(ClaimTypes.Role, r))); var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "session")); await c.SignInAsync("session", principal); c.User = principal; }
static async Task<Dictionary<string, object?>> Detail(Db db, Dictionary<string, object?> row) { row.Remove("searchVector"); row["categoryIds"] = (await db.Query("SELECT category_id FROM content_categories WHERE content_id=@id", ("id", row["id"]!))).Select(x => x["categoryId"]).ToArray(); return row; }
static async Task<IResult> Save(ContentInput i, long? id, HttpContext c, Db db)
{
    if (string.IsNullOrWhiteSpace(i.Title) || i.Title.Length > 255 || !ValidSlug(i.Slug) || i.ContentType is not ("article" or "page") || i.Body is null || i.Body.Length > 200000 || i.CategoryIds is null) return Results.BadRequest(new { error = "Enter a title, a lowercase URL slug, and a valid content type." });
    await using var conn = await db.Source.OpenConnectionAsync(); await using var tx = await conn.BeginTransactionAsync();
    long contentId;
    if (id is null) { var rows = await db.QueryOn(conn, tx, "INSERT INTO contents(title,slug,body,content_type,status,author_id) VALUES(@title,@slug,@body,@type,'draft',@user) RETURNING id", ("title", i.Title.Trim()), ("slug", i.Slug), ("body", i.Body), ("type", i.ContentType), ("user", Id(c))); contentId = Convert.ToInt64(rows[0]["id"]); }
    else { var rows = await db.QueryOn(conn, tx, "UPDATE contents SET title=@title,slug=@slug,body=@body,content_type=@type WHERE id=@id AND ((author_id=@user AND status='draft') OR @admin) RETURNING id", ("title", i.Title.Trim()), ("slug", i.Slug), ("body", i.Body), ("type", i.ContentType), ("user", Id(c)), ("admin", await Admin(db, c)), ("id", id.Value)); if (rows.Count == 0) return Results.NotFound(); contentId = id.Value; }
    await db.ExecOn(conn, tx, "DELETE FROM content_categories WHERE content_id=@id", ("id", contentId));
    foreach (var category in i.CategoryIds.Distinct()) await db.ExecOn(conn, tx, "INSERT INTO content_categories(content_id,category_id) VALUES(@id,@category)", ("id", contentId), ("category", category));
    await tx.CommitAsync(); return Results.Ok(new { id = contentId });
}
record Credentials(string Email, string Password, string? FullName);
record ContentInput(string Title, string Slug, string Body, string ContentType, long[] CategoryIds);
record CategoryInput(string Name, string Slug, string? Description);
record RoleInput(string[] Roles);
public partial class Program { }
