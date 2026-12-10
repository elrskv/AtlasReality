using System.Text.RegularExpressions;

namespace Atlas.Application.Features.Stars;

/// <summary>
/// The text of a card as it is read. The cards keep their links inline, <c>[[target|label]]</c> or <c>[[target]]</c>: the
/// reconciliation reads them from the stored text, so it stays as written. The reader gets the words only (BUG-008).
/// </summary>
public static partial class CardText
{
    /// <summary>
    /// Replaces each link by its label, or by its target when it has none or the label is empty or blank; text without links comes back
    /// as it is.
    /// </summary>
    /// <param name="body">The stored card text.</param>
    public static string ForDisplay(string body) => Link().Replace(body, Words);

    private static string Words(Match link)
    {
        string label = link.Groups["label"].Value;
        return string.IsNullOrWhiteSpace(label) ? link.Groups["target"].Value : label;
    }

    /// <summary>A link: no brackets inside, an optional label after the first bar.</summary>
    [GeneratedRegex(@"\[\[(?<target>[^\[\]|]+)(?:\|(?<label>[^\[\]]*))?\]\]")]
    private static partial Regex Link();
}
