using Atlas.Application.Common.Input;
using FluentValidation;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>The question must not be empty once the control characters and spaces are cleaned off.</summary>
internal sealed class Validator : AbstractValidator<Command>
{
    /// <summary>Declares the rule for the question text.</summary>
    public Validator()
    {
        // Cleaning can empty a text that only looks full (control characters, spaces); the attributes of Request cannot see that (TD-09).
        RuleFor(c => c.Question)
            .Cascade(CascadeMode.Stop)
            .NotNull().WithMessage("Вопрос пуст.")
            .Must(text => HumanText.Clean(text, QuestionAnswering.MaxQuestion).Length > 0)
            .WithMessage("Вопрос пуст.");
    }
}
