using System.Net;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 17 (spec B001 1.4, clarification 28, use case UC-2): an instance with <c>Atlas:ForceDry=true</c> reads the mark of a copy
/// when it starts, before it takes a request. On a database without the mark, or when the mark cannot be read, it does not start: the
/// log names the database and the cause, and no request is served (the host fails in <c>StartingAsync</c>, before the server). The
/// database without the mark is played by a probe in place of the source of the comment.
/// </summary>
public sealed class ForceDryStartTests
{
    private const string Database = "atlas_test";

    [Fact]
    public async Task An_instance_on_a_database_without_the_mark_does_not_start_and_the_log_names_the_database()
    {
        await using var factory = new ForceDryProbeFactory();
        factory.Mark.Comment = null;

        Exception refused = Assert.ThrowsAny<Exception>(() => factory.CreateClient());

        Assert.Contains("is not a copy", refused.ToString(), StringComparison.Ordinal);
        (LogLevel level, string message) = Assert.Single(factory.Entries, e => e.Level == LogLevel.Critical);
        Assert.Contains(Database, message, StringComparison.Ordinal);
        Assert.Contains("no mark of a copy", message, StringComparison.Ordinal);
        Assert.Equal(LogLevel.Critical, level);
        Assert.Equal(1, factory.Mark.Reads);
    }

    [Fact]
    public async Task An_instance_whose_mark_cannot_be_read_does_not_start_either()
    {
        await using var factory = new ForceDryProbeFactory();
        factory.Mark.FailNext(1);

        Exception refused = Assert.ThrowsAny<Exception>(() => factory.CreateClient());

        Assert.Contains("cannot be read", refused.ToString(), StringComparison.Ordinal);
        (_, string message) = Assert.Single(factory.Entries, e => e.Level == LogLevel.Critical);
        Assert.Contains(Database, message, StringComparison.Ordinal);
        Assert.Contains("cannot be read", message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_mark_that_differs_in_a_space_is_no_mark_and_the_instance_does_not_start()
    {
        await using var factory = new ForceDryProbeFactory();
        factory.Mark.Comment = "copy of atlas_seed made by New-Copy.ps1 ";

        Assert.ThrowsAny<Exception>(() => factory.CreateClient());
    }

    [Fact]
    public async Task An_instance_on_a_copy_starts_and_serves_requests_with_every_write_a_dry_run()
    {
        await using var factory = new ForceDryProbeFactory();
        factory.Mark.Comment = "copy of atlas_seed made by New-Copy.ps1";

        using HttpClient client = factory.CreateClient();
        HttpResponseMessage response = await client.GetAsync("/api/trail", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(1, factory.Mark.Reads);
        Assert.DoesNotContain(factory.Entries, e => e.Level == LogLevel.Critical);
    }

    [Fact]
    public async Task An_instance_without_force_dry_does_not_read_the_mark_at_start()
    {
        await using var factory = new NoMarkFactory();

        using HttpClient client = factory.CreateClient();
        HttpResponseMessage response = await client.GetAsync("/api/trail", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(0, factory.Mark.Reads);
    }
}
