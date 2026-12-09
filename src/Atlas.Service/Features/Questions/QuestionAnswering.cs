using Atlas.Service.Ai;
using Atlas.Service.Data;
using Atlas.Service.Domain;
using Atlas.Service.Domain.Codes;
using Atlas.Service.Domain.Reconciling;
using Atlas.Service.Platform.Errors;
using Microsoft.EntityFrameworkCore;

namespace Atlas.Service.Features.Questions;

/// <summary>
/// What asking a question and asking a next question share (plan B001, "Вопрос"): one AI call and reconciliation outside any
/// transaction, then rows added to the write context for one <c>SaveChanges</c> (backend standard, sections 7-8).
/// </summary>
internal sealed class QuestionAnswering(IAiGateway ai, NameReconciler reconciler, AtlasReadDbContext read)
{
    public const int MaxQuestion = 1000;

    public async Task<Result<Answered>> AnswerAsync(string question, CancellationToken ct)
    {
        var reply = await ai.AskAsync(RoutePrompt.For(question), ct);
        if (!reply.IsOk)
            return reply.Failure!;
        var route = RouteAnswerParser.Parse(reply.Value.Text);
        if (!route.IsOk)
            return route.Failure!;

        var resolutions = await reconciler.ResolveAsync([.. route.Value.Route.Select(s => s.Name)], ct);
        var ids = resolutions.Where(r => r.KnowledgeId is not null).Select(r => r.KnowledgeId!.Value).Distinct().ToArray();
        var titles = await read.Knowledge.Where(k => ids.Contains(k.Id)).ToDictionaryAsync(k => k.Id, k => k.Title, ct);
        return new Answered(reply.Value, route.Value, resolutions, titles);
    }

    /// <summary>
    /// Adds the call, the answer, the reconciliation, the route, the knowledge created for unknown names and the three
    /// next questions. <paramref name="question"/> is a new row or a suggested one being asked now.
    /// </summary>
    public static IReadOnlyList<(RouteStep Step, Reconciliation Reconciliation)> Attach(
        AtlasDbContext db, Question question, Answered answered, DateTimeOffset now)
    {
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

        var created = new Dictionary<string, Knowledge>(StringComparer.Ordinal);
        var steps = new List<(RouteStep, Reconciliation)>();
        for (var i = 0; i < answered.Resolutions.Count; i++)
        {
            var resolution = answered.Resolutions[i];
            Knowledge? fresh = null;
            if (resolution.Outcome == ReconciliationOutcome.Created && !created.TryGetValue(resolution.Name, out fresh))
            {
                // Outside the registry: no article, no kind (section 28).
                fresh = new Knowledge { Title = resolution.Name, Origin = KnowledgeOrigin.Ai };
                db.Knowledge.Add(fresh);
                db.Names.Add(new KnowledgeName { Knowledge = fresh, Name = resolution.Name, Norm = resolution.Norm!, Source = NameSource.Ai });
                created[resolution.Name] = fresh;
            }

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

        foreach (var next in answered.Route.Next)
            db.Questions.Add(new Question { Body = next, Parent = question, Generation = generation });
        return steps;
    }

    /// <summary>The answer as the client sees it, built from what was written (a dry run rolls the rows back afterwards).</summary>
    public static QuestionView View(Question question, Answered answered, IReadOnlyList<(RouteStep Step, Reconciliation Reconciliation)> steps) => new(
        question.Id,
        question.Body,
        answered.Route.Answer,
        Verification.AiCreated,
        [.. steps.Select(s =>
        {
            var id = s.Step.Knowledge?.Id ?? s.Step.KnowledgeId!.Value;
            var name = s.Step.Knowledge?.Title ?? answered.Titles[id];
            return new RouteStepView(id, name, s.Reconciliation.Said, s.Step.Why ?? "", s.Reconciliation.Outcome);
        })],
        answered.Route.Next,
        question.AskedAt!.Value);
}
