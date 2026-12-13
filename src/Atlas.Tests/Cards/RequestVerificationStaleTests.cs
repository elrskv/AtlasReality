using System.Net;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Cards;

/// <summary>
/// "Check the card again" that read a version of the card and, before it asked the board, saw "more" write a newer one (finding of the
/// fourth GPT check): the request is decided again for the version that is current now, it is never answered 202 for a ticket that was
/// not queued.
/// </summary>
public sealed class RequestVerificationStaleTests(TestDatabase database, CardOffFactory factory)
    : CardScenario(database, factory), IClassFixture<CardOffFactory>
{
    [Fact]
    public async Task A_new_version_written_by_more_meanwhile_that_is_deferred_gives_409_verification_cap()
    {
        int light = await IdOfAsync(Star);
        int gravity = await IdOfAsync("Гравитация");
        // The cap is one: the card of gravity takes the place of the day, the card of light and its "more" are deferred.
        using var own = new CardCapOneFactory();
        own.Hooks.Reset();
        string more = MoreAnswerJson("Ещё одно о свете.", ("Масса", "explanation", "связана с", "Свет и масса."));
        own.Hooks.Answer = request => request.Purpose == "card" ? (request.ReplayVariant == "more" ? more : GoodCard()) : null;
        using HttpClient client = own.CreateClient();
        Assert.True((await client.PostAsync($"/api/knowledge/{gravity}/card", null, Ct)).IsSuccessStatusCode);
        Assert.True((await client.PostAsync($"/api/knowledge/{light}/card", null, Ct)).IsSuccessStatusCode);
        int calls = 0;
        // The request has read the first version; "more" writes the second before the request asks the board.
        async Task WriteMoreOnce()
        {
            if (Interlocked.Increment(ref calls) == 1)
            {
                Assert.True((await client.PostAsync($"/api/knowledge/{light}/card/more", null, Ct)).IsSuccessStatusCode);
            }
        }

        own.Hooks.BeforeRequest = WriteMoreOnce;

        HttpResponseMessage response = await client.PostAsync($"/api/knowledge/{light}/card/verification", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("verification-cap", await ProblemTypeAsync(response));
        CardBoard board = own.Services.GetRequiredService<CardBoard>();
        Assert.Equal(CardCheck.Deferred, Assert.Single(board.Read(light).Checks).Value);
    }
}
