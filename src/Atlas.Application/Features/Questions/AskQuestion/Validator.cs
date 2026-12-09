using Atlas.Application.Common.Input;
using FluentValidation;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>The question must not be empty once the control characters and spaces are cleaned off.</summary>
internal sealed class Validator : AbstractValidator<Command>
{
    public Validator() => RuleFor(c => c.Question)
        .Must(text => HumanText.Clean(text, QuestionAnswering.MaxQuestion).Length > 0)
        .WithMessage("Вопрос пуст.");
}
