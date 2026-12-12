namespace Atlas.Application.Features.Cards.Ai;

/// <summary>
/// The answer of a check cannot be used. The client never sees it: the check runs in the background, the card stays "created by AI"
/// and the card is marked <c>failed</c>. The text is English, for the log (plan B003, "Ошибки и ресурсы").
/// </summary>
internal sealed class BadVerifyAnswerException : Exception
{
    /// <summary>The answer is unusable for the reason in <paramref name="message"/>.</summary>
    /// <param name="message">What is wrong, in English.</param>
    /// <param name="inner">The parser error, if any.</param>
    public BadVerifyAnswerException(string message, Exception? inner = null)
        : base(message, inner)
    {
    }
}
