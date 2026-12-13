using System.ComponentModel.DataAnnotations;

namespace Atlas.Application.Features.Cards;

/// <summary>
/// Settings of the second pass of the cards, section <c>Atlas:Verification</c>. Checked at start: a wrong value stops the service
/// (backend standard, section 10).
/// </summary>
public sealed class VerificationOptions : IValidatableObject
{
    /// <summary>Name of the configuration section.</summary>
    public const string Section = "Atlas:Verification";

    /// <summary>The cap used when the setting is absent.</summary>
    public const int DefaultDailyCap = 20;

    /// <summary>
    /// How many checks the service starts in a local day. The checks spend the subscription of the author, so the number is a cap, not
    /// a target; 0 turns the second pass off (the cards wait as <c>deferred</c>).
    /// </summary>
    public int DailyCap { get; init; } = DefaultDailyCap;

    /// <summary>
    /// The range is checked here and not by <c>[Range]</c>: the options validation generator drops the message of an attribute, and the
    /// error must name the setting.
    /// </summary>
    /// <param name="validationContext">Not used.</param>
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (DailyCap < 0)
        {
            yield return new ValidationResult($"Atlas:Verification:DailyCap must not be negative, not {DailyCap}.", [nameof(DailyCap)]);
        }
    }
}
