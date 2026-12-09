using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.GetQuestion;

internal sealed class Handler(IQuestionReader reader) : IQueryHandler<Query, QuestionView?>
{
    public Task<QuestionView?> Handle(Query query, CancellationToken ct) => reader.ReadAsync(query.Id, ct);
}
