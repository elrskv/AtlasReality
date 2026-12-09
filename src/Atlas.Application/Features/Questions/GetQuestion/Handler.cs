using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.GetQuestion;

/// <summary>Handler of <see cref="Query"/>: reads the question through <see cref="IQuestionReader"/>.</summary>
internal sealed class Handler(IQuestionReader reader) : IQueryHandler<Query, QuestionView>
{
    /// <summary>Reads the question or says there is none.</summary>
    /// <param name="query">Which question.</param>
    /// <param name="ct">Cancels the read.</param>
    /// <exception cref="NotFoundException">There is no such asked question.</exception>
    public async Task<QuestionView> Handle(Query query, CancellationToken ct) =>
        await reader.ReadAsync(query.Id, ct) ?? throw new NotFoundException($"Вопроса {query.Id} нет.");
}
