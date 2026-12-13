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
