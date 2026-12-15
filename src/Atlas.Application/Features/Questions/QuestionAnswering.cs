using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Persistence;
using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Domain.Reconciling;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Application.Features.Questions;

/// <summary>
/// What asking a question and asking a next question share (plan B001, "Вопрос"): one AI call and reconciliation outside any
/// transaction, then rows added to the write context for one <c>SaveChanges</c> (backend standard, sections 7-8).
/// </summary>
internal sealed class QuestionAnswering(
    IAiGateway ai, INameReconciler reconciler, INameSettling settling, IAtlasReadDb read, IAtlasDb db) : IQuestionAnswering
{
    /// <inheritdoc />
    public async Task<Answered> AnswerAsync(string question, CancellationToken ct)
    {
        // The route comes from the AI's memory without looking at the base; the base is consulted only afterwards (section 37).
        AiReply reply = await ai.AskAsync(RoutePrompt.For(question), ct);
        // The reply is untrusted: a form error throws AiBadAnswerException here, before anything is resolved or written.
        RouteAnswer route = RouteAnswerParser.Parse(reply.Text);

        // Reads only: unknown names come back without an id and are created by Attach in the writing transaction.
        IReadOnlyList<Resolution> resolutions = await reconciler.ResolveAsync([.. route.Route.Select(s => s.Name)], ct);
        // Titles of existing knowledge are read here, before the write, so View needs no query afterwards.
        int[] ids = resolutions.Where(r => r.KnowledgeId is not null).Select(r => r.KnowledgeId!.Value).Distinct().ToArray();
        Dictionary<int, string> titles = await read.Knowledge.Where(k => ids.Contains(k.Id)).ToDictionaryAsync(k => k.Id, k => k.Title, ct);
        return new Answered(reply, route, resolutions, titles);
    }

    /// <inheritdoc />
    public async Task<Answered> LockNewNamesAsync(IWriteTransaction transaction, Answered answered, CancellationToken ct)
    {
        NamesSettled settled = await settling.LockNewAsync(transaction, answered.Resolutions, ct);
        if (ReferenceEquals(settled.Resolutions, answered.Resolutions))
        {
            return answered;
        }

        var allTitles = new Dictionary<int, string>(answered.Titles);
        foreach ((int id, string title) in settled.Titles)
        {
            allTitles[id] = title;
        }

        return answered with { Resolutions = settled.Resolutions, Titles = allTitles };
    }

    /// <inheritdoc />
    public IReadOnlyList<(RouteStep Step, Reconciliation Reconciliation)> Attach(
        Question question, Answered answered, DateTimeOffset now)
    {
        // Everything below points at this one generation row: the question, the reconciliations, the next questions.
        var generation = new Generation
        {
            Purpose = GenerationPurpose.Route,
            Model = answered.Reply.Model,
            PromptVersion = RoutePrompt.Version,
            DurationMs = answered.Reply.DurationMs,
            RawOutput = answered.Reply.Raw,
        };
        db.Generations.Add(generation);
        question.Answer = answered.Route.Answer;
        question.Generation = generation;
        // PostgreSQL keeps microseconds: the answer shows the moment as it is stored.
        question.AskedAt = now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMicrosecond));

        // The same unknown name twice in one route is one new knowledge, not two (INameSettling.Materialize).
        IReadOnlyList<Knowledge?> made = settling.Materialize(answered.Resolutions);
        var steps = new List<(RouteStep, Reconciliation)>();
        for (int i = 0; i < answered.Resolutions.Count; i++)
        {
            Resolution resolution = answered.Resolutions[i];
            // fresh stays null for an existing knowledge: the step then holds only its id.
            Knowledge? fresh = made[i];

            var reconciliation = new Reconciliation
            {
                Generation = generation,
                Context = ReconciliationContext.Route,
                Said = resolution.Said,
                Outcome = resolution.Outcome,
                KnowledgeId = resolution.KnowledgeId,
                Knowledge = fresh,
            };
            var step = new RouteStep
            {
                Question = question,
                Position = (short)(i + 1),
                KnowledgeId = resolution.KnowledgeId,
                Knowledge = fresh,
                Reconciliation = reconciliation,
                Why = answered.Route.Route[i].Why,
            };
            db.Reconciliations.Add(reconciliation);
            db.RouteSteps.Add(step);
            steps.Add((step, reconciliation));
        }

        // The three suggestions are rows with no AskedAt: they become questions when the author asks one (AskNextQuestion).
        foreach (string next in answered.Route.Next)
        {
            db.Questions.Add(new Question { Body = next, Parent = question, Generation = generation });
        }

        return steps;
    }

    /// <inheritdoc />
    public QuestionView View(
        Question question, Answered answered, IReadOnlyList<(RouteStep Step, Reconciliation Reconciliation)> steps)
    {
        QuestionView view = new(
            question.Id,
            question.Body,
            answered.Route.Answer,
            // The AI wrote the answer and nobody checked it: the lowest rung of the ladder (constitution, article 10).
            Verification.AiCreated,
            [.. steps.Select(s => StepView(s.Step, s.Reconciliation, answered))],
            answered.Route.Next,
            question.AskedAt!.Value);
        return view;
    }

    private static RouteStepView StepView(RouteStep step, Reconciliation reconciliation, Answered answered)
    {
        // A knowledge created just now has no id before SaveChanges; after it, the entity carries it.
        int id = step.Knowledge?.Id ?? step.KnowledgeId!.Value;
        string name = step.Knowledge?.Title ?? answered.Titles[id];
        return new RouteStepView(id, name, reconciliation.Said, step.Why ?? "", reconciliation.Outcome);
    }
}
