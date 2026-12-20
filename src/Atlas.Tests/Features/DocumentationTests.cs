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
    private const string ProblemJson = "application/problem+json";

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
        ["POST /api/knowledge/{id}/links"] = (null, typeof(WrittenKnowledgeView)),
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
    [InlineData("POST /api/knowledge/{id}/card")]
    [InlineData("POST /api/knowledge/{id}/card/verification")]
    [InlineData("POST /api/knowledge/{id}/card/more")]
    [InlineData("POST /api/knowledge/{id}/links")]
    public async Task Every_writing_operation_describes_both_403_codes_with_an_example_of_each(string address)
    {
        JsonElement operation = (await OperationsAsync()).Single(o => o.Address == address).Operation;

        Assert.True(
            operation.GetProperty("responses").TryGetProperty("403", out JsonElement forbidden), $"{address}: no 403 response");
        string description = Text(forbidden, "description") ?? "";
        Assert.Contains("forbidden-origin", description, StringComparison.Ordinal);
        Assert.Contains("dry-run-forbidden", description, StringComparison.Ordinal);
        JsonElement examples = forbidden.GetProperty("content").GetProperty(ProblemJson).GetProperty("examples");
        AssertExample(examples, "forbidden-origin", "Запрос с чужого сайта", "Запрос с чужого сайта отклонён.");
        AssertExample(examples, "dry-run-forbidden", "Пробный прогон запрещён", "Пробный прогон разрешён только на копии базы.");
    }

    [Fact]
    public async Task The_links_address_describes_its_responses()
    {
        JsonElement operation = (await OperationsAsync()).Single(o => o.Address == "POST /api/knowledge/{id}/links").Operation;

        Assert.Equal("ProposeLinks", Text(operation, "operationId"));
        JsonElement responses = operation.GetProperty("responses");
        Assert.All(["200", "403", "404", "409", "502", "504"], code => Assert.True(responses.TryGetProperty(code, out _), code));
    }

    [Theory]
    [InlineData("POST /api/knowledge/{id}/links")]
    [InlineData("POST /api/knowledge/{id}/card")]
    [InlineData("POST /api/knowledge/{id}/card/more")]
    public async Task The_writing_addresses_of_a_card_describe_both_409_codes(string address)
    {
        JsonElement operation = (await OperationsAsync()).Single(o => o.Address == address).Operation;

        string conflict = Text(operation.GetProperty("responses").GetProperty("409"), "description") ?? "";

        Assert.Contains("links-in-progress", conflict, StringComparison.Ordinal);
        Assert.Contains("card-in-progress", conflict, StringComparison.Ordinal);
    }

    [Fact]
    public async Task The_step_back_describes_its_dry_parameter()
    {
        JsonElement operation = (await OperationsAsync()).Single(o => o.Address == "POST /api/trail/back").Operation;

        JsonElement dry = Params(operation).Single(p => p.GetProperty("name").GetString() == "dry");

        Assert.Contains("copy", Text(dry, "description") ?? "", StringComparison.Ordinal);
    }

    // An example is the body the service sends: the four fields, with the status of the code.
    private static void AssertExample(JsonElement examples, string name, string title, string detail)
    {
        JsonElement value = examples.GetProperty(name).GetProperty("value");
        Assert.Equal(name, value.GetProperty("type").GetString());
        Assert.Equal(title, value.GetProperty("title").GetString());
        Assert.Equal(403, value.GetProperty("status").GetInt32());
        Assert.Equal(detail, value.GetProperty("detail").GetString());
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

    [Theory]
    [InlineData("GET /api/knowledge/{id}")]
    [InlineData("POST /api/knowledge/{id}/card")]
    [InlineData("POST /api/knowledge/{id}/card/more")]
    [InlineData("POST /api/knowledge/{id}/links")]
    public async Task The_example_of_a_knowledge_has_links_writing_and_confirmed_on_every_way(string address)
    {
        JsonElement operation = (await OperationsAsync()).Single(o => o.Address == address).Operation;

        Assert.True(TryOk(operation, out JsonElement ok), $"{address}: no 200 answer");
        JsonElement example = ok.GetProperty("example");
        Assert.True(example.TryGetProperty("linksWriting", out _), $"{address}: no linksWriting");
        JsonElement card = example.GetProperty("card");
        JsonElement[] ways =
        [
            .. example.GetProperty("ways").EnumerateArray(),
            .. card.ValueKind == JsonValueKind.Object ? card.GetProperty("links").EnumerateArray() : [],
        ];
        Assert.NotEmpty(ways);
        Assert.All(ways, w => Assert.True(w.TryGetProperty("confirmed", out _), $"{address}: a way has no confirmed"));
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
