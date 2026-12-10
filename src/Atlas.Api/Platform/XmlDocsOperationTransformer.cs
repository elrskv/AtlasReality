using System.Reflection;
using System.Text.Json.Nodes;
using System.Xml.Linq;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace Atlas.Api.Platform;

/// <summary>
/// Fills the descriptions of an operation from the XML comments of its endpoint method and of the types it takes and returns
/// (backend standard, section 11a): <c>summary</c> of the operation, <c>param</c> of each path and query parameter, <c>response</c> of
/// each code, and the <c>example</c> of the request type and of the type returned with 200. Only <c>summary</c>, <c>description</c> and
/// <c>example</c> are set; nothing of the contract changes (spec B001, clarification 1).
/// </summary>
/// <param name="docs">Reads the comments files.</param>
internal sealed class XmlDocsOperationTransformer(IXmlDocs docs) : IOpenApiOperationTransformer
{
    private const string Json = "application/json";

    /// <inheritdoc />
    public Task TransformAsync(
        OpenApiOperation operation, OpenApiOperationTransformerContext context, CancellationToken cancellationToken)
    {
        MethodInfo? method = context.Description.ActionDescriptor.EndpointMetadata.OfType<MethodInfo>().SingleOrDefault();
        XElement? comment = method is null ? null : docs.Find(method);
        if (comment is null)
        {
            return Task.CompletedTask;
        }

        // Never overwrite with null: an operation without a summary keeps what the generator wrote.
        if (docs.Text(comment.Element("summary")) is { } summary)
        {
            operation.Summary = summary;
        }

        DescribeParameters(operation, comment);
        DescribeResponses(operation, comment);
        ExampleOfBody(operation, context);
        ExampleOfOk(operation, context);
        return Task.CompletedTask;
    }

    private void DescribeParameters(OpenApiOperation operation, XElement comment)
    {
        foreach (OpenApiParameter parameter in operation.Parameters?.OfType<OpenApiParameter>() ?? [])
        {
            // A header has its own name ("Idempotency-Key"), the C# parameter another (idempotencyKey): compared without the dashes
            // and case.
            XElement? described = comment.Elements("param").FirstOrDefault(p => SameName((string?)p.Attribute("name"), parameter.Name));
            // Never overwrite with null: a parameter without a comment keeps what the generator wrote.
            if (docs.Text(described) is { } text)
            {
                parameter.Description = text;
            }
        }
    }

    private static bool SameName(string? parameterName, string? openApiName) =>
        string.Equals(parameterName, openApiName?.Replace("-", "", StringComparison.Ordinal), StringComparison.OrdinalIgnoreCase);

    private void DescribeResponses(OpenApiOperation operation, XElement comment)
    {
        foreach ((string code, IOpenApiResponse response) in operation.Responses ?? [])
        {
            XElement? described = comment.Elements("response").FirstOrDefault(r => (string?)r.Attribute("code") == code);
            if (response is OpenApiResponse own && docs.Text(described) is { } text)
            {
                own.Description = text;
            }
        }
    }

    private void ExampleOfBody(OpenApiOperation operation, OpenApiOperationTransformerContext context)
    {
        Type? body = context.Description.ParameterDescriptions.FirstOrDefault(p => p.Source == BindingSource.Body)?.Type;
        SetExample(operation.RequestBody?.Content, body);
    }

    private void ExampleOfOk(OpenApiOperation operation, OpenApiOperationTransformerContext context)
    {
        Type? returned = context.Description.SupportedResponseTypes
            .FirstOrDefault(r => r.StatusCode == StatusCodes.Status200OK)?
            .Type;
        IOpenApiResponse? ok = null;
        operation.Responses?.TryGetValue("200", out ok);
        SetExample(ok?.Content, returned);
    }

    private void SetExample(IDictionary<string, IOpenApiMediaType>? content, Type? type)
    {
        IOpenApiMediaType? media = null;
        if (type is not null && content?.TryGetValue(Json, out media) == true && media is OpenApiMediaType own
            && ExampleOf(type) is { } example)
        {
            own.Example = example;
        }
    }

    // The example of a type is written as JSON in the <example> of its comment. A type without one that is a list of items (not a
    // string) gets the example of its item in a list of one.
    private JsonNode? ExampleOf(Type type)
    {
        if (ParsedExample(type) is { } own)
        {
            return own;
        }

        return type != typeof(string) && ItemTypeOf(type) is { } item && ParsedExample(item) is { } itemExample
            ? new JsonArray(itemExample)
            : null;
    }

    private JsonNode? ParsedExample(Type type)
    {
        string? json = docs.Find(type)?.Element("example")?.Value;
        return string.IsNullOrWhiteSpace(json) ? null : JsonNode.Parse(json);
    }

    // The item type when the type is an array or has exactly one IEnumerable<T>; null when there is none or when it is ambiguous.
    private static Type? ItemTypeOf(Type type)
    {
        if (type.IsArray)
        {
            return type.GetElementType();
        }

        Type[] items = type.GetInterfaces()
            .Append(type)
            .Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IEnumerable<>))
            .Select(i => i.GetGenericArguments()[0])
            .Distinct()
            .ToArray();
        return items.Length == 1 ? items[0] : null;
    }
}
