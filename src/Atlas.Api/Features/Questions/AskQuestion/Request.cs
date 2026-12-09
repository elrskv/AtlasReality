using System.ComponentModel.DataAnnotations;
using Atlas.Application.Features.Questions.AskQuestion;

namespace Atlas.Api.Features.Questions.AskQuestion;

/// <summary>Body of <c>POST /api/questions</c>.</summary>
/// <param name="Question">What the author asks; up to 1000 characters.</param>
/// <example>
/// { "question": "Почему небо голубое?" }
/// </example>
internal sealed record Request([Required, StringLength(Command.MaxQuestionLength)] string Question);
