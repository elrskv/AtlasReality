namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>A question written with a number of submission: what the number stands for and the question as the client sees it.</summary>
/// <param name="Fingerprint">The stored fingerprint, <c>v&lt;n&gt;:&lt;hex&gt;</c>.</param>
/// <param name="View">The answer, route and next questions, as <c>GET /api/questions/{id}</c> gives them.</param>
public sealed record SubmittedQuestion(string Fingerprint, QuestionView View);
