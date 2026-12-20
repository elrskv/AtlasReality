namespace Atlas.Application.Features.Cards.Ai;

/// <summary>
/// Strict reading of the AI's answer to "propose links" (spec B004, step 5, point 1): the links that are usable. That none is usable
/// is not an error here: the handler raises it after the reconciliation and the selection, in the order of the spec.
/// </summary>
internal static class LinksAnswerParser
{
    /// <summary>Reads the answer.</summary>
    /// <param name="text">What the model wrote; may carry a code fence or words around the JSON object.</param>
    /// <param name="familyCodes">The codes of <c>atlas.link_family</c> the request listed.</param>
    /// <param name="onDrop">Told the reason of each link that was left out, for the log.</param>
    /// <exception cref="Atlas.Application.Common.Errors.AiBadAnswerException">There is no object, or it is not JSON.</exception>
    public static LinksAnswer Parse(string text, IReadOnlyCollection<string> familyCodes, Action<string> onDrop)
    {
        return AnswerReader.WithObject(text, (root, json) =>
        {
            var dropped = new List<string>();
            // The request has no list of candidates, so whatever the model wrote as the source, the link is its own: it is not believed.
            List<CardAnswerLink> links = [.. AnswerReader.Links(root, familyCodes, dropped).Select(l => l with { FromList = false })];
            dropped.ForEach(onDrop);
            return new LinksAnswer(links, json);
        });
    }
}
