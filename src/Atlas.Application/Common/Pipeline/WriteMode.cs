namespace Atlas.Application.Common.Pipeline;

/// <summary>Whether this request may write. Set from <c>dry=true</c> or forced by the setting <c>Atlas:ForceDry</c> (section 55).</summary>
public sealed class WriteMode
{
    /// <summary>
    /// True when every command of this request is rolled back by <c>DryRunBehavior</c>. Scoped: one value per HTTP request.
    /// </summary>
    public bool IsDry { get; set; }
}
