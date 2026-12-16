using System.Data.Common;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Atlas.Tests.Infrastructure;

/// <summary>Counts the SQL commands a context sends: a test that a reader does a fixed number of queries whatever the data.</summary>
internal sealed class CommandCounter : DbCommandInterceptor
{
    private int _count;

    /// <summary>Commands sent so far.</summary>
    public int Count => Volatile.Read(ref _count);

    /// <summary>A read context on the test copy that counts its commands.</summary>
    public AtlasReadDbContext ReadContext()
    {
        DbContextOptionsBuilder<AtlasReadDbContext> options = new();
        options.UseAtlas(TestSettings.Db(TestSettings.Build()).ConnectionString(TestSettings.ServiceContentRoot));
        options.UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking);
        options.AddInterceptors(this);
        return new AtlasReadDbContext(options.Options);
    }

    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command,
        CommandEventData eventData,
        InterceptionResult<DbDataReader> result,
        CancellationToken cancellationToken = default)
    {
        Interlocked.Increment(ref _count);
        return ValueTask.FromResult(result);
    }

    public override InterceptionResult<DbDataReader> ReaderExecuting(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result)
    {
        Interlocked.Increment(ref _count);
        return result;
    }
}
