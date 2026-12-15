using System.Net;
using Atlas.Application.Features.Questions;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 19 (spec B001 1.4, scope item 21, TD-41): the text of a question the AI receives, the text written to the table and the
/// canonical form of the submission are one and the same; a text that is only zero-width characters is empty.
/// </summary>
public sealed class QuestionTextTests(TestDatabase database, GatedFactory factory)
    : SubmissionScenario(database, factory), IClassFixture<GatedFactory>
{
    [Fact]
    public async Task The_ai_and_the_table_get_the_canonical_form()
    {
        // A zero-width space inside a word, a left-to-right mark, a decomposed letter (NFD), runs of spaces and a tab, a control character.
        string tail = Guid.NewGuid().ToString("N");
        // "й" is typed as "и" with a combining breve; the canonical form composes it.
        string typed = $"  Поче​му‎   небо  \t край  \u0001голубое {tail}?  ";
        string canonical = $"Почему небо край голубое {tail}?";
        var received = new List<string>();
        Task Record(Atlas.Application.Common.Ai.AiRequest request, CancellationToken ct)
        {
            received.Add(request.ReplayKey);
            return Task.CompletedTask;
        }

        Hooks.AiBefore = Record;

        HttpResponseMessage response = await AskAsync(typed, null);

        QuestionView view = await OkAsync(response);
        Assert.Equal(canonical, received.Single());
        Assert.Equal(received.Single(), view.Question);
        Assert.Equal(received.Single(), await ScalarAsync<string>($"SELECT body FROM atlas.question WHERE id = {view.Id}"));
    }

    [Fact]
    public async Task A_text_that_is_only_zero_width_characters_is_empty()
    {
        IReadOnlyDictionary<string, long> before = await AtlasRowsAsync();

        HttpResponseMessage response = await AskAsync("​‌‍﻿‎", null);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Неверный запрос", "Вопрос пуст.");
        Assert.Equal(0, Hooks.AiCalls);
        Assert.Equal(before, await AtlasRowsAsync());
    }
}
