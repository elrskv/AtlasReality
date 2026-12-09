using System.Text.RegularExpressions;
using Atlas.Application;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Platform;

/// <summary>
/// Architecture rules the build does not hold (backend standard, section 12; ADR 0008, addendum 2). No library: reflection and
/// reading the sources, as <see cref="StyleTests"/> does.
/// </summary>
public sealed partial class ArchitectureTests
{
    private const string FeaturesPrefix = "Atlas.Application.Features.";

    [Fact]
    public void A_query_handler_takes_neither_the_write_entrance_nor_transactions()
    {
        Type[] forbidden = [typeof(IAtlasDb), typeof(IWriteTransactions)];
        List<string> found = [];
        foreach (Type type in typeof(ApplicationSetup).Assembly.GetTypes().Where(IsQueryHandler))
        {
            bool takes = type.GetConstructors().SelectMany(c => c.GetParameters()).Any(p => forbidden.Contains(p.ParameterType));
            if (takes)
            {
                found.Add(type.FullName ?? type.Name);
            }
        }

        Assert.True(found.Count == 0, $"Query handlers that can write:{Environment.NewLine}{string.Join(Environment.NewLine, found)}");
    }

    // A scenario file names its own scenario namespace and the shared namespace of its feature, never another scenario's.
    [Fact]
    public void A_scenario_file_does_not_name_another_scenario_folder()
    {
        string root = Path.Combine(SourceRoot(), "Atlas.Application", "Features");
        HashSet<string> scenarios = [.. ScenarioFolders(root)];
        List<string> found = [];
        foreach (string file in Directory.EnumerateFiles(root, "*.cs", SearchOption.AllDirectories))
        {
            string[] own = Path.GetRelativePath(root, file).Split(Path.DirectorySeparatorChar);
            if (own.Length != 3)
            {
                continue;
            }

            string text = File.ReadAllText(file);
            foreach (Match match in ScenarioNamespace().Matches(text))
            {
                string named = $"{match.Groups[1].Value}/{match.Groups[2].Value}";
                if (scenarios.Contains(named) && named != $"{own[0]}/{own[1]}")
                {
                    found.Add($"{own[0]}/{own[1]}/{own[2]} names {named}");
                }
            }
        }

        Assert.True(found.Count == 0, $"Foreign scenario folders:{Environment.NewLine}{string.Join(Environment.NewLine, found)}");
    }

    private static bool IsQueryHandler(Type type)
    {
        return type is { IsClass: true, IsAbstract: false }
            && type.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IQueryHandler<,>));
    }

    private static IEnumerable<string> ScenarioFolders(string featuresRoot)
    {
        foreach (string feature in Directory.GetDirectories(featuresRoot))
        {
            foreach (string scenario in Directory.GetDirectories(feature))
            {
                yield return $"{Path.GetFileName(feature)}/{Path.GetFileName(scenario)}";
            }
        }
    }

    private static string SourceRoot() => Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));

    [GeneratedRegex(@"Atlas\.Application\.Features\.(\w+)\.(\w+)")]
    private static partial Regex ScenarioNamespace();
}
