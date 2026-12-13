using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Stars;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;
using MediatR;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Cards;

/// <summary>
/// The scan of the cards the service wrote (spec B003, "Асинхронно", point 1; criterion 9). The cards are written by a service of its
/// own with the checks off, and the service under test is started on the same copy: its board is empty, as after a restart.
/// </summary>
public sealed class RescanTests(TestDatabase database, CardOffFactory factory)
    : CardScenario(database, factory), IClassFixture<CardOffFactory>
{
    [Fact]
    public async Task Cards_of_the_service_wait_in_the_queue_the_newest_first()
    {
        int older = await IdOfAsync("Свет");
        int newer = await IdOfAsync("Гравитация");
        await WriteAsync(older);
        await WriteAsync(newer);
        using var service = new CardRoomFactory();
        service.Hooks.Reset();

        int queued = await RescanAsync(service);

        Assert.Equal(2, queued);
        CardBoard board = service.Services.GetRequiredService<CardBoard>();
        Assert.True(board.Read(older).Scanned);
        Assert.Equal(CardCheck.Pending, board.Read(older).Checks.Single().Value);
        Assert.Equal([newer, older], [.. await TakeAsync(board, 2)]);
        Assert.Null(await TakeOneMoreAsync(service, board));
        Assert.Equal(0, service.Hooks.CallsOf("verify"));
    }

    [Fact]
    public async Task A_card_of_the_probe_is_not_taken_and_reads_as_none()
    {
        int probe = await IdOfAsync("Свет");
        int ours = await IdOfAsync("Гравитация");
        await WriteAsync(probe);
        await WriteAsync(ours);
        // The call that wrote the card is the probe's: its version of the request does not start with the one of the service
        await ScalarAsync<long>($"""
            WITH changed AS (
                UPDATE atlas.generation SET prompt_version = 'проба 007, смешанный способ'
                WHERE id = (SELECT generation_id FROM atlas.description WHERE knowledge_id = {probe} AND is_current)
                RETURNING 1)
            SELECT count(*) FROM changed
            """);
        using var service = new CardRoomFactory();
        service.Hooks.Reset();

        int queued = await RescanAsync(service);

        Assert.Equal(1, queued);
        CardBoard board = service.Services.GetRequiredService<CardBoard>();
        Assert.Equal([ours], [.. await TakeAsync(board, 1)]);
        using HttpClient client = service.CreateClient();
        KnowledgeView read = await ReadAsync<KnowledgeView>(await client.GetAsync($"/api/knowledge/{probe}", Ct));
        Assert.Equal(CardCheck.None, read.Card!.Check);
        Assert.Equal(0, service.Hooks.CallsOf("verify"));
    }

    [Fact]
    public async Task A_star_without_a_card_is_not_taken()
    {
        int star = await IdOfAsync("Свет");
        using var service = new CardRoomFactory();

        int queued = await RescanAsync(service);

        Assert.Equal(0, queued);
        Assert.Empty(service.Services.GetRequiredService<CardBoard>().Read(star).Checks);
    }

    [Fact]
    public async Task The_room_of_the_day_goes_to_the_newest_and_the_rest_wait_as_deferred()
    {
        int older = await IdOfAsync("Свет");
        int newer = await IdOfAsync("Гравитация");
        await WriteAsync(older);
        await WriteAsync(newer);
        using var service = new CardFactory(1, worker: false);

        int queued = await RescanAsync(service);

        Assert.Equal(1, queued);
        CardBoard board = service.Services.GetRequiredService<CardBoard>();
        Assert.Equal(CardCheck.Pending, board.Read(newer).Checks.Single().Value);
        Assert.Equal(CardCheck.Deferred, board.Read(older).Checks.Single().Value);
    }

    [Fact]
    public async Task An_instance_that_cannot_write_has_no_queue_and_asks_nobody()
    {
        int star = await IdOfAsync("Свет");
        await WriteAsync(star);
        using var service = new CardForceDryFactory();
        service.Hooks.Reset();

        int queued = await RescanAsync(service);

        Assert.Equal(0, queued);
        Assert.Equal(0, service.Hooks.CallsOf("verify"));
        using HttpClient client = service.CreateClient();
        KnowledgeView read = await ReadAsync<KnowledgeView>(await client.GetAsync($"/api/knowledge/{star}", Ct));
        Assert.Equal(CardCheck.None, read.Card!.Check);
    }

    // The card is written by the service of the class: the checks are off, so it is deferred and nobody will ask for its check.
    private async Task WriteAsync(int id)
    {
        AnswerCardWith(GoodCard());
        Assert.True((await WriteCardAsync(id)).IsSuccessStatusCode);
    }

    private static async Task<int> RescanAsync(GatedFactory service)
    {
        await using AsyncServiceScope scope = service.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ISender>()
            .Send(new Atlas.Application.Features.Cards.RescanCards.Command(), Ct);
    }

    private static async Task<List<int>> TakeAsync(CardBoard board, int count)
    {
        var taken = new List<int>();
        for (int i = 0; i < count; i++)
        {
            VerificationTicket? ticket = await board.TakeAsync(TimeSpan.FromSeconds(30), Ct);
            Assert.NotNull(ticket);
            taken.Add(ticket.Value.KnowledgeId);
        }

        return taken;
    }

    // The queue is empty when a wait for one card runs out on the clock of the service.
    private static async Task<VerificationTicket?> TakeOneMoreAsync(CardFactory service, CardBoard board)
    {
        Task<VerificationTicket?> next = board.TakeAsync(TimeSpan.FromSeconds(1), Ct);
        service.Clock.Advance(TimeSpan.FromSeconds(1));
        return await next;
    }
}
