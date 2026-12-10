using System.Globalization;
using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 10 of spec B002 with a question: the service's own page asks with an <c>Origin</c> of its own and the request goes through
/// to the scenario, the replay AI answers (the refusal of a foreign site is in <see cref="OriginTests"/>).
/// </summary>
public sealed class OriginQuestionTests(TestDatabase database, AtlasFactory factory)
    : ScenarioTest(database, factory), IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task A_dry_question_with_an_own_Origin_reaches_the_scenario()
    {
        int port = Factory.Services.GetRequiredService<ListenPlan>().Port;
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/questions?dry=true")
        {
            Content = JsonContent.Create(new { question = "Отчего бывают приливы?" }),
        };
        request.Headers.TryAddWithoutValidation("Origin", $"http://127.0.0.1:{port.ToString(CultureInfo.InvariantCulture)}");

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        // Not 403: the answer of the scenario, the route from the replay of the AI.
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        QuestionView asked = await ReadAsync<QuestionView>(response);
        Assert.Equal(5, asked.Route.Count);
    }
}
