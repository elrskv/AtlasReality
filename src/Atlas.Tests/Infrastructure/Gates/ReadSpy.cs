using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>Calls <see cref="GateHooks.BeforeRead"/> before each query of the write context goes to the database.</summary>
internal sealed class ReadSpy(GateHooks hooks) : DbCommandInterceptor
{
    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command,
        CommandEventData eventData,
        InterceptionResult<DbDataReader> result,
        CancellationToken cancellationToken = default)
    {
        if (hooks.BeforeRead is { } before)
        {
            await before(cancellationToken);
        }

        return result;
    }
}
