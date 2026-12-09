using System.ComponentModel.DataAnnotations;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>Body of <c>POST /api/questions</c>.</summary>
/// <param name="Question">What the author asks; up to 1000 characters.</param>
/// <example>
/// { "question": "Почему небо голубое?" }
/// </example>
internal sealed record Request([Required, StringLength(QuestionAnswering.MaxQuestion)] string Question);
