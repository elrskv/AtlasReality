using Atlas.Application.Common.Input;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Domain;
using Microsoft.Extensions.Options;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>
/// Handler of <see cref="Command"/>: one AI call, reconciliation of the route names, then one write of everything (spec B001, scenarios 1
/// and 2).
/// </summary>
internal sealed class Handler(IQuestionAnswering answering, IAtlasDb db, TimeProvider time, IOptions<QuestionOptions> options)
    : ICommandHandler<Command, QuestionView>
{
    /// <summary>Asks the AI, reconciles the names it gave and writes the question with its answer, route and next questions.</summary>
    /// <param name="command">The question.</param>
    /// <param name="ct">Cancels the work; the endpoint passes the application-stopping token (section 60).</param>
    public async Task<QuestionView> Handle(Command command, CancellationToken ct)
    {
        // The validator has already refused a question that is too long or empty after cleaning, so the cleaning cuts nothing.
        string text = HumanText.Clean(command.Question, options.Value.MaxLength);

        // No transaction yet: the AI takes seconds and nothing may be held open meanwhile (backend standard, section 7).
        Answered answered = await answering.AnswerAsync(text, ct);

        var question = new Question { Body = text };
        db.Questions.Add(question);
        // One SaveChanges is one implicit transaction: the question, the generation, the route and the new knowledge are all or nothing.
        IReadOnlyList<(RouteStep Step, Reconciliation Reconciliation)> steps = answering.Attach(question, answered, time.GetUtcNow());
        await db.SaveChangesAsync(ct);
        return answering.View(question, answered, steps);
    }
}
