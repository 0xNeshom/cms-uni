using AngleSharp.Html.Parser;
using Ganss.Xss;
using System.Text.RegularExpressions;

public static partial class RichContent
{
    public sealed record Prepared(string Body, string Text, long[] MediaIds);

    public static Prepared Prepare(string body, string format)
    {
        if (format == "plain") return new(body, body, []);
        var sanitizer = new HtmlSanitizer();
        sanitizer.AllowedTags.Clear();
        foreach (var tag in new[] { "p", "br", "h2", "h3", "strong", "em", "u", "s", "ul", "ol", "li", "blockquote", "a", "pre", "code", "img" })
            sanitizer.AllowedTags.Add(tag);
        sanitizer.AllowedAttributes.Clear();
        foreach (var attribute in new[] { "href", "src", "alt", "title", "dir", "style" })
            sanitizer.AllowedAttributes.Add(attribute);
        sanitizer.AllowedCssProperties.Clear();
        sanitizer.AllowedCssProperties.Add("text-align");
        sanitizer.AllowedSchemes.Clear();
        sanitizer.AllowedSchemes.Add("http");
        sanitizer.AllowedSchemes.Add("https");
        var document = new HtmlParser().ParseDocument(sanitizer.Sanitize(body));
        var ids = new HashSet<long>();
        foreach (var element in document.Body!.QuerySelectorAll("*"))
        {
            if (element.HasAttribute("dir") && element.GetAttribute("dir") is not ("rtl" or "ltr" or "auto"))
                element.RemoveAttribute("dir");
            if (element.HasAttribute("style"))
            {
                var style = element.GetAttribute("style")!.Trim().TrimEnd(';');
                if (!Alignment().IsMatch(style)) element.RemoveAttribute("style");
            }
            if (element.LocalName == "a")
            {
                var href = element.GetAttribute("href") ?? "";
                if (href.Any(character => char.IsControl(character) || character == '\\') ||
                    (!(href.StartsWith('/') && !href.StartsWith("//")) && !href.StartsWith('#') &&
                    !(Uri.TryCreate(href, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https")))
                    element.RemoveAttribute("href");
            }
            if (element.LocalName != "img") continue;
            var match = MediaSource().Match(element.GetAttribute("src") ?? "");
            if (!match.Success || !long.TryParse(match.Groups[1].Value, out var id))
            {
                element.Remove();
                continue;
            }
            ids.Add(id);
        }
        var html = document.Body.InnerHtml;
        foreach (var block in document.Body.QuerySelectorAll("p,h2,h3,li,blockquote,pre,br"))
            block.AppendChild(document.CreateTextNode(" "));
        var text = Whitespace().Replace(document.Body.TextContent, " ").Trim();
        return new(html, text, ids.ToArray());
    }

    [GeneratedRegex(@"\A/api/media/([1-9][0-9]*)\z")]
    private static partial Regex MediaSource();
    [GeneratedRegex(@"\Atext-align\s*:\s*(left|right|center|justify|start|end)\z", RegexOptions.IgnoreCase)]
    private static partial Regex Alignment();
    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();
}
