using System.Globalization;
using System.Reflection;
using System.Resources;
using System.Text;
using Atlas.Api.Platform.Errors;
using Atlas.Api.Platform.Localization;
using Atlas.Application.Common.Errors;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Platform;

/// <summary>
/// The messages of the service come from resources (ADR 0009, section 4, addenda 3 and 4). The checks: every code of the table has its
/// title and every key has an entry in every language, no entry is without a key, every text parses and has exactly the placeholders
/// <c>{0}</c>..<c>{n-1}</c> of its key, and no string literal of the service has Cyrillic letters outside a short list of data.
/// </summary>
public sealed partial class MessageResourcesTests
{
    private static readonly ResourceManager Resources = new(typeof(Messages));

    // Check (г) of ADR 0009: files with a Cyrillic literal that is not a message. The texts of B001 are all in the resources since
    // B001 1.3 (TD-19), so the list holds only data: the names of the link families. The list only shrinks (the last test checks that
    // every file on it still has such a literal); RoutePrompt is not on it because its text is not a literal of C#.
    private static readonly string[] NotMessages =
    [
        "Atlas.Infrastructure/Persistence/Configurations/Atlas/LinkFamilyConfiguration.cs",
    ];

    [Fact]
    public void Every_key_has_an_entry_in_every_language()
    {
        foreach (CultureInfo language in Languages.All)
        {
            ResourceSet set = SetOf(language);
            foreach (KeyOf key in Keys())
            {
                Assert.True(set.GetString(key.Name) is { Length: > 0 }, $"{language.Name}: no entry for the key '{key.Name}'");
            }
        }
    }

    // (а) Every code of the table has a title, and the fall-back http-<status> has its pair of keys.
    [Fact]
    public void Every_code_of_the_table_has_a_title_and_the_fall_back_has_its_pair()
    {
        string[] names = [.. Keys().Select(k => k.Name)];

        Assert.All(ProblemTable.All, info => Assert.Equal($"{info.Type}.title", info.TitleKey.Name));
        Assert.All(ProblemTable.All, info => Assert.Contains(info.TitleKey.Name, names));
        Assert.Contains("http-error.title", names);
        Assert.Contains("http-error.detail", names);
        Assert.Equal(MessageKeys.HttpErrorTitle, ProblemTable.OfFrameworkStatus(413).TitleKey);
        Assert.All(Enum.GetValues<ProblemCode>(), code => Assert.Contains(ProblemTable.Of(code), ProblemTable.All));
    }

    [Fact]
    public void Every_code_has_a_detail_key_with_its_type()
    {
        string[] names = [.. Keys().Select(k => k.Name)];

        foreach (ProblemInfo info in ProblemTable.All)
        {
            Assert.Contains(
                names, name => name == $"{info.Type}.detail" || name.StartsWith($"{info.Type}.detail.", StringComparison.Ordinal));
        }
    }

    [Theory]
    [InlineData(400, "invalid-input")]
    [InlineData(404, "not-found")]
    [InlineData(405, "method-not-allowed")]
    [InlineData(415, "unsupported-media-type")]
    [InlineData(409, "http-409")]
    [InlineData(413, "http-413")]
    [InlineData(422, "http-422")]
    public void A_framework_status_has_the_type_of_clarification_18(int status, string type)
    {
        ProblemInfo info = ProblemTable.OfFrameworkStatus(status);

        Assert.Equal(type, info.Type);
        Assert.Equal(status, info.Status);
    }

    // (б)
    [Fact]
    public void No_entry_is_without_a_key()
    {
        string[] keys = [.. Keys().Select(k => k.Name)];
        foreach (CultureInfo language in Languages.All)
        {
            foreach (string name in Names(SetOf(language)))
            {
                Assert.True(keys.Contains(name), $"{language.Name}: the entry '{name}' has no key in MessageKey or MessageKeys");
            }
        }
    }

    [Fact]
    public void The_keys_are_unique()
    {
        string[] names = [.. Keys().Select(k => k.Name)];

        Assert.Equal(names.Length, names.Distinct(StringComparer.Ordinal).Count());
    }

    // (в) Each text parses as a composite format and has exactly the placeholders {0}..{n-1} of its key, no more and no fewer.
    [Fact]
    public void Every_text_parses_and_has_exactly_the_placeholders_of_its_key()
    {
        foreach (CultureInfo language in Languages.All)
        {
            ResourceSet set = SetOf(language);
            foreach (KeyOf key in Keys())
            {
                string text = set.GetString(key.Name) ?? "";
                // The parser knows {0:N0}, {0,5} and escaped {{0}}; a regex over the text would not.
                var format = CompositeFormat.Parse(text);
                Assert.True(
                    format.MinimumArgumentCount == key.Arity,
                    $"{language.Name}: '{key.Name}' takes {key.Arity} value(s), its text needs {format.MinimumArgumentCount}");
                object[] values = [.. Enumerable.Range(0, key.Arity).Select(i => (object)$"{i}")];
                string filled = string.Format(language, format, values);
                for (int i = 0; i < key.Arity; i++)
                {
                    Assert.True(
                        filled.Contains($"{i}", StringComparison.Ordinal),
                        $"{language.Name}: '{key.Name}' does not use value {{{i}}}");
                }
            }
        }
    }

    [Fact]
    public void Resources_of_the_service_are_read_in_russian_whatever_the_system_language()
    {
        Assert.Equal("Запрос с чужого сайта отклонён.", Resources.GetString(MessageKeys.ForbiddenOriginDetail.Name, Languages.Default));
        Assert.Equal("Запрос с чужого сайта", Resources.GetString(MessageKeys.ForbiddenOriginTitle.Name, Languages.Default));
    }

    // (г)
    [Fact]
    public void No_string_literal_of_the_service_has_cyrillic_letters_outside_the_list()
    {
        string src = Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));
        string[] allowed = [.. NotMessages.Select(p => p.Replace('/', Path.DirectorySeparatorChar))];
        List<string> found = [];
        foreach (string project in new[] { "Atlas.Api", "Atlas.Application", "Atlas.Infrastructure" })
        {
            foreach (string file in Directory.EnumerateFiles(Path.Combine(src, project), "*.cs", SearchOption.AllDirectories))
            {
                string relative = Path.GetRelativePath(src, file);
                if (IsBuildOutput(relative) || IsMigration(relative) || allowed.Contains(relative))
                {
                    continue;
                }

                if (LiteralsOf(File.ReadAllText(file)).Any(HasCyrillic))
                {
                    found.Add(relative);
                }
            }
        }

        string list = string.Join(Environment.NewLine, found);
        Assert.True(found.Count == 0, $"Put the text in Messages.resx, not in a literal (ADR 0009):{Environment.NewLine}{list}");
    }

    [Fact]
    public void The_files_that_are_not_messages_really_have_cyrillic_literals()
    {
        // The list only shrinks: a file that no longer has such a literal must leave it.
        string src = Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));
        foreach (string path in NotMessages)
        {
            string file = Path.Combine(src, path.Replace('/', Path.DirectorySeparatorChar));
            Assert.True(File.Exists(file), $"{path} is on the list and does not exist");
            Assert.True(LiteralsOf(File.ReadAllText(file)).Any(HasCyrillic), $"{path} has no Cyrillic literal: remove it from the list");
        }
    }

    private static ResourceSet SetOf(CultureInfo language)
    {
        // Without the fall back to the neutral language: a missing translation must fail the check, not read as Russian.
        return Resources.GetResourceSet(language, createIfNotExists: true, tryParents: false)
            ?? throw new InvalidOperationException($"There is no Messages file for the language {language.Name}.");
    }

    private static IEnumerable<string> Names(ResourceSet set)
    {
        foreach (System.Collections.DictionaryEntry entry in set)
        {
            yield return (string)entry.Key;
        }
    }

    /// <summary>A key of a message: its name in the resources and how many values its type takes.</summary>
    private sealed record KeyOf(string Name, int Arity);

    // The typed keys of both classes: MessageKey of Application and MessageKeys of Atlas.Api. The type of the field gives the arity.
    private static IEnumerable<KeyOf> Keys()
    {
        foreach (Type holder in new[] { typeof(MessageKey), typeof(MessageKeys) })
        {
            foreach (FieldInfo field in holder.GetFields(BindingFlags.Public | BindingFlags.Static | BindingFlags.DeclaredOnly))
            {
                Type type = field.FieldType;
                int arity = type == typeof(MessageKey0) ? 0 : type.IsGenericType ? type.GetGenericArguments().Length : -1;
                Assert.True(arity >= 0, $"{holder.Name}.{field.Name} is not a typed key");
                string name = (string)type.GetProperty("Name")!.GetValue(field.GetValue(null))!;
                yield return new KeyOf(name, arity);
            }
        }
    }

    private static bool HasCyrillic(string text) => text.Any(c => c is >= '\u0400' and <= '\u04FF');

    private static bool IsBuildOutput(string relative)
    {
        char sep = Path.DirectorySeparatorChar;
        return relative.Contains($"{sep}obj{sep}", StringComparison.Ordinal)
            || relative.Contains($"{sep}bin{sep}", StringComparison.Ordinal);
    }

    private static bool IsMigration(string relative)
        => relative.Contains($"{Path.DirectorySeparatorChar}Migrations{Path.DirectorySeparatorChar}", StringComparison.Ordinal);

    /// <summary>
    /// The text of every string literal of a C# file (regular, verbatim, interpolated and raw); comments and characters are skipped.
    /// A scanner, not a parser: enough for a file that compiles.
    /// </summary>
    private static List<string> LiteralsOf(string code)
    {
        List<string> literals = [];
        int i = 0;
        while (i < code.Length)
        {
            char c = code[i];
            if (c == '/' && Next(code, i) == '/')
            {
                while (i < code.Length && code[i] != '\n')
                {
                    i++;
                }
            }
            else if (c == '/' && Next(code, i) == '*')
            {
                int end = code.IndexOf("*/", i + 2, StringComparison.Ordinal);
                i = end < 0 ? code.Length : end + 2;
            }
            else if (c == '\'')
            {
                i = SkipCharacter(code, i);
            }
            else if (c == '"' || ((c is '$' or '@') && StartsString(code, i)))
            {
                i = ReadString(code, i, literals);
            }
            else
            {
                i++;
            }
        }

        return literals;
    }

    private static char Next(string code, int i) => i + 1 < code.Length ? code[i + 1] : '\0';

    // $, @, $@, @$, $$ and so on, followed by a quote.
    private static bool StartsString(string code, int i)
    {
        while (i < code.Length && code[i] is '$' or '@')
        {
            i++;
        }

        return i < code.Length && code[i] == '"';
    }

    private static int SkipCharacter(string code, int i)
    {
        i++;
        while (i < code.Length && code[i] != '\'')
        {
            i += code[i] == '\\' ? 2 : 1;
        }

        return i + 1;
    }

    private static int ReadString(string code, int i, List<string> literals)
    {
        bool verbatim = false;
        while (code[i] is '$' or '@')
        {
            verbatim |= code[i] == '@';
            i++;
        }

        int quotes = 0;
        while (i + quotes < code.Length && code[i + quotes] == '"')
        {
            quotes++;
        }

        var text = new StringBuilder();
        if (quotes >= 3)
        {
            // Raw: ends with the same number of quotes.
            string closing = new('"', quotes);
            int end = code.IndexOf(closing, i + quotes, StringComparison.Ordinal);
            end = end < 0 ? code.Length : end;
            literals.Add(code[(i + quotes)..end]);
            return Math.Min(code.Length, end + quotes);
        }

        if (quotes == 2)
        {
            // An empty string "" (a verbatim string opens with one quote and is handled below).
            literals.Add("");
            return i + 2;
        }

        i++;
        while (i < code.Length)
        {
            char c = code[i];
            if (verbatim && c == '"' && Next(code, i) == '"')
            {
                text.Append('"');
                i += 2;
            }
            else if (c == '"')
            {
                i++;
                break;
            }
            else if (!verbatim && c == '\\')
            {
                text.Append(c);
                i += 2;
            }
            else
            {
                text.Append(c);
                i++;
            }
        }

        literals.Add(text.ToString());
        return i;
    }
}
