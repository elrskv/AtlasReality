using System.ComponentModel.DataAnnotations;

namespace Atlas.Application.Features.Questions;

/// <summary>
/// Settings of the questions the author asks, section <c>Atlas:Questions</c>. Checked at start: a wrong value stops the service
/// (backend standard, section 10; spec B001, clarification 9a).
/// </summary>
public sealed class QuestionOptions : IValidatableObject
{
    /// <summary>Name of the configuration section.</summary>
    public const string Section = "Atlas:Questions";

    /// <summary>The limit used when the setting is absent, and the one written into the committed OpenAPI description.</summary>
    public const int DefaultMaxLength = 1000;

    /// <summary>
    /// Longest question in characters, counted as <see cref="string.Length"/>: the same number is checked by the validator and written as
    /// <c>maxLength</c> in the OpenAPI description. The upper bound exists because the whole question goes into the AI request.
    /// </summary>
    public int MaxLength { get; init; } = DefaultMaxLength;

    /// <summary>
    /// The range is checked here and not by <c>[Range]</c>: the options validation generator drops the message of an attribute, and the
    /// error must name the setting.
    /// </summary>
    /// <param name="validationContext">Not used.</param>
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (MaxLength is < 1 or > 10000)
        {
            yield return new ValidationResult($"Atlas:Questions:MaxLength must be from 1 to 10000, not {MaxLength}.", [nameof(MaxLength)]);
        }
    }
}
