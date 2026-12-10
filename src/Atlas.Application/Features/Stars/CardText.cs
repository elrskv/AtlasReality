using System.Text.RegularExpressions;

namespace Atlas.Application.Features.Stars;

/// <summary>
/// The text of a card as it is read. The cards keep their links inline, <c>[[target|label]]</c> or <c>[[target]]</c>: the
/// reconciliation reads them from the stored text, so it stays as written. The reader gets the words only (BUG-008).
/// </summary>
public static partial class CardText
{
    /// <summary>Replaces each link by its label, or by its target when it has none; text without links comes back as it is.</summary>
    /// <param name="body">The stored card text.</param>
    public static string ForDisplay(string body)
        => Link().Replace(body, m => m.Groups["label"].Success ? m.Groups["label"].Value : m.Groups["target"].Value);

    /// <summary>A link: no brackets inside, an optional label after the first bar.</summary>
    [GeneratedRegex(@"\[\[(?<target>[^\[\]|]+)(?:\|(?<label>[^\[\]]*))?\]\]")]
    private static partial Regex Link();
}
