using System.ComponentModel.DataAnnotations;

namespace Atlas.Api.Features.Questions.AskQuestion;

/// <summary>Body of <c>POST /api/questions</c>.</summary>
/// <param name="Question">What the author asks.</param>
/// <example>
/// { "question": "Почему небо голубое?" }
/// </example>
// AllowEmptyStrings: the validator of the command refuses empty and blank text, after it has checked the length (spec B001, 9a); the
// attribute would call 2000 spaces "invalid" before the length is looked at. A missing question is still refused here.
internal sealed record Request([Required(AllowEmptyStrings = true)] string Question);
