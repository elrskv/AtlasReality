namespace Atlas.Tests.Infrastructure;

/// <summary>Tests never touch the working database (section 35, spec B001, criterion 3).</summary>
internal static class WorkingDatabaseGuard
{
    public const string WorkingDatabase = "atlas_probe";

    /// <summary>The one database the tests run on: made from atlas_seed by New-Copy.ps1.</summary>
    public const string TestDatabase = "atlas_test";

    /// <summary>The comment New-Copy.ps1 puts on every copy it makes; the working database has none.</summary>
    public const string CopyMark = "copy of atlas_seed made by New-Copy.ps1";

    /// <summary>
    /// Throws before any connection is opened unless the database is exactly <c>atlas_test</c>: no trimming, no case folding
    /// (spec B001, criterion 3).
    /// </summary>
    public static void Check(string database)
    {
        if (string.Equals(database, WorkingDatabase, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"The tests are pointed at the working database {WorkingDatabase}. They refuse to run: tests use a copy (atlas_test).");
        }
        // Not only "not the working one": a renamed working database must not pass either.
        if (!string.Equals(database, TestDatabase, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"The tests are pointed at '{database}'. They run only on the copy {TestDatabase} (src/tools/New-Copy.ps1 -Name " +
                    $"{TestDatabase}).");
        }
    }

    /// <summary>
    /// Throws unless the comment of the connected database is the mark of a copy: the name alone is not proof, a working
    /// database renamed to <c>atlas_test</c> would pass it. Pure: the caller reads the comment.
    /// </summary>
    /// <param name="comment">The comment of the database; null when it has none.</param>
    public static void CheckMark(string? comment)
    {
        if (!string.Equals(comment, CopyMark, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"{TestDatabase} is not marked as a copy made by src/tools/New-Copy.ps1. The tests refuse to run. It may be a renamed " +
                    "working database: look at it by hand, do not drop it.");
        }
    }
}
