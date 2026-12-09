using Atlas.Application.Common.Pipeline;

namespace Atlas.Api.Platform.Endpoints;

/// <summary>How an address asks for a dry run.</summary>
internal static class WriteModeExtensions
{
    /// <summary>A write address asks for a dry run with <c>dry=true</c>; <c>Atlas:ForceDry</c> makes every write one.</summary>
    /// <param name="mode">The mode of the current request.</param>
    /// <param name="dry">The <c>dry</c> query parameter; null or false leaves the mode as it is (it may already be forced).</param>
    public static void Request(this WriteMode mode, bool? dry)
    {
        if (dry == true)
        {
            mode.IsDry = true;
        }
    }
}
