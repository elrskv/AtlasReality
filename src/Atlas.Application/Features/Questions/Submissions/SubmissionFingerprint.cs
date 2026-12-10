using System.Security.Cryptography;
using System.Text;
using Atlas.Domain;

namespace Atlas.Application.Features.Questions.Submissions;

/// <summary>
/// The fingerprint of a submission (spec B001, clarification 17; ADR 0010, addenda 2 and 3): <c>v1:</c> and 64 lower-case hexadecimal
/// characters of the SHA-256 of the UTF-8 form of the submission (<see cref="SubmissionForm"/>, without the version). A stored
/// fingerprint is compared by the version it carries, so a later version does not make the old records mismatch.
/// </summary>
internal static class SubmissionFingerprint
{
    private const string V1 = "v1:";

    /// <summary>The fingerprint of the current version, as it is stored.</summary>
    /// <param name="form">What the submission asks.</param>
    public static string Of(SubmissionForm form) => V1 + HashOf(form);

    /// <summary>
    /// Whether a stored fingerprint is the fingerprint of this form, computed by the version the stored one carries. An unknown version
    /// does not match: the record is then treated as another question, never as this one.
    /// </summary>
    /// <param name="stored">The fingerprint as stored, <c>v&lt;n&gt;:&lt;hex&gt;</c>.</param>
    /// <param name="form">What the submission asks now.</param>
    public static bool Matches(string? stored, SubmissionForm form)
    {
        return stored is not null && stored.StartsWith(V1, StringComparison.Ordinal)
            && string.Equals(stored, Of(form), StringComparison.Ordinal);
    }

    /// <summary>Gives the row the number and the fingerprint of the submission, when the command carries a number.</summary>
    /// <param name="command">The submission.</param>
    /// <param name="question">The row that becomes the asked question.</param>
    public static void Stamp(ISubmittedCommand command, Question question)
    {
        if (command.SubmissionId is { } id)
        {
            question.SubmissionId = id;
            question.SubmissionFingerprint = Of(command.Form);
        }
    }

    private static string HashOf(SubmissionForm form) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(form.Preimage)));
}
