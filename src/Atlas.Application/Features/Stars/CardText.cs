using System.Text;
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
    public static string ForDisplay(string body) => Read(body).Text;

    /// <summary>
    /// The words of the stored text and the span of every link in them, in UTF-16 units (what <c>String.length</c> counts in
    /// JavaScript). A link without a usable target is kept as the words but gives no span.
    /// </summary>
    /// <param name="body">The stored card text.</param>
    public static CardWords Read(string body)
    {
        var words = new StringBuilder(body.Length);
        var mentions = new List<MentionSpan>();
        int copied = 0;
        foreach (Match link in Link().Matches(body))
        {
            words.Append(body, copied, link.Index - copied);
            copied = link.Index + link.Length;
            string target = link.Groups["target"].Value;
            string label = link.Groups["label"].Value;
            string shown = string.IsNullOrWhiteSpace(label) ? target : label;
            if (!string.IsNullOrWhiteSpace(shown))
            {
                mentions.Add(new MentionSpan(target.Trim(), words.Length, shown.Length));
            }

            words.Append(shown);
        }

        words.Append(body, copied, body.Length - copied);
        return new CardWords(words.ToString(), mentions);
    }

    /// <summary>
    /// True when every <c>[[</c> is closed by its own <c>]]</c> and there are no nested or extra double brackets: after the links
    /// are taken out no <c>[[</c> or <c>]]</c> is left, and no link has one more bracket stuck to it.
    /// </summary>
    /// <param name="body">The stored card text.</param>
    public static bool IsBalanced(string body)
    {
        int copied = 0;
        var rest = new StringBuilder(body.Length);
        foreach (Match link in Link().Matches(body))
        {
            int end = link.Index + link.Length;
            bool stuckBefore = link.Index > 0 && body[link.Index - 1] == '[';
            bool stuckAfter = end < body.Length && body[end] == ']';
            if (stuckBefore || stuckAfter)
            {
                return false;
            }

            rest.Append(body, copied, link.Index - copied);
            copied = end;
        }

        rest.Append(body, copied, body.Length - copied);
        string left = rest.ToString();
        return !left.Contains("[[", StringComparison.Ordinal) && !left.Contains("]]", StringComparison.Ordinal);
    }

    /// <summary>A link: no brackets inside, an optional label after the first bar.</summary>
    [GeneratedRegex(@"\[\[(?<target>[^\[\]|]+)(?:\|(?<label>[^\[\]]*))?\]\]")]
    private static partial Regex Link();
}
