namespace Atlas.Application.Common.Pipeline;

internal static class WriteModeExtensions
{
    /// <summary>A write address asks for a dry run with <c>dry=true</c>; <c>Atlas:ForceDry</c> makes every write one.</summary>
    public static void Request(this WriteMode mode, bool? dry)
    {
        if (dry == true)
            mode.IsDry = true;
    }
}
