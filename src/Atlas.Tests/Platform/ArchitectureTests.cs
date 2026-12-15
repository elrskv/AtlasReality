using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using Atlas.Api.Platform.Endpoints;
using Atlas.Application;
using Atlas.Application.Common.Messaging;
using Atlas.Application.Common.Persistence;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Platform;

/// <summary>
/// Architecture rules the build does not hold (backend standard, section 12; ADR 0008, addendum 2). No library: reflection and
/// reading the sources, as <see cref="StyleTests"/> does.
/// </summary>
public sealed partial class ArchitectureTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    // Not only the constructor of the handler: what the handler takes may take the write entrance itself (IQuestionAnswering does).
    // An interface is followed into every implementation in Application and Infrastructure; what lies outside them is a leaf.
    [Fact]
    public void A_query_handler_cannot_reach_the_write_entrance_or_transactions()
    {
        Type[] forbidden = [typeof(IAtlasDb), typeof(IWriteTransactions)];
        Assembly[] own = [typeof(ApplicationSetup).Assembly, typeof(global::Atlas.Infrastructure.InfrastructureSetup).Assembly];
        Type[] concrete = [.. own.SelectMany(a => a.GetTypes()).Where(t => t is { IsClass: true, IsAbstract: false })];
        List<string> found = [];
        foreach (Type handler in typeof(ApplicationSetup).Assembly.GetTypes().Where(IsQueryHandler))
        {
            string? path = ReachesForbidden(handler, forbidden, concrete, [], handler.Name);
            if (path is not null)
            {
                found.Add($"{handler.FullName}: {path}");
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
            Assert.DoesNotContain("Sdk.Web", csproj, StringComparison.Ordinal);
            Assert.DoesNotContain("AspNetCore", csproj, StringComparison.Ordinal);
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

    private static readonly string[] FeatureProjects = ["Atlas.Application", "Atlas.Api"];

    // ADR 0008, addendum 2, item 3: the operationId and the schema names of a scenario come from its folder name alone, so two features
    // with a scenario of the same name would give one id for two endpoints (GPT's check 20261213-083504-adr.json).
    [Fact]
    public void Scenario_names_are_unique_across_features()
    {
        string[] names = [.. FeatureProjects
            .SelectMany(project => ScenarioFolders(Path.Combine(SourceRoot(), project, "Features")))
            .Distinct(StringComparer.Ordinal)];
        string[] twice = [.. names
            .GroupBy(name => name[(name.IndexOf('/', StringComparison.Ordinal) + 1)..], StringComparer.Ordinal)
            .Where(group => group.Count() > 1)
            .Select(group => string.Join(", ", group))];

        string list = string.Join(Environment.NewLine, twice);
        Assert.True(twice.Length == 0, $"Scenarios with the same name in different features:{Environment.NewLine}{list}");
    }

    // The guard of the pipeline refuses a request from a foreign site with 403 (spec B002, clarification 7): the description of every
    // address that may change something must say so, or the client never learns the answer exists. Read from the metadata the endpoints
    // were mapped with, the same that builds the OpenAPI document.
    [Fact]
    public void Every_endpoint_that_may_change_something_declares_403()
    {
        string[] reading = [HttpMethods.Get, HttpMethods.Head, HttpMethods.Options];
        RouteEndpoint[] writing = [.. factory.Services.GetServices<EndpointDataSource>()
            .SelectMany(source => source.Endpoints)
            .OfType<RouteEndpoint>()
            .Where(e => e.Metadata.GetMetadata<IHttpMethodMetadata>() is { } methods
                && methods.HttpMethods.Any(m => !reading.Contains(m, StringComparer.OrdinalIgnoreCase)))];

        Assert.NotEmpty(writing);
        string[] missing = [.. writing
            .Where(e => !e.Metadata.GetOrderedMetadata<IProducesResponseTypeMetadata>()
                .Any(p => p.StatusCode == StatusCodes.Status403Forbidden))
            .Select(e => e.DisplayName ?? e.RoutePattern.RawText ?? "(unnamed)")];
        Assert.True(missing.Length == 0, $"Writing endpoints without 403:{Environment.NewLine}{string.Join(Environment.NewLine, missing)}");
    }

    // The board of the checks is internal to Application; the background service in Api reaches the queue only through the public
    // IVerificationConsumer (plan B003, finding 8; ADR 0008): its names do not appear in the sources of Api.
    [Fact]
    public void The_api_sources_do_not_name_the_board_of_the_checks()
    {
        string[] names = ["ICheckBoard", "ICardLock", "CardBoard"];
        List<string> found = [];
        foreach (string file in Directory.EnumerateFiles(Path.Combine(SourceRoot(), "Atlas.Api"), "*.cs", SearchOption.AllDirectories)
            .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}", StringComparison.Ordinal)
                && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}", StringComparison.Ordinal)))
        {
            string text = File.ReadAllText(file);
            found.AddRange(names.Where(n => Regex.IsMatch(text, $@"\b{n}\b", RegexOptions.None, TimeSpan.FromSeconds(5)))
                .Select(n => $"{Path.GetRelativePath(SourceRoot(), file)} names {n}"));
        }

        string list = string.Join(Environment.NewLine, found);
        Assert.True(found.Count == 0, $"Api names the internals of Application:{Environment.NewLine}{list}");
    }

    [Fact]
    public void Application_shows_its_internals_to_the_tests_and_to_no_one_else()
    {
        Assembly application = typeof(ApplicationSetup).Assembly;
        string[] shown = [.. application.GetCustomAttributes<InternalsVisibleToAttribute>().Select(a => a.AssemblyName)];
        string csproj = File.ReadAllText(Path.Combine(SourceRoot(), "Atlas.Application", "Atlas.Application.csproj"));
        const string Item = "<InternalsVisibleTo\\s+Include=\"([^\"]+)\"";
        MatchCollection items = Regex.Matches(csproj, Item, RegexOptions.None, TimeSpan.FromSeconds(5));
        string[] declared = [.. items.Select(m => m.Groups[1].Value)];

        Assert.Equal(["Atlas.Tests"], shown);
        Assert.Equal(["Atlas.Tests"], declared);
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

        // A relative reference to a sibling scenario of the same feature ("AskQuestion.Command" from AskNextQuestion) has no namespace.
        string text = File.ReadAllText(file);
        string[] parts = own.Split('/');
        foreach (string sibling in scenarios.Where(s => s.StartsWith(parts[0] + "/", StringComparison.Ordinal) && s != own))
        {
            string name = sibling[(parts[0].Length + 1)..];
            if (Regex.IsMatch(text, $@"\b{name}\."))
            {
                yield return $"{sibling} (relative)";
            }
        }
    }

    private static string? ReachesForbidden(Type type, Type[] forbidden, Type[] concrete, HashSet<Type> seen, string path)
    {
        if (forbidden.Contains(type))
        {
            return path;
        }

        bool ours = concrete.Any(c => c.Assembly == type.Assembly);
        if (!ours || !seen.Add(type))
        {
            return null;
        }

        IEnumerable<Type> implementations = type.IsInterface ? concrete.Where(c => c.IsAssignableTo(type)) : [type];
        IEnumerable<Type> dependencies = implementations
            .SelectMany(i => i.GetConstructors().SelectMany(c => c.GetParameters()))
            .Select(p => p.ParameterType);
        return dependencies
            .Select(d => ReachesForbidden(d, forbidden, concrete, seen, $"{path} -> {d.Name}"))
            .FirstOrDefault(p => p is not null);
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
            // A folder without a Command or a Query is shared by the scenarios of the feature (Submissions), not a scenario of its own.
            foreach (string scenario in Directory.GetDirectories(feature).Where(IsScenario))
            {
                yield return $"{Path.GetFileName(feature)}/{Path.GetFileName(scenario)}";
            }
        }
    }

    private static bool IsScenario(string folder)
    {
        string[] files = ["Command.cs", "Query.cs", "Endpoint.cs"];
        return files.Any(file => File.Exists(Path.Combine(folder, file)));
    }

    private static string SourceRoot() => Path.GetFullPath(Path.Combine(TestSettings.ServiceContentRoot, ".."));

    [GeneratedRegex(@"Atlas\.(?:Application|Api)\.Features\.(\w+)\.(\w+)")]
    private static partial Regex ScenarioNamespace();
}
