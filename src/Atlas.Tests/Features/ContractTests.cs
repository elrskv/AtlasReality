using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 8 (and B003, criterion 14): the description lists every address, the file in git is the one the service serves, the .http
/// file asks each.
/// </summary>
public sealed partial class ContractTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private static readonly string[] Addresses =
    [
        "POST /api/questions",
        "POST /api/questions/{id}/next/{n}",
        "GET /api/questions",
        "GET /api/questions/{id}",
        "GET /api/questions/by-submission/{submissionId}",
        "GET /api/knowledge/{id}",
        "GET /api/sky",
        "GET /api/trail",
        "POST /api/trail/flights",
        "POST /api/trail/back",
        "POST /api/knowledge/{id}/card",
        "POST /api/knowledge/{id}/card/verification",
        "POST /api/knowledge/{id}/card/more",
        "POST /api/knowledge/{id}/links",
    ];

    [Fact]
    public async Task The_description_has_every_address_and_matches_the_file()
    {
        using HttpClient client = factory.CreateClient();
        string served = await client.GetStringAsync("/openapi/v1.json", TestContext.Current.CancellationToken);
        string inGit = await File.ReadAllTextAsync(
            Path.Combine(TestSettings.ServiceContentRoot, "openapi", "v1.json"), TestContext.Current.CancellationToken);

        Assert.Equal(Addresses.Order(), Operations(served).Order());
        // The whole document but the server address. The build writes the file anew: a contract change shows in git status.
        Assert.True(JsonNode.DeepEquals(WithoutServers(inGit), WithoutServers(served)), "openapi/v1.json differs from what the service " +
            "serves: rebuild and commit it");
    }

    [Fact]
    public async Task The_http_file_asks_every_address()
    {
        string text = await File.ReadAllTextAsync(
            Path.Combine(TestSettings.ServiceContentRoot, "Atlas.Api.http"), TestContext.Current.CancellationToken);
        var asked = RequestLine().Matches(text)
            .Select(m => $"{m.Groups[1].Value} {Template().Replace(m.Groups[2].Value.Split('?')[0], "{x}")}")
            .ToHashSet();

        Assert.All(Addresses, a => Assert.Contains(Template().Replace(a, "{x}"), asked));
    }

    [Theory]
    [InlineData("GetKnowledge")]
    [InlineData("FlyTo")]
    [InlineData("GoBack")]
    [InlineData("GetTrail")]
    public async Task The_answers_of_the_reads_keep_to_a_number_without_null(string operation)
    {
        JsonObject document = await ServedAsync();

        string[] schemas = [.. Reachable(document, operation)];

        Assert.DoesNotContain(schemas, IsWritten);
        foreach (JsonNode to in schemas.Select(s => Schema(document, s)["properties"]?["to"]).OfType<JsonNode>())
        {
            Assert.Equal("integer", to["type"]!.GetValue<string>());
        }
    }

    [Theory]
    [InlineData("WriteCard")]
    [InlineData("WriteMore")]
    [InlineData("ProposeLinks")]
    public async Task The_answers_of_the_writes_have_schemas_of_their_own_where_to_may_be_null(string operation)
    {
        JsonObject document = await ServedAsync();

        string[] schemas = [.. Reachable(document, operation)];

        Assert.Equal(["WrittenCardView", "WrittenKnowledgeView", "WrittenMention", "WrittenWay"], schemas.Where(IsWritten).Order());
        // No schema of the readings and no inheritance: the sky reads the two kinds apart.
        Assert.All(schemas, s => Assert.Null(Schema(document, s)["allOf"]));
        Assert.DoesNotContain(schemas, s => s is "KnowledgeView" or "CardView" or "Way" or "Mention");
        foreach (string name in new[] { "WrittenWay", "WrittenMention" })
        {
            string[] type = Strings(Schema(document, name)["properties"]!["to"]!["type"]);
            Assert.Equal(["integer", "null"], type.Order());
            Assert.Contains("to", Required(document, name));
        }
    }

    [Fact]
    public async Task The_answer_of_a_write_requires_what_the_sky_cannot_do_without()
    {
        JsonObject document = await ServedAsync();

        string[] onTheKnowledge = ["dry", "cardWriting", "cardWritingP50Seconds", "linksWriting"];
        string[] onTheCard = ["check", "extended", "corrections", "mentions"];

        Assert.All(onTheKnowledge, name => Assert.Contains(name, Required(document, "WrittenKnowledgeView")));
        Assert.All(onTheCard, name => Assert.Contains(name, Required(document, "WrittenCardView")));
        string[] check = Strings(Schema(document, "CardCheck")["enum"]);
        Assert.Equal(["deferred", "done", "failed", "none", "pending"], check.Order());
    }

    [Fact]
    public async Task A_way_of_a_reading_always_has_its_claim_and_status_which_may_be_null()
    {
        JsonObject document = await ServedAsync();

        string[] required = Required(document, "Way");

        Assert.Contains("claim", required);
        Assert.Contains("status", required);
        Assert.Equal(["null", "string"], Strings(Schema(document, "Way")["properties"]!["claim"]!["type"]).Order());
    }

    [Theory]
    [InlineData("Way")]
    [InlineData("WrittenWay")]
    public async Task A_way_of_either_kind_requires_confirmed_as_a_boolean(string schema)
    {
        JsonObject document = await ServedAsync();

        Assert.Contains("confirmed", Required(document, schema));
        Assert.Equal("boolean", Schema(document, schema)["properties"]!["confirmed"]!["type"]!.GetValue<string>());
    }

    [Theory]
    [InlineData("KnowledgeView")]
    [InlineData("WrittenKnowledgeView")]
    public async Task A_knowledge_of_either_kind_requires_links_writing_as_a_boolean(string schema)
    {
        JsonObject document = await ServedAsync();

        Assert.Contains("linksWriting", Required(document, schema));
        Assert.Equal("boolean", Schema(document, schema)["properties"]!["linksWriting"]!["type"]!.GetValue<string>());
    }

    private static bool IsWritten(string schema) => schema.StartsWith("Written", StringComparison.Ordinal);

    private async Task<JsonObject> ServedAsync()
    {
        using HttpClient client = factory.CreateClient();
        string served = await client.GetStringAsync("/openapi/v1.json", TestContext.Current.CancellationToken);
        return JsonNode.Parse(served)!.AsObject();
    }

    private static JsonNode Schema(JsonObject document, string name) => document["components"]!["schemas"]![name]!;

    private static string[] Required(JsonObject document, string name) => Strings(Schema(document, name)["required"]);

    private static string[] Strings(JsonNode? array) => [.. array!.AsArray().Select(v => v!.GetValue<string>())];

    // The names of the schemas the 200 answer of an operation refers to, directly or through others.
    private static SortedSet<string> Reachable(JsonObject document, string operationId)
    {
        JsonNode operation = document["paths"]!.AsObject()
            .SelectMany(p => p.Value!.AsObject())
            .Single(o => o.Value!["operationId"]?.GetValue<string>() == operationId).Value!;
        var found = new SortedSet<string>(StringComparer.Ordinal);
        var queue = new Queue<JsonNode>();
        queue.Enqueue(operation["responses"]!["200"]!);
        while (queue.Count > 0)
        {
            JsonNode node = queue.Dequeue();
            if (node is JsonObject map)
            {
                foreach ((string key, JsonNode? value) in map)
                {
                    if (key == "$ref" && value!.GetValue<string>().Split('/')[^1] is { } name && found.Add(name))
                    {
                        queue.Enqueue(Schema(document, name));
                    }
                    else if (value is not null)
                    {
                        queue.Enqueue(value);
                    }
                }
            }
            else if (node is JsonArray list)
            {
                foreach (JsonNode? item in list)
                {
                    if (item is not null)
                    {
                        queue.Enqueue(item);
                    }
                }
            }
        }

        return found;
    }

    private static IEnumerable<string> Operations(string json)
    {
        return JsonElement.Parse(json).GetProperty("paths").EnumerateObject()
            .SelectMany(p => p.Value.EnumerateObject().Select(o => $"{o.Name.ToUpperInvariant()} {p.Name}"));
    }

    private static JsonObject WithoutServers(string json)
    {
        JsonObject node = JsonNode.Parse(json)!.AsObject();
        node.Remove("servers");
        return node;
    }

    [GeneratedRegex(@"^(GET|POST) \{\{\w+\}\}(\S+)", RegexOptions.Multiline)]
    private static partial Regex RequestLine();

    // A number, {id}, or a request variable stands for any segment.
    [GeneratedRegex(@"(?<=/)(\d+|\{[^/]+\}|\{\{[^/]+\}\})(?=/|$)")]
    private static partial Regex Template();
}
