using Atlas.Application.Common.Errors;
using FluentValidation;

namespace Atlas.Application.Common.Pipeline;

/// <summary>Names the message of a failed rule by a key, not by a text (ADR 0009).</summary>
public static class MessageRules
{
    /// <summary>
    /// The message the rule gives when it fails; it goes into <c>CustomState</c> and <see cref="ValidationBehavior{TRequest,TResponse}"/>
    /// moves it into <see cref="InvalidInputException"/>. Use it instead of <c>WithMessage</c>: a text would bypass the resources.
    /// </summary>
    /// <param name="rule">The rule.</param>
    /// <param name="message">The key and its values: <c>MessageKey.QuestionTooLong.With(max)</c>.</param>
    public static IRuleBuilderOptions<T, TProperty> WithMessageKey<T, TProperty>(
        this IRuleBuilderOptions<T, TProperty> rule, Message message) => rule.WithState(_ => message);
}
