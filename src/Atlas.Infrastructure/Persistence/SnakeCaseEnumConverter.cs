using System.Collections.Frozen;
using System.Text;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// Stores a code as text in snake_case (<c>NaturalObject</c> - <c>natural_object</c>), the form the schema and the
/// API use (database standard, section 3). Plain <c>HasConversion&lt;string&gt;</c> would store the C# name.
/// </summary>
internal sealed class SnakeCaseEnumConverter<TEnum>() : ValueConverter<TEnum, string>(
    value => Of(value),
    code => Parse(code))
    where TEnum : struct, Enum
{
    // Frozen dictionaries: built once per enum type, read on every row.
    private static readonly FrozenDictionary<TEnum, string> ToCode =
        Enum.GetValues<TEnum>().ToFrozenDictionary(v => v, v => Code(v.ToString()));

    private static readonly FrozenDictionary<string, TEnum> FromCode =
        ToCode.ToFrozenDictionary(p => p.Value, p => p.Key, StringComparer.Ordinal);

    /// <summary>Codes in declaration order, for check constraints.</summary>
    public static IEnumerable<string> Codes => Enum.GetValues<TEnum>().Select(v => ToCode[v]);

    /// <summary>The code of a value.</summary>
    public static string Of(TEnum value) => ToCode[value];

    /// <summary>The value of a code; a code outside the schema's list throws.</summary>
    public static TEnum Parse(string code) => FromCode[code];

    /// <summary>A code from outside the schema's list (the draft has <c>service</c>) is no value.</summary>
    public static TEnum? TryParse(string? code) => code is not null && FromCode.TryGetValue(code, out TEnum value) ? value : null;

    // "NaturalObject" -> "natural_object": an underscore before each capital except the first letter.
    private static string Code(string name)
    {
        var code = new StringBuilder(name.Length + 4);
        for (int i = 0; i < name.Length; i++)
        {
            if (char.IsUpper(name[i]) && i > 0)
            {
                code.Append('_');
            }

            code.Append(char.ToLowerInvariant(name[i]));
        }
        return code.ToString();
    }
}
