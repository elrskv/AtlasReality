using System.Text.RegularExpressions;

namespace Atlas.Application.Features.Cards;

/// <summary>The wording of a link kind as the card writes it: edges trimmed, repeated white space made one space.</summary>
internal static partial class LinkKindLabel
{
    /// <summary>Cleans the wording the AI wrote; the case stays as written, the comparison with the dictionary ignores it.</summary>
    /// <param name="label">What the AI wrote.</param>
    public static string Clean(string label) => Spaces().Replace(label, " ").Trim();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
