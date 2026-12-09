using System.ComponentModel.DataAnnotations;

namespace Atlas.Application.Features.Questions.AskQuestion;

internal sealed record Request([Required, StringLength(QuestionAnswering.MaxQuestion)] string Question);
