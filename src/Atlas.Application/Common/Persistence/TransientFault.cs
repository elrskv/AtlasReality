using System.Data.Common;
using Microsoft.EntityFrameworkCore.Storage;

namespace Atlas.Application.Common.Persistence;

/// <summary>Tells a fault of the connection to the database, which waiting may cure, from every other fault.</summary>
internal static class TransientFault
{
    /// <summary>
    /// A fault of the database or of the connection to it: the driver's, the network's, a timeout, or the retries of EF Core given up;
    /// also when it is the cause of the exception given.
    /// </summary>
    /// <param name="exception">What was thrown.</param>
    public static bool Is(Exception exception)
    {
        if (exception is DbException or IOException or TimeoutException or RetryLimitExceededException)
        {
            return true;
        }

        return exception.InnerException is { } inner && Is(inner);
    }
}
