using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Platform;

/// <summary>
/// The guard of the rule "a method is at most 30 lines" (backend standard, section 11b; tech debt TD-11). The length of a method is
/// the number of lines strictly between the opening and the closing brace of its body that are neither blank nor comment-only;
/// the lines of a local function or a lambda inside it count. Methods, constructors, operators and accessors with a block body
/// are measured; expression-bodied members are not. Code in <c>Migrations</c>, <c>obj</c> and <c>bin</c> and generated files
/// are skipped. A method over the limit must be in <see cref="Exceptions"/>; the list only shrinks.
/// </summary>
public sealed class MethodLengthTests
{
    private const int MaxLength = 30;

    private static readonly string[] Projects = ["Atlas.Domain", "Atlas.Application", "Atlas.Infrastructure", "Atlas.Api"];

    // The exceptions of today: "Namespace.Type.Member" (an overload is told apart by "/parameters", then "#n") and the length
    // it had when recorded. A method that grows, or is not in the list, fails the test; one that is now short or gone
    // must be deleted from the list (the message says so). Add nothing here: split the method instead.
    private static readonly Dictionary<string, int> Exceptions = new()
    {
        ["Atlas.Api.Platform.Background.VerificationWorker.StepAsync"] = 31,
        ["Atlas.Api.Platform.Setup.AddAtlasPlatform"] = 63,
        ["Atlas.Application.Common.Ai.AnswerJson.Words"] = 36,
        ["Atlas.Application.Features.Cards.Ai.AnswerReader.Links"] = 40,
        ["Atlas.Application.Features.Cards.Ai.CardPrompt.For"] = 33,
        ["Atlas.Application.Features.Cards.Ai.MorePrompt.For"] = 50,
        ["Atlas.Application.Features.Cards.Ai.VerifyAnswerParser.ReadLinks"] = 35,
        ["Atlas.Application.Features.Cards.Ai.VerifyFixes.Apply"] = 36,
        ["Atlas.Application.Features.Cards.Board.CardBoard.CheckInvariants"] = 32,
        ["Atlas.Application.Features.Cards.CardRows.AttachAsync"] = 37,
        ["Atlas.Application.Features.Cards.CardRows.AttachLink"] = 43,
        ["Atlas.Application.Features.Cards.VerifyCard.Handler.CommitAsync"] = 31,
        ["Atlas.Application.Features.Cards.VerifyCard.Handler.VerifyAsync"] = 108,
        ["Atlas.Application.Features.Cards.WriteMore.Handler.WriteAsync"] = 53,
        ["Atlas.Application.Features.Questions.NameSettling.LockNewAsync"] = 31,
        ["Atlas.Application.Features.Questions.Submissions.SubmissionBehavior.HandleAsync"] = 36,
        ["Atlas.Infrastructure.Ai.ClaudeCliGateway.Parse"] = 31,
        ["Atlas.Infrastructure.Ai.ClaudeCliGateway.RunAsync"] = 32,
        ["Atlas.Infrastructure.Network.HomeNetworkCommand.Run"] = 31,
        ["Atlas.Infrastructure.Persistence.Migrating.MigrateCommand.RunAsync"] = 38,
        ["Atlas.Infrastructure.Readers.NameReconciler.ResolveAsync"] = 37,
        ["Atlas.Infrastructure.Readers.NameReconciler.SettleAsync"] = 45,
    };

    [Fact]
    public void No_method_is_over_30_lines_except_the_recorded_exceptions_and_the_list_only_shrinks()
    {
        Dictionary<string, int> lengths = MeasureAll();
        List<string> problems = [];
        foreach ((string key, int length) in lengths.Where(m => m.Value > MaxLength).OrderBy(m => m.Key, StringComparer.Ordinal))
        {
            if (!Exceptions.TryGetValue(key, out int recorded))
            {
                problems.Add($"Over {MaxLength} lines and not in the list (split it into named steps): [\"{key}\"] = {length},");
            }
            else if (length > recorded)
            {
                problems.Add($"Grew from {recorded} to {length} lines (split it, do not enlarge the list): {key}");
            }
        }

        foreach ((string key, int recorded) in Exceptions.OrderBy(e => e.Key, StringComparer.Ordinal))
        {
            if (!lengths.TryGetValue(key, out int length))
            {
                problems.Add($"Gone (renamed or deleted) - delete this entry from the list: [\"{key}\"] = {recorded},");
            }
            else if (length <= MaxLength)
            {
                problems.Add($"Now {length} lines - delete this entry from the list: [\"{key}\"] = {recorded},");
            }
        }

        Assert.True(problems.Count == 0, Environment.NewLine + string.Join(Environment.NewLine, problems));
    }

    // The key of every method to its length. A name that repeats (overloads, partial parts) gets "/parameters", then "#n".
    private static Dictionary<string, int> MeasureAll()
    {
        List<ScannedMethod> all = [];
        foreach (string file in CodeFiles())
        {
            all.AddRange(MethodScanner.Scan(File.ReadAllText(file)));
        }

        Dictionary<string, int> result = [];
        foreach (IGrouping<string, ScannedMethod> group in all.GroupBy(Key))
        {
            ScannedMethod[] same = [.. group];
            for (int i = 0; i < same.Length; i++)
            {
                string key = same.Length == 1 ? group.Key : $"{group.Key}/{same[i].ParameterCount}";
                int sameCount = same.Take(i).Count(m => m.ParameterCount == same[i].ParameterCount);
                result[sameCount == 0 ? key : $"{key}#{sameCount + 1}"] = same[i].Length;
            }
        }

        return result;
    }

    private static string Key(ScannedMethod method)
    {
        string type = method.Namespace.Length > 0 ? $"{method.Namespace}.{method.Type}" : method.Type;
        return $"{type}.{method.Name}";
    }

    private static IEnumerable<string> CodeFiles()
    {
        string src = Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));
        char sep = Path.DirectorySeparatorChar;
        foreach (string project in Projects)
        {
            foreach (string file in Directory.EnumerateFiles(Path.Combine(src, project), "*.cs", SearchOption.AllDirectories))
            {
                string relative = Path.GetRelativePath(src, file);
                bool skipped = relative.Contains($"{sep}obj{sep}", StringComparison.Ordinal)
                    || relative.Contains($"{sep}bin{sep}", StringComparison.Ordinal)
                    || relative.Contains($"{sep}Migrations{sep}", StringComparison.Ordinal)
                    || file.EndsWith(".g.cs", StringComparison.Ordinal)
                    || file.EndsWith(".Designer.cs", StringComparison.Ordinal)
                    || file.EndsWith(".generated.cs", StringComparison.Ordinal);
                if (!skipped)
                {
                    yield return file;
                }
            }
        }
    }
}
