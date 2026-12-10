namespace Atlas.Application.Common.Errors;

/// <summary>The key of a message whose text has no placeholders (ADR 0009).</summary>
/// <param name="Name">The name of the entry in the resources: <c>&lt;type&gt;.title</c>, <c>&lt;type&gt;.detail[.&lt;case&gt;]</c>.</param>
public sealed record MessageKey0(string Name)
{
    /// <summary>The message of this key.</summary>
    public Message With() => new(Name);
}
