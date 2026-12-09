using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Platform;

/// <summary>
/// Style rules that no analyzer checks (backend standard, section 11b).
/// <list type="bullet">
/// <item>The build (<c>src/.editorconfig</c>, warnings are errors) checks: braces on every if/else/for/foreach/while,
/// a suggestion for <c>=></c> where a block holds a single line (<c>when_on_single_line</c>), <c>var</c> only where the type is
/// apparent, unused usings, and CS1591 on public members.</item>
/// <item>These tests check: line length (140) and that no member has a multi-line <c>=></c> body.</item>
/// <item>Left to review: a method of at most 30 lines, one LINQ call per line, named bool arguments, and <c>!</c> with a comment.</item>
/// </list>
/// </summary>
public sealed class StyleTests
{
    private const int MaxLineLength = 140;

    // A line preceded by this marker comment is exempt from the length limit (only that one line).
    private const string LongLineMarker = "// style: long-line";

    private static readonly string[] MemberModifiers = ["public ", "private ", "protected ", "internal "];

    [Fact]
    public void No_line_of_code_is_longer_than_140_characters()
    {
        string src = SourceRoot();
        List<string> tooLong = [];
        foreach (string file in CodeFiles(src))
        {
            string relative = Path.GetRelativePath(src, file);
            string[] lines = File.ReadAllLines(file);
            for (int i = 0; i < lines.Length; i++)
            {
                bool marked = i > 0 && lines[i - 1].TrimStart().StartsWith(LongLineMarker, StringComparison.Ordinal);
                if (lines[i].Length > MaxLineLength && !marked)
                {
                    tooLong.Add($"{relative}:{i + 1} ({lines[i].Length})");
                }
            }
        }

        string list = string.Join(Environment.NewLine, tooLong);
        Assert.True(tooLong.Count == 0, $"Lines over {MaxLineLength} characters:{Environment.NewLine}{list}");
    }

    /// <summary>
    /// A heuristic for "<c>=></c> only when the body fits on one line", which the analyzers do not catch (they only suggest
    /// <c>=></c> for one-line blocks). A line is a member with a multi-line expression body when it has a <c>=></c> outside any
    /// parentheses (so lambda arguments do not count) and either ends with <c>=></c> while the next line does not end with <c>;</c>
    /// (the body goes on for more than one line; a single-line body moved to the next line is allowed, because the analyzers
    /// demand <c>=></c> for it even when the whole line is too long) or starts with an accessibility modifier and does not end
    /// with <c>;</c> (the expression continues on the next line). Comments are skipped; a <c>=></c> inside a string literal
    /// could confuse it, which is acceptable.
    /// </summary>
    [Fact]
    public void No_member_has_a_multi_line_expression_body()
    {
        string src = SourceRoot();
        List<string> found = [];
        foreach (string file in CodeFiles(src))
        {
            string[] lines = File.ReadAllLines(file);
            for (int i = 0; i < lines.Length; i++)
            {
                if (HasMultiLineExpressionBody(lines[i].Trim(), i + 1 < lines.Length ? lines[i + 1].Trim() : ""))
                {
                    found.Add($"{Path.GetRelativePath(src, file)}:{i + 1}");
                }
            }
        }

        string list = string.Join(Environment.NewLine, found);
        Assert.True(found.Count == 0, $"Members with a multi-line => body (use a block body):{Environment.NewLine}{list}");
    }

    private static bool HasMultiLineExpressionBody(string line, string next)
    {
        if (line.StartsWith("//", StringComparison.Ordinal) || !HasTopLevelArrow(line))
        {
            return false;
        }

        if (line.EndsWith("=>", StringComparison.Ordinal))
        {
            return !next.EndsWith(';');
        }

        return MemberModifiers.Any(m => line.StartsWith(m, StringComparison.Ordinal)) && !line.EndsWith(';');
    }

    // True when the line has "=>" with no unclosed "(" before it: a lambda argument is inside parentheses, a member body is not.
    private static bool HasTopLevelArrow(string line)
    {
        int depth = 0;
        for (int i = 0; i < line.Length - 1; i++)
        {
            if (line[i] == '(')
            {
                depth++;
            }
            else if (line[i] == ')')
            {
                depth--;
            }
            else if (line[i] == '=' && line[i + 1] == '>' && depth <= 0)
            {
                return true;
            }
        }

        return false;
    }

    private static string SourceRoot() => Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));

    // Hand-written code of every Atlas.* project and the file-based tools in src/tools; generated migrations and build output
    // are not styled by hand.
    private static IEnumerable<string> CodeFiles(string src)
    {
        char sep = Path.DirectorySeparatorChar;
        string migrations = Path.Combine("Atlas.Infrastructure", "Persistence", "Migrations") + sep;
        foreach (string tool in Directory.EnumerateFiles(Path.Combine(src, "tools"), "*.cs"))
        {
            yield return tool;
        }

        foreach (string project in Directory.GetDirectories(src, "Atlas.*"))
        {
            foreach (string file in Directory.EnumerateFiles(project, "*.cs", SearchOption.AllDirectories))
            {
                string relative = Path.GetRelativePath(src, file);
                bool skipped = relative.Contains($"{sep}obj{sep}", StringComparison.Ordinal)
                    || relative.Contains($"{sep}bin{sep}", StringComparison.Ordinal)
                    || relative.StartsWith(migrations, StringComparison.Ordinal);
                if (!skipped)
                {
                    yield return file;
                }
            }
        }
    }
}
