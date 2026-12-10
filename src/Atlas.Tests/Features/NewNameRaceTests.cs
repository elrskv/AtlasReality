using Atlas.Application.Features.Questions;
using Atlas.Tests.Infrastructure;
using Atlas.Tests.Infrastructure.Gates;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 8а, the locks of new names (spec B001 1.3, clarification 24): two questions that create the same name at once make one
/// knowledge. The test holds both questions before their write transaction opens, so both have reconciled against a database that
/// does not have the name yet.
/// </summary>
public sealed class NewNameRaceTests(TestDatabase database, GatedFactory factory)
    : SubmissionScenario(database, factory), IClassFixture<GatedFactory>
{
    [Fact]
    public async Task Two_questions_that_create_the_same_new_name_at_once_make_one_knowledge()
    {
        string name = "Сперва" + Guid.NewGuid().ToString("N");
        string one = Fresh();
        string two = Fresh();
        Hooks.Answers[one] = Route(name, "Гравитация");
        Hooks.Answers[two] = Route(name, "Луна");
        var barrier = new Barrier2();
        Hooks.BeforeBegin = barrier.ArriveAsync;

        Task<HttpResponseMessage> first = AskAsync(one, null);
        Task<HttpResponseMessage> second = AskAsync(two, null);
        QuestionView a = await OkAsync(await first);
        QuestionView b = await OkAsync(await second);

        Assert.True(barrier.BothArrived, "the two questions were not held together");
        Assert.Equal(1, await CountAsync("name", $"norm = atlas.norm('{name}')"));
        Assert.Equal(1, await CountAsync("knowledge", $"title = '{name}'"));
        int id = await ScalarAsync<int>($"SELECT knowledge_id FROM atlas.name WHERE norm = atlas.norm('{name}')");
        Assert.Contains(a.Route, s => s.KnowledgeId == id);
        Assert.Contains(b.Route, s => s.KnowledgeId == id);
    }

    [Fact]
    public async Task One_question_with_two_spellings_of_a_name_makes_one_knowledge_and_takes_the_locks_in_ascending_order()
    {
        string tail = Guid.NewGuid().ToString("N");
        string text = Fresh();
        Hooks.Answers[text] = Route("Ёжик" + tail, "ежик" + tail, "Звезда" + tail, "Атом" + tail);

        QuestionView view = await OkAsync(await AskAsync(text, null));

        Assert.Equal(1, await CountAsync("name", $"norm = atlas.norm('ежик{tail}')"));
        Assert.Single(view.Route.Where(s => s.Name.EndsWith(tail, StringComparison.Ordinal) && s.Name.Contains("ик",
            StringComparison.Ordinal))
            .Select(s => s.KnowledgeId).Distinct());
        (int Kind, int[] Keys) batch = Assert.Single(Hooks.LockAlls);
        Assert.Equal(4, batch.Kind);
        Assert.Equal(3, batch.Keys.Length);
        Assert.Equal(batch.Keys.Order(), batch.Keys);
        // The advisory lock of kind 3 (suggestions) is never taken by a question of its own.
        Assert.DoesNotContain(3, Hooks.LockKinds);
    }

    [Fact]
    public async Task A_question_that_creates_nothing_takes_no_lock_of_names()
    {
        string text = Fresh();
        Hooks.Answers[text] = Route("Гравитация", "Луна");

        await OkAsync(await AskAsync(text, null));

        Assert.Empty(Hooks.LockAlls);
    }

    private sealed class Barrier2
    {
        private readonly TaskCompletionSource _both = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _arrived;

        public bool BothArrived => _both.Task.IsCompletedSuccessfully;

        public async Task ArriveAsync()
        {
            if (Interlocked.Increment(ref _arrived) == 2)
            {
                _both.TrySetResult();
            }

            await _both.Task.WaitAsync(TimeSpan.FromSeconds(30));
        }
    }
}
