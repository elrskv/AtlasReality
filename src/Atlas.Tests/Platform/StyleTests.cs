using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Platform;

/// <summary>
/// Style rules that no analyzer checks (backend standard, section 11b). The rest of section 11b is enforced by the build
/// through <c>src/.editorconfig</c>.
/// </summary>
public sealed class StyleTests
{
    private const int MaxLineLength = 140;

    // The XML text of these files goes into openapi/v1.json as written: a line break inside it would change the contract.
    private static readonly HashSet<string> LongLineAllowed =
    [
        Path.Combine("Atlas.Domain", "Codes", "Verification.cs"),
    ];

    [Fact]
    public void No_line_of_code_is_longer_than_140_characters()
    {
        string src = Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));
        List<string> tooLong = [];
        foreach (string file in CodeFiles(src))
        {
            string relative = Path.GetRelativePath(src, file);
            if (LongLineAllowed.Contains(relative))
            {
                continue;
            }

            string[] lines = File.ReadAllLines(file);
            for (int i = 0; i < lines.Length; i++)
            {
                if (lines[i].Length > MaxLineLength)
                {
                    tooLong.Add($"{relative}:{i + 1} ({lines[i].Length})");
                }
            }
        }

        string list = string.Join(Environment.NewLine, tooLong);
        Assert.True(tooLong.Count == 0, $"Lines over {MaxLineLength} characters:{Environment.NewLine}{list}");
    }

    // Hand-written code of every Atlas.* project; generated migrations and build output are not styled by hand.
    private static IEnumerable<string> CodeFiles(string src)
    {
        char sep = Path.DirectorySeparatorChar;
        string migrations = Path.Combine("Atlas.Infrastructure", "Persistence", "Migrations") + sep;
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
