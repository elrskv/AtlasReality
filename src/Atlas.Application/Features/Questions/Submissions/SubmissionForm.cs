using System.Globalization;

namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>
/// What a submission asks, in one form for both addresses that ask a question: <c>own:&lt;text&gt;</c> for a question the author typed,
/// <c>next:&lt;id&gt;:&lt;n&gt;</c> for one of the three suggested questions (spec B001, clarification 17). The fingerprint is a hash of
/// this form, so a retry is recognised whichever address it comes through.
/// </summary>
public sealed class SubmissionForm
{
    private SubmissionForm(string preimage) => Preimage = preimage;

    /// <summary>The form the hash is taken of, without the version prefix: the version lives only in the stored fingerprint.</summary>
    internal string Preimage { get; }

    /// <summary>The form of a question the author typed; the text is brought to its canonical form (<see
    /// cref="SubmissionText"/>).</summary>
    /// <param name="text">The text as it came in the request; null counts as empty.</param>
    public static SubmissionForm Own(string? text) => new("own:" + SubmissionText.Canonical(text ?? ""));

    /// <summary>The form of a suggested question: the question it was suggested after and its number there.</summary>
    /// <param name="questionId">The question whose answer suggested the next ones.</param>
    /// <param name="n">Which of the three, counted from 1.</param>
    public static SubmissionForm Next(int questionId, int n) =>
        new(string.Create(CultureInfo.InvariantCulture, $"next:{questionId}:{n}"));
}
