using Atlas.Application.Common.Errors;
using FluentValidation;
using FluentValidation.Results;
using MediatR;

namespace Atlas.Application.Common.Pipeline;

/// <summary>
/// Runs the validators of a request (the <c>Validator</c> in the file of the command or query) before its handler.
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
                // Only the first message goes out, so the body is the same 400 the handler gave before (ADR 0008, addendum 1).
                // A rule without WithMessageKey is a programming error: its default English text must not reach a client.
                throw new InvalidInputException(result.Errors[0].CustomState as Message
                    ?? throw new InvalidOperationException(
                        $"The rule for {result.Errors[0].PropertyName} has no message key: use WithMessageKey."));
            }
        }
        return await next(cancellationToken);
    }
}
