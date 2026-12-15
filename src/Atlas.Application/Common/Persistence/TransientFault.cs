using System.Data.Common;
using Microsoft.EntityFrameworkCore.Storage;

namespace Atlas.Application.Common.Persistence;

/// <summary>Tells a fault of the connection to the database, which waiting may cure, from every other fault.</summary>
internal static class TransientFault
{
    /// <summary>
    /// A fault of the connection or of the server that waiting may cure: the network's, a timeout, the retries of EF Core given up, a
    /// driver exception the driver itself calls transient, or a server that is going down or starting (the classes <c>08</c> and the
    /// codes <c>57P01</c>, <c>57P02</c>, <c>57P03</c>); also when it is the cause of the exception given. A permanent error of the
    /// database (a refused right, a broken query) is not one.
    /// </summary>
    /// <param name="exception">What was thrown.</param>
    public static bool Is(Exception exception)
    {
        if (exception is DbException database)
        {
            return database.IsTransient || ServerIsAway(database.SqlState) || (database.InnerException is { } cause && Is(cause));
        }

        if (exception is IOException or TimeoutException or RetryLimitExceededException)
        {
            return true;
        }

        return exception.InnerException is { } inner && Is(inner);
    }

    private static bool ServerIsAway(string? sqlState) =>
        sqlState is not null && (sqlState.StartsWith("08", StringComparison.Ordinal) || sqlState is "57P01" or "57P02" or "57P03");
}
