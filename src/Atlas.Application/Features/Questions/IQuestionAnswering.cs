using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Persistence;
using Atlas.Domain;

namespace Atlas.Application.Features.Questions;

/// <summary>
/// What asking a question and asking a next question share: the AI answer, its reconciliation and the rows written for it.
/// </summary>
internal interface IQuestionAnswering
{
    /// <summary>
    /// One AI call and reconciliation of the names it gave. Outside any transaction; writes nothing. Throws the AI exceptions.
    /// </summary>
    Task<Answered> AnswerAsync(string question, CancellationToken ct);

    /// <summary>
    /// Adds the call, the answer, the reconciliation, the route, the knowledge created for unknown names and the three
    /// next questions to <paramref name="db"/>. <paramref name="question"/> is a new row or a suggested one being asked now.
    /// </summary>
    IReadOnlyList<(RouteStep Step, Reconciliation Reconciliation)> Attach(IAtlasDb db, Question question, Answered answered, DateTimeOffset now);

    /// <summary>
    /// The answer as the client sees it, built from what was written (a dry run rolls the rows back afterwards).
    /// </summary>
    QuestionView View(Question question, Answered answered, IReadOnlyList<(RouteStep Step, Reconciliation Reconciliation)> steps);
}
