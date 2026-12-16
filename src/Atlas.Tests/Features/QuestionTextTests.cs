using System.Net;
using Atlas.Application.Common.Ai;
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

    // Criterion 19, first part: the canonical form is the submission, so the repeat without the invisible character is the same one.
    [Fact]
    public async Task A_zero_width_space_inside_a_word_is_dropped_and_the_repeat_without_it_is_the_same_submission()
    {
        var key = Guid.NewGuid();
        string tail = Guid.NewGuid().ToString("N");
        var received = new List<string>();
        Hooks.AiBefore = (request, _) => Record(received, request);

        QuestionView first = await OkAsync(await AskAsync($"а​б {tail}", key));
        QuestionView again = await OkAsync(await AskAsync($"аб {tail}", key));

        Assert.Equal($"аб {tail}", received.Single());
        Assert.Equal(first.Id, again.Id);
        Assert.Equal($"аб {tail}", await ScalarAsync<string>($"SELECT body FROM atlas.question WHERE id = {first.Id}"));
    }

    // Criterion 19, second part: a decomposed letter, and the same with a zero-width space between the letter and its mark.
    [Theory]
    [InlineData("ёж")]
    [InlineData("е​̈ж")]
    public async Task A_letter_with_its_combining_mark_is_composed_even_with_a_zero_width_space_between(string typed)
    {
        string tail = Guid.NewGuid().ToString("N");
        var received = new List<string>();
        Hooks.AiBefore = (request, _) => Record(received, request);

        QuestionView view = await OkAsync(await AskAsync($"{typed} {tail}", Guid.NewGuid()));

        Assert.Equal($"ёж {tail}", received.Single());
        Assert.Equal(received.Single(), await ScalarAsync<string>($"SELECT body FROM atlas.question WHERE id = {view.Id}"));
    }

    // U+FFFE passes JSON but string.Normalize refuses it: it becomes U+FFFD, as a lone surrogate does, with a number and without.
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task The_noncharacter_U_FFFE_is_not_a_server_error(bool keyed)
    {
        string tail = Guid.NewGuid().ToString("N");
        var received = new List<string>();
        Hooks.AiBefore = (request, _) => Record(received, request);

        HttpResponseMessage response = await AskAsync($"а￾б {tail}", keyed ? Guid.NewGuid() : null);

        await OkAsync(response);
        Assert.Equal($"а�б {tail}", received.Single());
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

    private static Task Record(List<string> received, AiRequest request)
    {
        received.Add(request.ReplayKey);
        return Task.CompletedTask;
    }
}
