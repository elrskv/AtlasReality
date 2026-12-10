using Atlas.Api.Platform.Errors;
using Atlas.Api.Platform.Localization;
using Atlas.Infrastructure.Network;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Primitives;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// A request that may change something and comes from a page of another site is refused (spec B002, clarification 7): any method
/// except <c>GET</c>, <c>HEAD</c> and <c>OPTIONS</c> with an <c>Origin</c> header that is not one of the service's own origins gets 403
/// <c>forbidden-origin</c>. A request without <c>Origin</c> (a tool, the same-origin sky) passes. The step stands before the files, the
/// session and the addresses: a refusal touches no AI, no database and no trail.
/// </summary>
internal sealed class OriginGuard(RequestDelegate next)
{
    /// <summary>Refuses a foreign origin, passes everything else on.</summary>
    /// <param name="context">The request.</param>
    /// <param name="plan">The plan; its origins are the service's own.</param>
    /// <param name="writer">Writes the body of the refusal.</param>
    /// <param name="localizer">The messages of the service (ADR 0009).</param>
    public async Task InvokeAsync(
        HttpContext context, ListenPlan plan, IProblemWriter writer, IStringLocalizer<Messages> localizer)
    {
        if (!IsForeign(context.Request, plan))
        {
            await next(context);
            return;
        }

        var problem = new ProblemDetails
        {
            Status = ProblemTable.ForbiddenOrigin.Status,
            Type = ProblemTable.ForbiddenOrigin.Type,
            Title = localizer[MessageKeys.ForbiddenOriginTitle].Value,
            Detail = localizer[MessageKeys.ForbiddenOriginDetail].Value,
        };
        await writer.WriteAsync(context, problem, null, context.RequestAborted);
    }

    private static bool IsForeign(HttpRequest request, ListenPlan plan)
    {
        string method = request.Method;
        if (HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method))
        {
            return false;
        }

        // "null" (a sandboxed page) and an empty value are in no list, so they are foreign too; a repeated header is foreign if any
        // of its values is; a header with no value at all is foreign as well (it is there, and it names no own origin).
        if (!request.Headers.TryGetValue("Origin", out StringValues origins))
        {
            return false;
        }

        return origins.Count == 0 || origins.Any(origin => !plan.Origins.Contains(origin ?? "", StringComparer.OrdinalIgnoreCase));
    }
}
