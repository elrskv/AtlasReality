namespace Atlas.Application.Features.Questions;

/// <summary>Reads an asked question back, for <see cref="GetQuestion.Query"/>.</summary>
internal interface IQuestionReader
{
    /// <summary>The question with its route and next questions; null when there is no such asked question.</summary>
    Task<QuestionView?> ReadAsync(int id, CancellationToken ct);
}
