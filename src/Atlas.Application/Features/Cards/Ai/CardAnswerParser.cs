using Atlas.Application.Common.Errors;
using Atlas.Application.Features.Stars;

namespace Atlas.Application.Features.Cards.Ai;

/// <summary>
/// Strict reading of the AI's answer for a card (spec B003, "Написать карточку", step 5, points 1 and 2): one description with its
/// marks closed and the links that are usable. The reconciliation, the target that is the star itself and the limit of six come
/// later, in the handler.
/// </summary>
internal static class CardAnswerParser
{
    /// <summary>Reads the answer.</summary>
    /// <param name="text">What the model wrote; may carry a code fence or words around the JSON object.</param>
    /// <param name="familyCodes">The codes of <c>atlas.link_family</c> the request listed.</param>
    /// <exception cref="AiBadAnswerException">
    /// The object is missing, the description is empty or its marks are not closed, or no link is usable.
    /// </exception>
    public static CardAnswer Parse(string text, IReadOnlyCollection<string> familyCodes)
    {
        return AnswerReader.WithObject(text, (root, json) =>
        {
            string? description = AnswerReader.Text(root, "description", AnswerReader.MaxDescription) is { } raw
                ? AnswerReader.OneParagraph(raw)
                : null;
            if (description is not { Length: > 0 })
            {
                throw new AiBadAnswerException(MessageKey.AiCardNoDescription.With());
            }

            if (!CardText.IsBalanced(description))
            {
                throw new AiBadAnswerException(MessageKey.AiCardBrackets.With());
            }

            var dropped = new List<string>();
            List<CardAnswerLink> links = AnswerReader.Links(root, familyCodes, dropped);
            return links.Count == 0
                ? throw new AiBadAnswerException(MessageKey.AiCardNoLinks.With())
                : new CardAnswer(description, links, json, dropped);
        });
    }
}
