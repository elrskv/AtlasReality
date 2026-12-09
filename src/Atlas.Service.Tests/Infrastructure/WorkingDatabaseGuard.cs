namespace Atlas.Service.Tests.Infrastructure;

/// <summary>Tests never touch the working database (section 35, spec B001, criterion 3).</summary>
internal static class WorkingDatabaseGuard
{
    public const string WorkingDatabase = "atlas_probe";

    /// <summary>Throws before any connection is opened if the tests are pointed at the working database.</summary>
    public static void Check(string database)
    {
        if (string.Equals(database.Trim(), WorkingDatabase, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException(
                $"The tests are pointed at the working database {WorkingDatabase}. They refuse to run: tests use a copy (atlas_test).");
    }
}
