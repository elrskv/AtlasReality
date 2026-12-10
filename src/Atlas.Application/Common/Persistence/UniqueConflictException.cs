namespace Atlas.Application.Common.Persistence;

/// <summary>A write broke a unique index or constraint (PostgreSQL error 23505); the name says which one.</summary>
/// <param name="constraintName">The name of the index or constraint, as the database reports it.</param>
/// <param name="inner">What the database driver reported.</param>
public sealed class UniqueConflictException(string constraintName, Exception inner)
    : Exception($"The unique index or constraint {constraintName} was broken.", inner)
{
    /// <summary>The name of the broken index or constraint.</summary>
    public string ConstraintName { get; } = constraintName;
}
