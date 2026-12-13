namespace Atlas.Application.Features.Cards;

/// <summary>
/// The one cleaning of the <c>corrections</c> of a check: the parser applies it when the answer is read, the card reader when a stored
/// answer is shown again, so that both agree on what the author sees.
/// </summary>
public static class VerifyCorrections
{
    /// <summary>Most corrections kept; the rest are dropped, they are only for the reader.</summary>
    public const int Max = 20;

    /// <summary>Longest correction kept; a longer one is cut.</summary>
    public const int MaxLength = 300;

    /// <summary>Trims each correction, drops the empty ones, cuts the long ones and keeps the first twenty.</summary>
    /// <param name="corrections">The strings the model wrote, in its order.</param>
    /// <returns>The corrections to keep and show.</returns>
    public static List<string> Normalise(IEnumerable<string> corrections)
    {
        var kept = new List<string>();
        foreach (string raw in corrections)
        {
            string correction = raw.Trim();
            if (correction.Length > 0 && kept.Count < Max)
            {
                kept.Add(correction.Length > MaxLength ? correction[..MaxLength] : correction);
            }
        }

        return kept;
    }
}
