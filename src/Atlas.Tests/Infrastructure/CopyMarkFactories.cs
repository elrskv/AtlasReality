using Atlas.Infrastructure.Persistence;
using Atlas.Tests.Infrastructure.Gates;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The comment of the database the service believes it is connected to. The test database <c>atlas_test</c> carries the mark of a copy,
/// so "a database without the mark" is played by this source in its place: tests never touch the working database (section 35).
/// </summary>
public sealed class CopyMarkProbe : ICopyMarkSource
{
    private int _reads;
    private int _failures;

    /// <summary>What the database "says": null is a database without a comment, like the working one.</summary>
    public string? Comment { get; set; }

    /// <summary>How many times the comment was read.</summary>
    public int Reads => Volatile.Read(ref _reads);

    /// <summary>The next <paramref name="count"/> reads fail: the database cannot be reached.</summary>
    /// <param name="count">How many reads fail.</param>
    public void FailNext(int count) => Volatile.Write(ref _failures, count);

    /// <inheritdoc />
    public Task<string?> ReadAsync(CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _reads);
        if (Volatile.Read(ref _failures) > 0)
        {
            Interlocked.Decrement(ref _failures);
            return Task.FromException<string?>(new InvalidOperationException("the comment of the database cannot be read (the test)"));
        }

        return Task.FromResult(Comment);
    }

    /// <summary>Puts the probe in the place of the source of the service.</summary>
    /// <param name="services">The services of the service under test.</param>
    /// <param name="probe">The probe to use.</param>
    internal static void Replace(IServiceCollection services, CopyMarkProbe probe)
    {
        services.RemoveAll<ICopyMarkSource>();
        services.AddSingleton<ICopyMarkSource>(probe);
    }
}

/// <summary>The service under test on a database without the mark of a copy (the comment is null until a test changes it).</summary>
public sealed class NoMarkFactory : AtlasFactory
{
    /// <summary>What the service reads as the comment of its database.</summary>
    public CopyMarkProbe Mark { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => CopyMarkProbe.Replace(services, Mark));
    }
}

/// <summary>The gated service (the AI of the test, the points a test stops at) on a database without the mark of a copy.</summary>
public sealed class NoMarkGatedFactory : GatedFactory
{
    /// <summary>What the service reads as the comment of its database.</summary>
    public CopyMarkProbe Mark { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => CopyMarkProbe.Replace(services, Mark));
    }
}

/// <summary>
/// An instance with <c>Atlas:ForceDry=true</c> whose database says what a test makes it say; its log is kept, since a refused start
/// is shown there. The host starts at the first use (<c>CreateClient</c>): a refused start throws there.
/// </summary>
public sealed class ForceDryProbeFactory : AtlasFactory
{
    private readonly CapturingLogProvider _log = new();

    /// <summary>What the service reads as the comment of its database.</summary>
    public CopyMarkProbe Mark { get; } = new();

    /// <summary>The lines of the log with their levels.</summary>
    internal IReadOnlyList<(LogLevel Level, string Message)> Entries => _log.Entries();

    protected override IReadOnlyDictionary<string, string?> Extra => new Dictionary<string, string?> { ["Atlas:ForceDry"] = "true" };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureLogging(logging => logging.AddProvider(_log));
        builder.ConfigureTestServices(services => CopyMarkProbe.Replace(services, Mark));
    }
}
