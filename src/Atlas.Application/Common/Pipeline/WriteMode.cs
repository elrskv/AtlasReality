namespace Atlas.Application.Common.Pipeline;

/// <summary>Whether this request may write. Set from <c>dry=true</c> or forced by the setting <c>Atlas:ForceDry</c> (section 55).</summary>
public sealed class WriteMode
{
    public bool IsDry { get; set; }
}
