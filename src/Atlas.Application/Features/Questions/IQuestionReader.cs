namespace Atlas.Application.Features.Questions;

/// <summary>Reads an asked question back, for <see cref="GetQuestion.Query"/>.</summary>
internal interface IQuestionReader
{
    /// <summary>The question with its route and next questions; null when there is no such asked question.</summary>
    /// <param name="id">The question id.</param>
    /// <param name="ct">Cancels the reads.</param>
    Task<QuestionView?> ReadAsync(int id, CancellationToken ct);
}
