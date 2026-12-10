using System.Text;
using Atlas.Api.Platform.Localization;
using Microsoft.Extensions.Localization;

namespace Atlas.Api.Platform.Sky;

/// <summary>
/// While the sky is not built (no <c>index.html</c>), the page is answered 503 with a text that says what to do: <c>GET</c> and
/// <c>HEAD</c> of <c>/</c> and <c>/index.html</c>. The files of an incomplete build are not given out at all (see
/// <see cref="SkySetup"/>). Once <c>index.html</c> appears the step lets the request pass, with no restart (spec B002, criterion 4).
/// </summary>
internal sealed class SkyMissingStep(RequestDelegate next, ISkyFiles sky)
{
    /// <summary>Answers 503 for the page when the sky is missing, passes everything else on.</summary>
    /// <param name="context">The request.</param>
    /// <param name="localizer">The messages of the service; the text of the page comes from them (ADR 0009).</param>
    public async Task InvokeAsync(HttpContext context, IStringLocalizer<Messages> localizer)
    {
        HttpRequest request = context.Request;
        bool page = request.Path.Equals("/", StringComparison.Ordinal)
            || request.Path.Equals("/index.html", StringComparison.OrdinalIgnoreCase);
        if (!page || !(HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method)) || sky.HasIndex)
        {
            await next(context);
            return;
        }

        HttpResponse response = context.Response;
        response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        response.ContentType = "text/plain; charset=utf-8";
        response.Headers.CacheControl = "no-store";
        if (!HttpMethods.IsHead(request.Method))
        {
            await response.WriteAsync(localizer[MessageKeys.SkyMissingText.Name].Value, Encoding.UTF8, context.RequestAborted);
        }
    }
}
