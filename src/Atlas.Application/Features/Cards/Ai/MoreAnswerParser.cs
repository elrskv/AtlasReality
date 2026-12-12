using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards.Ai;

/// <summary>
/// Strict reading of the AI's answer for "more" (spec B003, "Ещё", step 4): a paragraph with its marks closed and the links that are
/// usable, none of them is also fine. How the paragraph is cut to the length of the card, and the limits of two and of eight, belong
/// to the handler (<see cref="MoreParagraph"/>).
/// </summary>
internal static class MoreAnswerParser
{
    /// <summary>Reads the answer.</summary>
    /// <param name="text">What the model wrote; may carry a code fence or words around the JSON object.</param>
    /// <param name="familyCodes">The codes of <c>atlas.link_family</c> the request listed.</param>
    /// <exception cref="AiBadAnswerException">The object is missing, the paragraph is empty or its marks are not closed.</exception>
    public static MoreAnswer Parse(string text, IReadOnlyCollection<string> familyCodes)
    {
        return AnswerReader.WithObject(text, (root, json) =>
        {
            string? paragraph = AnswerReader.Text(root, "paragraph", AnswerReader.MaxDescription) is { } raw
                ? AnswerReader.OneParagraph(raw)
                : null;
            if (paragraph is not { Length: > 0 })
            {
                throw new AiBadAnswerException(MessageKey.AiMoreNoParagraph.With());
            }

            if (!CardText.IsBalanced(paragraph))
            {
                throw new AiBadAnswerException(MessageKey.AiCardBrackets.With());
            }

            var dropped = new List<string>();
            return new MoreAnswer(paragraph, AnswerReader.Links(root, familyCodes, dropped), json, dropped);
        });
    }
}
