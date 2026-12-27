using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using SkiaSharp;
using static Accounts;

public static class MediaEndpoints
{
    const long MaximumBytes = 5 * 1024 * 1024;

    public static void Map(WebApplication app)
    {
        app.MapPost("/api/media", Upload).RequireAuthorization()
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(MaximumBytes + 65536));
        app.MapGet("/api/media/{id:long}", Read);
        app.MapDelete("/api/media/{id:long}", Delete).RequireAuthorization();
    }

    static long UserId(HttpContext context) =>
        long.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

    static string Root(IConfiguration configuration) => Path.GetFullPath(
        configuration["CMS_MEDIA_ROOT"] ?? Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "..", ".fieldnotes-media"));

    static object Description(long id, string alt, int width, int height) => new
    {
        id, alt, width, height, url = $"/api/media/{id}", thumbnailUrl = $"/api/media/{id}?size=thumb"
    };

    static async Task<IResult> Upload(HttpContext context, Db db, IConfiguration configuration)
    {
        var user = UserId(context);
        var access = await Access(db, user);
        if (!access.Overlaps(["content.create", "content.edit_own", "content.edit_any"])) return Results.Forbid();
        if (!context.Request.HasFormContentType) return Invalid("یک فایل تصویر ارسال کنید.");
        if (context.Request.ContentLength > MaximumBytes + 65536) return Invalid("حجم تصویر باید حداکثر ۵ مگابایت باشد.");
        IFormCollection form;
        try
        {
            form = await context.Request.ReadFormAsync(new Microsoft.AspNetCore.Http.Features.FormOptions
            {
                MultipartBodyLengthLimit = MaximumBytes + 65536,
                ValueLengthLimit = 2048,
                ValueCountLimit = 8
            }, context.RequestAborted);
        }
        catch (InvalidDataException) { return Invalid("حجم یا قالب فایل معتبر نیست."); }
        var file = form.Files.GetFile("file");
        var alt = form["alt"].ToString().Trim();
        if (file is null || file.Length is <= 0 or > MaximumBytes || alt.Length > 500)
            return Invalid("تصویر معتبر تا حجم ۵ مگابایت و توضیح حداکثر ۵۰۰ کاراکتر وارد کنید.");
        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, context.RequestAborted);
        buffer.Position = 0;
        try
        {
            using var encodedData = SKData.CreateCopy(buffer.ToArray());
            using var codec = SKCodec.Create(encodedData);
            if (codec is null || codec.EncodedFormat is not (SKEncodedImageFormat.Jpeg or SKEncodedImageFormat.Png or SKEncodedImageFormat.Webp))
                return Invalid("فرمت تصویر باید JPEG، PNG یا WebP باشد.");
            var info = codec.Info;
            if (info.Width is <= 0 or > 4096 || info.Height is <= 0 or > 4096)
                return Invalid("ابعاد تصویر باید حداکثر ۴۰۹۶ در ۴۰۹۶ پیکسل باشد.");
            if (codec.FrameCount > 1) return Invalid("تصاویر متحرک پشتیبانی نمی‌شوند.");
            using var bitmap = new SKBitmap(info.Width, info.Height, SKColorType.Rgba8888, SKAlphaType.Premul);
            if (codec.GetPixels(bitmap.Info, bitmap.GetPixels()) != SKCodecResult.Success)
                return Invalid("فایل تصویر قابل خواندن نیست.");
            using var image = SKImage.FromBitmap(bitmap);
            var root = Root(configuration);
            Directory.CreateDirectory(root);
            var name = Guid.NewGuid().ToString("N");
            var original = Path.Combine(root, name + ".webp");
            var thumbnail = Path.Combine(root, name + "-thumb.webp");
            try
            {
                using (var encoded = image.Encode(SKEncodedImageFormat.Webp, 82))
                {
                    if (encoded is null) return Invalid("بهینه‌سازی تصویر انجام نشد.");
                    using var output = File.Create(original);
                    encoded.SaveTo(output);
                }
                var ratio = Math.Min(1, 640d / Math.Max(info.Width, info.Height));
                var thumbInfo = new SKImageInfo(Math.Max(1, (int)Math.Round(info.Width * ratio)), Math.Max(1, (int)Math.Round(info.Height * ratio)));
                using var resized = bitmap.Resize(thumbInfo, new SKSamplingOptions(SKFilterMode.Linear));
                if (resized is null) throw new InvalidOperationException("Image resize failed.");
                using var preview = SKImage.FromBitmap(resized);
                using (var encoded = preview.Encode(SKEncodedImageFormat.Webp, 76))
                {
                    if (encoded is null) throw new InvalidOperationException("Thumbnail encoding failed.");
                    using var output = File.Create(thumbnail);
                    encoded.SaveTo(output);
                }
                var rows = await db.Query("""
                    INSERT dbo.Media(OwnerId,StorageName,Alt,Width,Height)
                    OUTPUT inserted.Id VALUES(@owner,@name,@alt,@width,@height)
                    """, ("owner", user), ("name", name), ("alt", alt), ("width", image.Width), ("height", image.Height));
                return Results.Ok(Description(Convert.ToInt64(rows[0]["id"]), alt, image.Width, image.Height));
            }
            catch
            {
                TryDelete(original);
                TryDelete(thumbnail);
                throw;
            }
        }
        catch (ArgumentException) { return Invalid("فایل تصویر قابل خواندن نیست."); }
    }

    static async Task<IResult> Read(long id, string? size, HttpContext context, Db db, IConfiguration configuration)
    {
        var media = await db.Query("SELECT OwnerId,StorageName FROM dbo.Media WHERE Id=@id", ("id", id));
        if (media.Count == 0) return Results.NotFound();
        var published = await db.Query("""
            SELECT TOP (1) c.Id FROM dbo.Contents c
            WHERE c.Status='published' AND (c.CoverImageId=@id OR EXISTS
                (SELECT 1 FROM dbo.ContentMedia cm WHERE cm.ContentId=c.Id AND cm.MediaId=@id))
            """, ("id", id));
        if (published.Count == 0)
        {
            var user = UserId(context);
            if (user == 0) return Results.NotFound();
            var access = await Access(db, user);
            var allowed = Convert.ToInt64(media[0]["ownerId"]) == user || access.Contains("content.edit_any");
            if (!allowed && access.Overlaps(["content.view_own", "content.edit_own", "content.publish"]))
                allowed = (await db.Query("""
                    SELECT TOP (1) c.Id FROM dbo.Contents c WHERE c.AuthorId=@user
                        AND (c.CoverImageId=@id OR EXISTS
                            (SELECT 1 FROM dbo.ContentMedia cm WHERE cm.ContentId=c.Id AND cm.MediaId=@id))
                    """, ("user", user), ("id", id))).Count != 0;
            if (!allowed) return Results.NotFound();
        }
        context.Response.Headers.CacheControl = "private, no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        var file = Path.Combine(Root(configuration), (string)media[0]["storageName"]! + (size == "thumb" ? "-thumb.webp" : ".webp"));
        try { return Results.File(File.OpenRead(file), "image/webp"); }
        catch (FileNotFoundException) { return Results.NotFound(); }
        catch (DirectoryNotFoundException) { return Results.NotFound(); }
    }

    static async Task<IResult> Delete(long id, HttpContext context, Db db, IConfiguration configuration)
    {
        try { return await DeleteUnreferenced(id, context, db, configuration); }
        catch (SqlException error) when (error.Number is 1205 or 1222)
        {
            return Results.Conflict(new { error = "تصویر هم‌اکنون در حال ویرایش است. دوباره تلاش کنید." });
        }
    }

    static async Task<IResult> DeleteUnreferenced(long id, HttpContext context, Db db, IConfiguration configuration)
    {
        var user = UserId(context);
        var access = await Access(db, user);
        await using var connection = await db.Open();
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync();
        // Saves lock the target content or draft before media validation. Fail fast when
        // those rows are busy rather than waiting in the reverse lock order.
        await db.ExecOn(connection, transaction, "SET LOCK_TIMEOUT 0");
        var rows = await db.QueryOn(connection, transaction,
            "SELECT OwnerId,StorageName FROM dbo.Media WITH (UPDLOCK,HOLDLOCK) WHERE Id=@id", ("id", id));
        if (rows.Count == 0) return Results.NotFound();
        if (!access.Contains("content.edit_any") && (Convert.ToInt64(rows[0]["ownerId"]) != user ||
            !access.Overlaps(["content.create", "content.edit_own"]))) return Results.Forbid();
        var references = await db.QueryOn(connection, transaction, """
            SELECT TOP (1) Id FROM dbo.Contents WHERE CoverImageId=@id
            UNION ALL SELECT TOP (1) ContentId FROM dbo.ContentMedia WHERE MediaId=@id
            """, ("id", id));
        if (references.Count != 0) return Results.Conflict(new { error = "این تصویر در یک مطلب استفاده شده است." });
        var drafts = await db.QueryOn(connection, transaction, "SELECT Data FROM dbo.ContentDrafts");
        foreach (var draft in drafts)
        {
            using var data = JsonDocument.Parse((string)draft["data"]!);
            var value = data.RootElement;
            var coverUsed = value.TryGetProperty("coverImageId", out var cover) && cover.ValueKind == JsonValueKind.Number && cover.TryGetInt64(out var coverId) && coverId == id;
            var bodyUsed = value.TryGetProperty("body", out var body) && body.ValueKind == JsonValueKind.String &&
                Regex.IsMatch(body.GetString() ?? "", $"/api/media/{id}(?=[^0-9]|$)", RegexOptions.CultureInvariant);
            if (coverUsed || bodyUsed) return Results.Conflict(new { error = "این تصویر در یک پیش‌نویس استفاده شده است." });
        }
        await db.ExecOn(connection, transaction, "DELETE dbo.Media WHERE Id=@id", ("id", id));
        await transaction.CommitAsync();
        var name = (string)rows[0]["storageName"]!;
        TryDelete(Path.Combine(Root(configuration), name + ".webp"));
        TryDelete(Path.Combine(Root(configuration), name + "-thumb.webp"));
        return Results.NoContent();
    }

    public static async Task<bool> CanAttachAsync(Db db, SqlConnection connection, SqlTransaction transaction,
        long userId, long? contentId, long mediaId)
    {
        var access = await Access(db, userId);
        var rows = await db.QueryOn(connection, transaction,
            "SELECT OwnerId FROM dbo.Media WITH (UPDLOCK,HOLDLOCK) WHERE Id=@id", ("id", mediaId));
        if (rows.Count == 0) return false;
        if (access.Contains("content.edit_any")) return true;
        if (Convert.ToInt64(rows[0]["ownerId"]) == userId && access.Overlaps(["content.create", "content.edit_own"])) return true;
        if (contentId is null || !access.Contains("content.edit_own")) return false;
        return (await db.QueryOn(connection, transaction, """
            SELECT c.Id FROM dbo.Contents c WHERE c.Id=@content AND c.AuthorId=@user
                AND (c.CoverImageId=@media OR EXISTS
                    (SELECT 1 FROM dbo.ContentMedia cm WHERE cm.ContentId=c.Id AND cm.MediaId=@media))
            """, ("content", contentId.Value), ("user", userId), ("media", mediaId))).Count != 0;
    }

    static IResult Invalid(string message) => Results.BadRequest(new { error = message });

    static void TryDelete(string path)
    {
        try { File.Delete(path); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
