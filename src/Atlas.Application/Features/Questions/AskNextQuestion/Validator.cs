using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Pipeline;
using FluentValidation;

namespace Atlas.Application.Features.Questions.AskNextQuestion;

/// <summary>One of the three suggested questions: the number is from 1 to 3.</summary>
internal sealed class Validator : AbstractValidator<Command>
{
    /// <summary>Declares the rule for the number of the suggestion.</summary>
    public Validator()
    {
        // The check is here and not on the route constraint: a number outside 1..3 must be the same 400 as any other bad input (ADR 0008).
        RuleFor(c => c.N)
            .InclusiveBetween(1, 3)
            .WithMessageKey(MessageKey.NextQuestionNumber.With());
    }
}
