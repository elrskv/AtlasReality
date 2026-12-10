using Atlas.Application.Common.Errors;

namespace Atlas.Api.Features.Questions;

/// <summary>
/// The <c>Idempotency-Key</c> header of the two addresses that ask a question: the number of the submission (spec B001, clarification 17).
/// Reading the form of the request, it is done by the address before the mediator.
/// </summary>
internal static class SubmissionHeader
{
    /// <summary>The name of the header.</summary>
    public const string Name = "Idempotency-Key";

    /// <summary>The number from the header: null when the header is absent; a UUID in its usual form, in any letter case.</summary>
    /// <param name="value">The value of the header, null when the request has none.</param>
    /// <exception cref="InvalidInputException">The value is not a UUID.</exception>
    public static Guid? Parse(string? value)
    {
        if (value is null)
        {
            return null;
        }

        return Guid.TryParseExact(value, "D", out Guid id) ? id : throw new InvalidInputException(MessageKey.SubmissionIdInvalid.With());
    }
}
