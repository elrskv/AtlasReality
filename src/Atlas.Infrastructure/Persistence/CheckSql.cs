namespace Atlas.Infrastructure.Persistence;

/// <summary>SQL of check constraints built from the codes, so the list lives in one place: the enum.</summary>
internal static class CheckSql
{
    public static string In<TEnum>(string column) where TEnum : struct, Enum =>
        $"{column} IN ({string.Join(", ", SnakeCaseEnumConverter<TEnum>.Codes.Select(c => $"'{c}'"))})";
}
