namespace Atlas.Application.Common.Errors;

/// <summary>The key of a message whose text has two placeholders, <c>{0}</c> and <c>{1}</c> (ADR 0009).</summary>
/// <typeparam name="T0">The type of the value for <c>{0}</c>.</typeparam>
/// <typeparam name="T1">The type of the value for <c>{1}</c>.</typeparam>
/// <param name="Name">The name of the entry in the resources.</param>
public sealed record MessageKey2<T0, T1>(string Name)
{
    /// <summary>The message of this key with its values.</summary>
    /// <param name="argument0">The value for <c>{0}</c>.</param>
    /// <param name="argument1">The value for <c>{1}</c>.</param>
    public Message With(T0 argument0, T1 argument1) => new(Name, argument0, argument1);
}
