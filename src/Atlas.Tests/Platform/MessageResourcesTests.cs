using System.Globalization;
using System.Reflection;
using System.Resources;
using System.Text;
using System.Text.RegularExpressions;
using Atlas.Api.Platform.Errors;
using Atlas.Api.Platform.Localization;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Platform;

/// <summary>
/// The messages of the service come from resources (ADR 0009, section 4). The checks: every key has an entry in every language,
/// no entry is without a key, the substitutions <c>{n}</c> agree across languages, and no string literal of the service has Cyrillic
/// letters outside a short, explicit list.
/// </summary>
public sealed partial class MessageResourcesTests
{
    private static readonly ResourceManager Resources = new(typeof(Messages));

    // Check (g) of ADR 0009: the files that still carry texts in literals. Until B001 1.3 (TD-19) moves the texts of the answers of
    // B001 into the resources they are the validators, handlers and gateways of the AI and Problems.cs; the data of the AI (the
    // prompt, the replies) is not in a literal of C# at all. The list only shrinks (the last test checks that every file on it
    // still has such a literal).
    private static readonly string[] CyrillicLiteralsAllowed =
    [
        "Atlas.Api/Platform/Errors/Problems.cs",
        "Atlas.Application/Common/Ai/RouteAnswerParser.cs",
        "Atlas.Application/Features/Questions/AskNextQuestion/Handler.cs",
        "Atlas.Application/Features/Questions/AskNextQuestion/Validator.cs",
        "Atlas.Application/Features/Questions/AskQuestion/Validator.cs",
        "Atlas.Application/Features/Questions/GetQuestion/Handler.cs",
        "Atlas.Application/Features/Stars/GetKnowledge/Handler.cs",
        "Atlas.Application/Features/Travel/FlyTo/Handler.cs",
        "Atlas.Application/Features/Travel/GoBack/Handler.cs",
        "Atlas.Infrastructure/Ai/ClaudeCliGateway.cs",
        "Atlas.Infrastructure/Ai/ReplayGateway.cs",
        // Data, not a message: the names of the link families.
        "Atlas.Infrastructure/Persistence/Configurations/Atlas/LinkFamilyConfiguration.cs",
    ];

    [Fact]
    public void Every_key_has_an_entry_in_every_language()
    {
        foreach (CultureInfo language in Languages.All)
        {
            ResourceSet set = SetOf(language);
            foreach (string key in KeyConstants())
            {
                Assert.True(set.GetString(key) is { Length: > 0 }, $"{language.Name}: no entry for the key '{key}'");
            }
        }
    }

    [Fact]
    public void The_keys_of_the_error_codes_in_resources_are_the_constants_of_the_table()
    {
        // B002 owns the keys of forbidden-origin; the six codes of B001 move their titles in B001 1.3 (TD-19) and this check grows then.
        string type = ProblemTable.ForbiddenOrigin.Type;

        Assert.Equal(MessageKeys.ForbiddenOriginTitle, $"{type}.title");
        Assert.Equal(MessageKeys.ForbiddenOriginDetail, $"{type}.detail");
    }

    [Fact]
    public void No_entry_is_without_a_key()
    {
        string[] keys = [.. KeyConstants()];
        foreach (CultureInfo language in Languages.All)
        {
            foreach (string name in Names(SetOf(language)))
            {
                Assert.True(keys.Contains(name), $"{language.Name}: the entry '{name}' has no constant in MessageKeys");
            }
        }
    }

    [Fact]
    public void Substitutions_are_the_same_in_every_language()
    {
        string[] keys = [.. KeyConstants()];
        foreach (string key in keys)
        {
            string[][] perLanguage = [.. Languages.All.Select(l => Placeholders(SetOf(l).GetString(key) ?? ""))];
            foreach (string[] placeholders in perLanguage)
            {
                Assert.Equal(perLanguage[0], placeholders);
            }
        }
    }

    [Fact]
    public void Resources_of_the_service_are_read_in_russian_whatever_the_system_language()
    {
        Assert.Equal("Запрос с чужого сайта отклонён.", Resources.GetString(MessageKeys.ForbiddenOriginDetail, Languages.Default));
        Assert.Equal("Forbidden origin", Resources.GetString(MessageKeys.ForbiddenOriginTitle, Languages.Default));
    }

    [Fact]
    public void No_string_literal_of_the_service_has_cyrillic_letters_outside_the_list()
    {
        string src = Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));
        string[] allowed = [.. CyrillicLiteralsAllowed.Select(p => p.Replace('/', Path.DirectorySeparatorChar))];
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
    public void The_allowed_files_really_have_cyrillic_literals()
    {
        // The list only shrinks: a file that no longer has such a literal must leave it.
        string src = Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));
        foreach (string path in CyrillicLiteralsAllowed)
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

    // The constants of every class of keys of the assembly: today MessageKeys of Atlas.Api.
    private static IEnumerable<string> KeyConstants()
    {
        return typeof(MessageKeys)
            .GetFields(BindingFlags.Public | BindingFlags.Static | BindingFlags.DeclaredOnly)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .Select(f => (string)f.GetRawConstantValue()!);
    }

    private static string[] Placeholders(string text)
        => [.. Placeholder().Matches(text).Select(m => m.Value).Distinct().Order(StringComparer.Ordinal)];

    [GeneratedRegex(@"\{[0-9]+\}")]
    private static partial Regex Placeholder();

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
