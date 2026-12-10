namespace Atlas.Application.Common.Errors;

/// <summary>The key of a message whose text has one placeholder, <c>{0}</c> (ADR 0009).</summary>
/// <typeparam name="T0">The type of the value for <c>{0}</c>.</typeparam>
/// <param name="Name">The name of the entry in the resources.</param>
public sealed record MessageKey1<T0>(string Name)
{
    /// <summary>The message of this key with its value.</summary>
    /// <param name="argument0">The value for <c>{0}</c>.</param>
    public Message With(T0 argument0) => new(Name, argument0);
}
