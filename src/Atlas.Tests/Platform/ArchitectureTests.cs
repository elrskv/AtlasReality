using System.Reflection;
using System.Text.RegularExpressions;
using Atlas.Api.Platform.Endpoints;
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

    // A scenario file, in Application or in Api, names its own scenario namespace and the shared namespace of its feature, never
    // another scenario's.
    [Fact]
    public void A_scenario_file_does_not_name_another_scenario_folder()
    {
        string[] roots =
        [
            Path.Combine(SourceRoot(), "Atlas.Application", "Features"),
            Path.Combine(SourceRoot(), "Atlas.Api", "Features"),
        ];
        HashSet<string> scenarios = [.. roots.SelectMany(ScenarioFolders)];
        List<string> found = [];
        foreach (string root in roots)
        {
            foreach (string file in Directory.EnumerateFiles(root, "*.cs", SearchOption.AllDirectories))
            {
                string[] own = Path.GetRelativePath(root, file).Split(Path.DirectorySeparatorChar);
                if (own.Length == 3)
                {
                    string scenario = $"{own[0]}/{own[1]}";
                    found.AddRange(ForeignScenarios(file, scenario, scenarios).Select(n => $"{scenario}/{own[2]} names {n}"));
                }
            }
        }

        Assert.True(found.Count == 0, $"Foreign scenario folders:{Environment.NewLine}{string.Join(Environment.NewLine, found)}");
    }

    [Fact]
    public void Domain_application_and_infrastructure_do_not_know_aspnet_core()
    {
        Assembly[] assemblies =
        [
            typeof(global::Atlas.Domain.Question).Assembly,
            typeof(ApplicationSetup).Assembly,
            typeof(global::Atlas.Infrastructure.InfrastructureSetup).Assembly,
        ];
        foreach (Assembly assembly in assemblies)
        {
            string[] aspNet =
            [
                .. assembly.GetReferencedAssemblies()
                    .Select(a => a.Name ?? "")
                    .Where(n => n.StartsWith("Microsoft.AspNetCore", StringComparison.Ordinal)),
            ];
            Assert.True(aspNet.Length == 0, $"{assembly.GetName().Name} references {string.Join(", ", aspNet)}");
            string project = assembly.GetName().Name ?? "";
            string csproj = File.ReadAllText(Path.Combine(SourceRoot(), project, $"{project}.csproj"));
            Assert.DoesNotContain("Microsoft.AspNetCore.App", csproj, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void Every_endpoint_has_a_scenario_in_application_with_a_command_or_a_query()
    {
        List<string> found = [];
        IEnumerable<Type> endpoints = typeof(Program).Assembly.GetTypes()
            .Where(t => t is { IsAbstract: false, IsInterface: false } && t.IsAssignableTo(typeof(IEndpoint)));
        foreach (Type endpoint in endpoints)
        {
            string ns = (endpoint.Namespace ?? "").Replace("Atlas.Api.", "Atlas.Application.", StringComparison.Ordinal);
            bool has = typeof(ApplicationSetup).Assembly.GetTypes().Any(t => t.Namespace == ns && t.Name is "Command" or "Query");
            if (!has)
            {
                found.Add(endpoint.FullName ?? endpoint.Name);
            }
        }

        string list = string.Join(Environment.NewLine, found);
        Assert.True(found.Count == 0, $"Endpoints without a scenario in Application:{Environment.NewLine}{list}");
    }

    private static IEnumerable<string> ForeignScenarios(string file, string own, HashSet<string> scenarios)
    {
        foreach (Match match in ScenarioNamespace().Matches(File.ReadAllText(file)))
        {
            string named = $"{match.Groups[1].Value}/{match.Groups[2].Value}";
            if (scenarios.Contains(named) && named != own)
            {
                yield return named;
            }
        }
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

    [GeneratedRegex(@"Atlas\.(?:Application|Api)\.Features\.(\w+)\.(\w+)")]
    private static partial Regex ScenarioNamespace();
}
