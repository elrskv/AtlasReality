using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.GetQuestion;

internal sealed class Handler(IQuestionReader reader) : IQueryHandler<Query, QuestionView>
{
    public async Task<QuestionView> Handle(Query query, CancellationToken ct) =>
        await reader.ReadAsync(query.Id, ct) ?? throw new NotFoundException($"Вопроса {query.Id} нет.");
}
