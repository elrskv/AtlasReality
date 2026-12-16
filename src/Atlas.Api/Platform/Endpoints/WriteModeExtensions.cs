using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Pipeline;
using Atlas.Infrastructure.Persistence;

namespace Atlas.Api.Platform.Endpoints;

/// <summary>How an address asks for a dry run.</summary>
internal static class WriteModeExtensions
{
    /// <summary>
    /// A write address asks for a dry run with <c>dry=true</c>; <c>Atlas:ForceDry</c> makes every write one. A dry run is allowed only
    /// on a copy of the database: on any other the address refuses before any command starts (spec B001, clarification 29). The first
    /// line of an address, before the number of the submission is read.
    /// </summary>
    /// <param name="mode">The mode of the current request.</param>
    /// <param name="dry">The <c>dry</c> query parameter; null or false leaves the mode as it is (it may already be forced).</param>
    /// <param name="copy">Tells whether the database carries the mark of a copy.</param>
    /// <param name="cancellationToken">Cancels the read of the mark.</param>
    /// <exception cref="DryRunForbiddenException">A dry run is asked and the database is not a copy.</exception>
    public static async Task RequestAsync(this WriteMode mode, bool? dry, IDatabaseCopy copy, CancellationToken cancellationToken)
    {
        if (dry != true)
        {
            return;
        }

        if (!await copy.IsCopyAsync(cancellationToken))
        {
            throw new DryRunForbiddenException();
        }

        mode.IsDry = true;
    }
}
