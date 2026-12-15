using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Sky;
using Atlas.Application.Features.Stars;
using Atlas.Application.Features.Travel;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using AskRequest = Atlas.Api.Features.Questions.AskQuestion.Request;
using FlyRequest = Atlas.Api.Features.Travel.FlyTo.Request;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 8a: the served description explains every address (summary, parameters, each response code, examples), and the Swagger UI
/// page that reads it is there.
/// </summary>
public sealed class DocumentationTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private const string Json = "application/json";

    // The request body type (null when there is none) and the type of the 200 answer of each address.
    private static readonly Dictionary<string, (Type? Body, Type Ok)> Types = new()
    {
        ["POST /api/questions"] = (typeof(AskRequest), typeof(QuestionView)),
        ["POST /api/questions/{id}/next/{n}"] = (null, typeof(QuestionView)),
        ["GET /api/questions"] = (null, typeof(List<QuestionSummary>)),
        ["GET /api/questions/{id}"] = (null, typeof(QuestionView)),
        ["GET /api/questions/by-submission/{submissionId}"] = (null, typeof(QuestionView)),
        ["GET /api/knowledge/{id}"] = (null, typeof(KnowledgeView)),
        ["GET /api/sky"] = (null, typeof(SkySnapshot)),
        ["GET /api/trail"] = (null, typeof(TrailView)),
        ["POST /api/trail/flights"] = (typeof(FlyRequest), typeof(Arrival)),
        ["POST /api/trail/back"] = (null, typeof(Arrival)),
        ["POST /api/knowledge/{id}/card"] = (null, typeof(WrittenKnowledgeView)),
        ["POST /api/knowledge/{id}/card/more"] = (null, typeof(WrittenKnowledgeView)),
    };

    // The addresses that answer 202 or 200 without a body: there is nothing to give an example of.
    private static readonly HashSet<string> WithoutBody = ["POST /api/knowledge/{id}/card/verification"];

    [Fact]
    public async Task Every_operation_has_a_summary_and_every_parameter_a_description()
    {
        foreach ((string address, JsonElement operation) in await OperationsAsync())
        {
            Assert.False(string.IsNullOrWhiteSpace(Text(operation, "summary")), $"{address}: no summary");
            foreach (JsonElement parameter in Params(operation))
            {
                string name = parameter.GetProperty("name").GetString() ?? "(no name)";
                Assert.False(string.IsNullOrWhiteSpace(Text(parameter, "description")), $"{address}: parameter {name} has no description");
            }
        }
    }

    [Fact]
    public async Task Every_response_code_has_its_own_description()
    {
        foreach ((string address, JsonElement operation) in await OperationsAsync())
        {
            foreach (JsonProperty response in operation.GetProperty("responses").EnumerateObject())
            {
                string? description = Text(response.Value, "description");
                string reason = ReasonPhrases.GetReasonPhrase(int.Parse(response.Name, CultureInfo.InvariantCulture));
                Assert.False(string.IsNullOrWhiteSpace(description), $"{address} {response.Name}: no description");
                // "OK" or "Bad Request" is what the generator writes when nobody described the code.
                Assert.NotEqual(reason, description);
            }
        }
    }

    [Theory]
    [InlineData("POST /api/questions")]
    [InlineData("POST /api/questions/{id}/next/{n}")]
    [InlineData("POST /api/trail/flights")]
    [InlineData("POST /api/trail/back")]
    [InlineData("POST /api/knowledge/{id}/card/verification")]
    [InlineData("POST /api/knowledge/{id}/card/more")]
    public async Task Every_writing_operation_describes_the_403_of_a_foreign_site(string address)
    {
        JsonElement operation = (await OperationsAsync()).Single(o => o.Address == address).Operation;

        Assert.True(
            operation.GetProperty("responses").TryGetProperty("403", out JsonElement forbidden), $"{address}: no 403 response");
        Assert.Contains("forbidden-origin", Text(forbidden, "description") ?? "", StringComparison.Ordinal);
    }

    [Fact]
    public async Task Every_body_and_every_200_answer_has_an_example()
    {
        foreach ((string address, JsonElement operation) in await OperationsAsync())
        {
            if (operation.TryGetProperty("requestBody", out JsonElement body))
            {
                Assert.True(body.GetProperty("content").GetProperty(Json).TryGetProperty("example", out _), $"{address}: no body example");
            }

            if (WithoutBody.Contains(address))
            {
                continue;
            }

            Assert.True(TryOk(operation, out JsonElement ok), $"{address}: no 200 answer with {Json} content");
            Assert.True(ok.TryGetProperty("example", out _), $"{address}: no example of the 200 answer");
        }
    }

    [Fact]
    public async Task Every_example_is_a_valid_value_of_its_type()
    {
        // The options of the service, made strict: an example with a renamed or missing property must not pass.
        var options = new JsonSerializerOptions(factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.SerializerOptions)
        {
            UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
            RespectRequiredConstructorParameters = true,
        };

        foreach ((string address, JsonElement operation) in await OperationsAsync())
        {
            if (WithoutBody.Contains(address))
            {
                continue;
            }

            Assert.True(Types.TryGetValue(address, out (Type? Body, Type Ok) types), $"{address}: not in the table of types");
            if (types.Body is not null)
            {
                JsonElement body = operation.GetProperty("requestBody").GetProperty("content").GetProperty(Json);
                Assert.NotNull(body.GetProperty("example").Deserialize(types.Body, options));
            }

            Assert.True(TryOk(operation, out JsonElement ok), $"{address}: no 200 answer with {Json} content");
            Assert.NotNull(ok.GetProperty("example").Deserialize(types.Ok, options));
        }
    }

    [Fact]
    public async Task The_swagger_page_is_served_and_reads_the_same_description()
    {
        using HttpClient client = factory.CreateClient();
        HttpResponseMessage page = await client.GetAsync("/swagger/index.html", TestContext.Current.CancellationToken);
        string config = await client.GetStringAsync("/swagger/index.js", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, page.StatusCode);
        // The page has no description of its own: its only address is the document the service serves.
        Assert.Contains("\"url\":\"/openapi/v1.json\"", config);
    }

    private async Task<IReadOnlyList<(string Address, JsonElement Operation)>> OperationsAsync()
    {
        using HttpClient client = factory.CreateClient();
        string served = await client.GetStringAsync("/openapi/v1.json", TestContext.Current.CancellationToken);
        JsonElement paths = JsonElement.Parse(served).GetProperty("paths");
        return paths.EnumerateObject()
            .SelectMany(p => p.Value.EnumerateObject().Select(o => ($"{o.Name.ToUpperInvariant()} {p.Name}", o.Value)))
            .ToList();
    }

    private static bool TryOk(JsonElement operation, out JsonElement media)
    {
        media = default;
        return operation.GetProperty("responses").TryGetProperty("200", out JsonElement ok)
            && ok.TryGetProperty("content", out JsonElement content)
            && content.TryGetProperty(Json, out media);
    }

    private static JsonElement[] Params(JsonElement o) => o.TryGetProperty("parameters", out JsonElement p) ? [..p.EnumerateArray()] : [];

    private static string? Text(JsonElement e, string name) => e.TryGetProperty(name, out JsonElement v) ? v.GetString() : null;
}
