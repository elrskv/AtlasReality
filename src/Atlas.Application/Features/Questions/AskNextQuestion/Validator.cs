using FluentValidation;

namespace Atlas.Application.Features.Questions.AskNextQuestion;

/// <summary>One of the three suggested questions: the number is from 1 to 3.</summary>
internal sealed class Validator : AbstractValidator<Command>
{
    public Validator()
    {
        RuleFor(c => c.N)
            .InclusiveBetween(1, 3)
            .WithMessage("Следующих вопросов три: номер от 1 до 3.");
    }
}
