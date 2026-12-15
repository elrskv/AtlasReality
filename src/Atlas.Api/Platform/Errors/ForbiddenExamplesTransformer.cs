using System.Text.Json.Nodes;
using Atlas.Api.Platform.Localization;
using Atlas.Application.Common.Errors;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.Extensions.Localization;
using Microsoft.OpenApi;

namespace Atlas.Api.Platform.Errors;

/// <summary>
/// An address that takes <c>dry</c> can answer 403 for two reasons: a request from a foreign site (<c>forbidden-origin</c>, B002) and a
/// dry run on a database that is not a copy (<c>dry-run-forbidden</c>, B001 1.4). This puts one named example of each on the 403
/// response, built from the table of errors and the resources, so the description cannot say something the service does not answer
/// (spec B001, criterion 21).
/// </summary>
internal sealed class ForbiddenExamplesTransformer : IOpenApiOperationTransformer
{
    private const string ProblemJson = "application/problem+json";

    /// <inheritdoc />
    public Task TransformAsync(
        OpenApiOperation operation, OpenApiOperationTransformerContext context, CancellationToken cancellationToken)
    {
        bool takesDry = operation.Parameters?.Any(p => p.Name == "dry") == true;
        IOpenApiResponse? forbidden = null;
        operation.Responses?.TryGetValue("403", out forbidden);
        IOpenApiMediaType? media = null;
        if (takesDry && forbidden?.Content?.TryGetValue(ProblemJson, out media) == true && media is OpenApiMediaType own)
        {
            IStringLocalizer<Messages> localizer = context.ApplicationServices.GetRequiredService<IStringLocalizer<Messages>>();
            own.Examples = new Dictionary<string, IOpenApiExample>
            {
                ["forbidden-origin"] = Example(ProblemTable.ForbiddenOrigin, MessageKeys.ForbiddenOriginDetail.With(), localizer),
                ["dry-run-forbidden"] = Example(
                    ProblemTable.Of(ProblemCode.DryRunForbidden), MessageKey.DryRunForbidden.With(), localizer),
            };
        }

        return Task.CompletedTask;
    }

    private static OpenApiExample Example(ProblemInfo info, Message detail, IStringLocalizer<Messages> localizer)
    {
        var problem = new JsonObject
        {
            ["type"] = info.Type,
            ["title"] = localizer[info.TitleKey.Name].Value,
            ["status"] = info.Status,
            ["detail"] = localizer[detail.Key].Value,
        };
        return new OpenApiExample { Value = problem };
    }
}
