using Atlas.Application.Common.Errors;
using FluentValidation;
using FluentValidation.Results;
using MediatR;

namespace Atlas.Application.Common.Pipeline;

/// <summary>
/// Runs the validators of a request (<c>Validator.cs</c> next to the command or query) before its handler.
/// The first failure becomes <see cref="InvalidInputException"/>, so the answer is the same 400 as for any bad input.
/// </summary>
internal sealed class ValidationBehavior<TRequest, TResponse>(IEnumerable<IValidator<TRequest>> validators)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    /// <summary>Validates the request, then runs the rest of the pipeline.</summary>
    /// <param name="request">The command or query being handled.</param>
    /// <param name="next">The rest of the pipeline and the handler.</param>
    /// <param name="cancellationToken">Cancels validation and the handler.</param>
    /// <exception cref="InvalidInputException">A validator refused the request.</exception>
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        var context = new ValidationContext<TRequest>(request);
        foreach (IValidator<TRequest> validator in validators)
        {
            ValidationResult result = await validator.ValidateAsync(context, cancellationToken);
            if (!result.IsValid)
            {
                // Only the first message goes out: the client fixes one thing at a time, and the text is for a person (section 101).
                throw new InvalidInputException(result.Errors[0].ErrorMessage);
            }
        }
        return await next(cancellationToken);
    }
}
