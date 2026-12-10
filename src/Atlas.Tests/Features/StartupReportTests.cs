using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>The log of the start names the database and whether the instance can write (spec B002, T10).</summary>
public sealed class StartupReportTests
{
    [Theory]
    [InlineData(false, "ForceDry False")]
    [InlineData(true, "ForceDry True")]
    public void The_start_writes_one_line_with_the_database_and_ForceDry(bool forceDry, string expected)
    {
        using var factory = new LogCapturingFactory(forceDry);

        _ = factory.Services;

        string line = Assert.Single(factory.Lines, l => l.StartsWith("Atlas service started", StringComparison.Ordinal));
        Assert.Contains($"database {TestSettings.TestDatabase}", line, StringComparison.Ordinal);
        Assert.Contains(expected, line, StringComparison.Ordinal);
    }
}
