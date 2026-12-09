namespace Atlas.Infrastructure.Persistence;

/// <summary>SQL of check constraints built from the codes, so the list lives in one place: the enum.</summary>
internal static class CheckSql
{
    /// <summary>SQL text <c>column IN ('a', 'b', ...)</c> with the codes of the enum, in declaration order.</summary>
    /// <summary>
    /// Check text <c>column IN ('a', 'b', ...)</c> with the codes of the enum in declaration order. The text goes into the
    /// constraint of a migration: a code added to the enum changes it and needs a new migration.
    /// </summary>
    /// <typeparam name="TEnum">The code enum.</typeparam>
    /// <param name="column">The column to check.</param>
    public static string In<TEnum>(string column) where TEnum : struct, Enum =>
        $"{column} IN ({string.Join(", ", SnakeCaseEnumConverter<TEnum>.Codes.Select(c => $"'{c}'"))})";
}
