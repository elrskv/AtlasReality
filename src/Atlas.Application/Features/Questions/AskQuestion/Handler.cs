using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Input;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Domain;

namespace Atlas.Application.Features.Questions.AskQuestion;

internal sealed class Handler(IQuestionAnswering answering, IAtlasDb db, TimeProvider time)
    : ICommandHandler<Command, Result<QuestionView>>
{
    public async Task<Result<QuestionView>> Handle(Command command, CancellationToken ct)
    {
        var text = HumanText.Clean(command.Question, QuestionAnswering.MaxQuestion);
        if (text.Length == 0)
            return new Failure(ProblemCode.InvalidInput, "Вопрос пуст.");

        var answered = await answering.AnswerAsync(text, ct);
        if (!answered.IsOk)
            return answered.Failure!;

        var question = new Question { Body = text };
        db.Questions.Add(question);
        var steps = answering.Attach(db, question, answered.Value, time.GetUtcNow());
        await db.SaveChangesAsync(ct);
        return answering.View(question, answered.Value, steps);
    }
}
