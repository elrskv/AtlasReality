using System.Reflection;
using Atlas.Application.Features.Questions;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.Extensions.Options;
using Microsoft.OpenApi;

namespace Atlas.Api.Features.Questions.AskQuestion;

/// <summary>
/// Writes <c>maxLength</c> of the question into the schema of <see cref="Request"/> from the setting <c>Atlas:Questions:MaxLength</c>, so
/// the limit is one value for the validator and for the description (spec B001, clarification 9a). While the document is written at
/// build time the default is used: the committed <c>openapi/v1.json</c> must not depend on the environment of the build.
/// </summary>
/// <param name="options">The settings of questions.</param>
internal sealed class MaxLengthSchemaTransformer(IOptions<QuestionOptions> options) : IOpenApiSchemaTransformer
{
    /// <summary>
    /// Name of the entry assembly of the build-time generator (Microsoft.Extensions.ApiDescription.Server). If the generator renamed it,
    /// the build would write the setting's value into the file instead of 1000; then
    /// <c>ContractTests.The_description_has_the_nine_addresses_and_matches_the_file</c> and
    /// <c>QuestionLimitTests.The_committed_description_says_1000</c> would fail.
    /// </summary>
    private const string BuildTimeGenerator = "GetDocument.Insider";

    /// <inheritdoc />
    public Task TransformAsync(OpenApiSchema schema, OpenApiSchemaTransformerContext context, CancellationToken cancellationToken)
    {
        // Only the schema of the request itself, not the schema of a property or of another type.
        if (context.JsonTypeInfo.Type == typeof(Request)
            && context.JsonPropertyInfo is null
            && schema.Properties is { } properties
            && properties.TryGetValue("question", out IOpenApiSchema? question)
            && question is OpenApiSchema writable)
        {
            writable.MaxLength = IsBuildTime() ? QuestionOptions.DefaultMaxLength : options.Value.MaxLength;
        }

        return Task.CompletedTask;
    }

    private static bool IsBuildTime() => Assembly.GetEntryAssembly()?.GetName().Name == BuildTimeGenerator;
}
