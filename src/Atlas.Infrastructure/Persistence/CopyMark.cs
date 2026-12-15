namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// The mark of a copy: the comment of the database that <c>src/tools/New-Copy.ps1</c> puts on every copy it makes (spec B001,
/// clarification 27). The working database and <c>atlas_seed</c> have none. The same text is in the script and in the guard of the
/// tests; a test ties the three together.
/// </summary>
internal static class CopyMark
{
    /// <summary>The comment of a copy, exactly.</summary>
    public const string Text = "copy of atlas_seed made by New-Copy.ps1";

    /// <summary>True when the comment is the mark: compared by ordinal value, without trimming and without folding case.</summary>
    /// <param name="comment">The comment of the database; null when it has none.</param>
    public static bool Is(string? comment) => string.Equals(comment, Text, StringComparison.Ordinal);
}
