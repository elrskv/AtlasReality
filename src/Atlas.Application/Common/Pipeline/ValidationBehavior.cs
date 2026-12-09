using Atlas.Application.Common.Errors;
using FluentValidation;
using MediatR;

namespace Atlas.Application.Common.Pipeline;

/// <summary>
/// Runs the validators of a request (<c>Validator.cs</c> next to the command or query) before its handler.
/// The first failure becomes <see cref="InvalidInputException"/>, so the answer is the same 400 as for any bad input.
/// </summary>
internal sealed class ValidationBehavior<TRequest, TResponse>(IEnumerable<IValidator<TRequest>> validators)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        var context = new ValidationContext<TRequest>(request);
        foreach (var validator in validators)
        {
            var result = await validator.ValidateAsync(context, cancellationToken);
            if (!result.IsValid)
            {
                throw new InvalidInputException(result.Errors[0].ErrorMessage);
            }
        }
        return await next(cancellationToken);
    }
}
