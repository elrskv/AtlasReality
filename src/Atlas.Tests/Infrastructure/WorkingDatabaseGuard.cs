namespace Atlas.Tests.Infrastructure;

/// <summary>Tests never touch the working database (section 35, spec B001, criterion 3).</summary>
internal static class WorkingDatabaseGuard
{
    public const string WorkingDatabase = "atlas_probe";

    /// <summary>The one database the tests run on: made from atlas_seed by New-Copy.ps1.</summary>
    public const string TestDatabase = "atlas_test";

    /// <summary>Throws before any connection is opened if the tests are pointed at the working database.</summary>
    public static void Check(string database)
    {
        if (string.Equals(database.Trim(), WorkingDatabase, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                $"The tests are pointed at the working database {WorkingDatabase}. They refuse to run: tests use a copy (atlas_test).");
        }
        // Not only "not the working one": a renamed working database must not pass either.
        if (!string.Equals(database.Trim(), TestDatabase, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                $"The tests are pointed at {database}. They run only on the copy {TestDatabase} (src/tools/New-Copy.ps1 -Name " +
                    $"{TestDatabase}).");
        }
    }
}
