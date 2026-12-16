using System.Net.NetworkInformation;
using Atlas.Api.Platform;
using Atlas.Api.Platform.Commands;
using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Persistence.Migrating;
using Atlas.Infrastructure.Settings;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Platform;

/// <summary>
/// The command <c>home-network remember</c> and the reading of the command line (spec B002, clarification 6; plan 1.1, T30). The adapters
/// are the test's own; the file of the router is the real <see cref="HomeRouterFile"/> on a temporary repository, so the check of the
/// folder is the real one too. The real <c>data\network</c> is never touched and no command asks the real network.
/// </summary>
public sealed class HomeNetworkCommandTests : IDisposable
{
    // <temp>/<guid>/src/api is the content root, so <temp>/<guid>/data is the data folder two levels above it.
    private readonly string _repository = Path.Combine(Path.GetTempPath(), "atlas-tests-" + Guid.NewGuid().ToString("N"));

    private readonly StubNetworkAdapters _adapters = new StubNetworkAdapters(TestNetwork.Home());

    private readonly StringWriter _output = new StringWriter();

    private string ContentRoot => Path.Combine(_repository, "src", "api");

    private string NetworkFolder => Path.Combine(_repository, "data", "network");

    public void Dispose()
    {
        _output.Dispose();
        if (Directory.Exists(_repository))
        {
            Directory.Delete(_repository, recursive: true);
        }

        GC.SuppressFinalize(this);
    }

    private HomeRouterFile FileIn(string path = "../../data/network")
        => new HomeRouterFile(Options.Create(new NetworkOptions { Path = path }), new FakeHostEnvironment(ContentRoot));

    private HomeNetworkCommand Command(IHomeRouterFile file)
        => new HomeNetworkCommand(new HomeCandidateFinder(_adapters), _adapters, file);

    [Fact]
    public void One_candidate_is_remembered_and_the_adapter_the_address_and_the_MAC_are_printed()
    {
        HomeRouterFile file = FileIn();

        int exit = Command(file).Run(_output);

        Assert.Equal(0, exit);
        Assert.Equal(TestNetwork.Router, file.Read());
        string report = _output.ToString();
        Assert.Contains("Ethernet", report, StringComparison.Ordinal);
        Assert.Contains("192.168.50.10", report, StringComparison.Ordinal);
        Assert.Contains("02-00-00-00-00-01", report, StringComparison.Ordinal);
    }

    [Fact]
    public void No_candidate_is_a_refusal_and_nothing_is_written()
    {
        _adapters.Adapters = [];

        int exit = Command(FileIn()).Run(_output);

        Assert.Equal(1, exit);
        Assert.False(Directory.Exists(NetworkFolder));
        Assert.Equal(0, _adapters.ResolveCalls);
        Assert.Contains("Refused", _output.ToString(), StringComparison.Ordinal);
    }

    // Several candidates: the command does not guess between Wi-Fi, Ethernet and a VPN; it lists them and stops (plan, amendment 3).
    [Fact]
    public void Several_candidates_are_a_refusal_with_the_list_and_nothing_is_written()
    {
        _adapters.Adapters = [TestNetwork.Home(), TestNetwork.Adapter("Wi-Fi", 9, "10.0.0.8", "10.0.0.1")];

        int exit = Command(FileIn()).Run(_output);

        Assert.Equal(1, exit);
        Assert.False(Directory.Exists(NetworkFolder));
        Assert.Equal(0, _adapters.ResolveCalls);
        string report = _output.ToString();
        Assert.Contains("192.168.50.10", report, StringComparison.Ordinal);
        Assert.Contains("10.0.0.8", report, StringComparison.Ordinal);
        Assert.Contains("exactly one", report, StringComparison.Ordinal);
    }

    [Fact]
    public void A_silent_router_is_a_refusal_and_nothing_is_written()
    {
        _adapters.Answer = _ => null;

        int exit = Command(FileIn()).Run(_output);

        Assert.Equal(1, exit);
        Assert.False(Directory.Exists(NetworkFolder));
        Assert.Contains("did not answer", _output.ToString(), StringComparison.Ordinal);
    }

    // An all-zero MAC is no router: it is never remembered.
    [Fact]
    public void An_all_zero_MAC_is_a_refusal_and_nothing_is_written()
    {
        _adapters.Answer = _ => PhysicalAddress.Parse("00-00-00-00-00-00");

        int exit = Command(FileIn()).Run(_output);

        Assert.Equal(1, exit);
        Assert.False(Directory.Exists(NetworkFolder));
        Assert.Contains("did not answer", _output.ToString(), StringComparison.Ordinal);
    }

    // Spec 1.1.2: the folder is checked on every run, before the adapters are looked at: a refusal about the folder, not about the PC.
    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    public void A_folder_outside_data_is_a_refusal_that_names_the_setting_whatever_the_adapters_are(int adapterCount)
    {
        _adapters.Adapters = [.. new[]
        {
            TestNetwork.Home(), TestNetwork.Adapter("Wi-Fi", 9, "10.0.0.8", "10.0.0.1"),
        }.Take(adapterCount)];

        int exit = Command(FileIn("../../elsewhere")).Run(_output);

        Assert.Equal(1, exit);
        string report = _output.ToString();
        Assert.Contains("Atlas:Network:Path", report, StringComparison.Ordinal);
        Assert.Contains("Refused", report, StringComparison.Ordinal);
        Assert.Equal(0, _adapters.ListCalls);
        Assert.Equal(0, _adapters.ResolveCalls);
        Assert.False(Directory.Exists(Path.Combine(_repository, "elsewhere")));
    }

    // TD-33: a folder that is inside data by its path but is a junction (or a symbolic link) to a folder outside is refused, and nothing
    // is written where the link leads; a link higher up, between data and the folder, is refused the same way.
    [Theory]
    [InlineData("network", "../../data/network")]
    [InlineData("deep", "../../data/deep/network")]
    public void A_folder_inside_data_that_is_a_link_outside_is_a_refusal_and_nothing_is_written(string link, string path)
    {
        string outside = Path.Combine(_repository, "elsewhere");
        Directory.CreateDirectory(outside);
        Directory.CreateDirectory(Path.Combine(_repository, "data"));
        if (!SkyFolderTools.TryLinkFolder(Path.Combine(_repository, "data", link), outside))
        {
            Assert.Skip("Neither a junction nor a symbolic link to a folder could be created by this account.");
        }

        int exit = Command(FileIn(path)).Run(_output);

        Assert.Equal(1, exit);
        Assert.Contains("Atlas:Network:Path", _output.ToString(), StringComparison.Ordinal);
        Assert.Empty(Directory.EnumerateFileSystemEntries(outside, "*", SearchOption.AllDirectories));
        Assert.Throws<InvalidOperationException>(() => FileIn(path).Read());
    }

    // data itself may be a link: in a git worktree it is a junction to the data folder of the main working copy.
    [Fact]
    public void A_data_folder_that_is_itself_a_link_is_accepted_and_the_file_is_written_where_it_leads()
    {
        string target = Path.Combine(_repository, "real-data");
        Directory.CreateDirectory(target);
        if (!SkyFolderTools.TryLinkFolder(Path.Combine(_repository, "data"), target))
        {
            Assert.Skip("Neither a junction nor a symbolic link to a folder could be created by this account.");
        }

        HomeRouterFile file = FileIn();
        int exit = Command(file).Run(_output);

        Assert.Equal(0, exit);
        Assert.True(File.Exists(Path.Combine(target, "network", HomeRouterFile.FileName)));
        Assert.Equal(TestNetwork.Router, file.Read());
    }

    [Fact]
    public void A_folder_outside_data_is_a_refusal_for_a_silent_router_too()
    {
        _adapters.Answer = _ => null;

        int exit = Command(FileIn("../../elsewhere")).Run(_output);

        Assert.Equal(1, exit);
        Assert.Contains("Atlas:Network:Path", _output.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public void Home_network_remember_is_read_and_anything_else_after_it_is_a_mistake_of_the_arguments()
    {
        Assert.NotNull(HomeNetworkArguments.Parse(["home-network", "remember"]));
        Assert.Null(HomeNetworkArguments.Parse([]));
        Assert.Null(HomeNetworkArguments.Parse(["migrate", "--database", "atlas_test"]));
        Assert.Throws<ArgumentException>(() => HomeNetworkArguments.Parse(["home-network"]));
        Assert.Throws<ArgumentException>(() => HomeNetworkArguments.Parse(["home-network", "forget"]));
        Assert.Throws<ArgumentException>(() => HomeNetworkArguments.Parse(["home-network", "remember", "now"]));
    }

    [Fact]
    public void The_command_line_gives_the_service_migrate_or_home_network_remember()
    {
        Assert.IsType<LaunchMode.Serve>(CommandLine.Parse([]));
        Assert.IsType<LaunchMode.Serve>(CommandLine.Parse(["--urls", "http://127.0.0.1:5091"]));
        LaunchMode parsed = CommandLine.Parse(["migrate", "--database", "atlas_test", "--compare"]);
        LaunchMode.Migrate migrate = Assert.IsType<LaunchMode.Migrate>(parsed);
        Assert.Equal(new MigrateArguments("atlas_test", Compare: true), migrate.Arguments);
        Assert.IsType<LaunchMode.RememberHomeNetwork>(CommandLine.Parse(["home-network", "remember"]));
    }

    [Theory]
    [InlineData("migrate")]
    [InlineData("migrate", "--database")]
    [InlineData("migrate", "--database", "atlas_test", "--nonsense")]
    [InlineData("home-network")]
    [InlineData("home-network", "forget")]
    public void A_command_with_wrong_arguments_is_an_argument_error_with_its_usage(params string[] args)
    {
        ArgumentException error = Assert.Throws<ArgumentException>(() => CommandLine.Parse(args));

        Assert.Contains("usage", error.Message, StringComparison.Ordinal);
    }

    // A command word after other arguments is a mistake, not a start of the service: on 11 December
    // "--contentRoot <path> home-network remember" started the service on the working database instead of the command.
    [Theory]
    [InlineData("--contentRoot", "../src/Atlas.Api", "home-network", "remember")]
    [InlineData("--urls", "http://127.0.0.1:5091", "migrate", "--database", "atlas_test")]
    [InlineData("--Atlas:ForceDry", "true", "home-network")]
    public void A_command_word_that_is_not_first_is_an_argument_error_not_the_service(params string[] args)
    {
        ArgumentException error = Assert.Throws<ArgumentException>(() => CommandLine.Parse(args));

        Assert.Contains("first", error.Message, StringComparison.Ordinal);
    }

    // A typo of a command word must never become a start of the service: serve-mode arguments always start with "-".
    [Theory]
    [InlineData("homenetwork", "remember")]
    [InlineData("home_network", "remember")]
    [InlineData("Migrate", "--database", "atlas_test")]
    [InlineData("migrat")]
    [InlineData("remember")]
    [InlineData("http://127.0.0.1:5091")]
    public void A_first_argument_that_is_no_command_word_and_does_not_start_with_a_hyphen_is_an_argument_error(params string[] args)
    {
        ArgumentException error = Assert.Throws<ArgumentException>(() => CommandLine.Parse(args));

        Assert.Contains("nothing was started", error.Message, StringComparison.Ordinal);
    }

    // The host of the command is built as Program.cs builds it, with no database, no password file and no Urls; the command still runs
    // on the adapters the test puts in and the real file of a temporary repository (the former step 0.2 of the plan).
    [Fact]
    public void The_host_of_the_command_is_built_without_a_database_a_password_file_or_Urls()
    {
        using WebApplication app = BuildHost(file: FileIn(), homeAddress: "");

        int exit = app.Services.GetRequiredService<IHomeNetworkCommand>().Run(_output);

        Assert.Equal(0, exit);
        Assert.Equal(TestNetwork.Router, FileIn().Read());
    }

    // The command asks for the options of the file, and the options check the whole section: a wrong home address refuses the command
    // with the message of the check, never with a stack trace.
    [Fact]
    public void A_wrong_home_address_in_the_settings_is_a_refusal_with_the_message_and_not_an_exception()
    {
        using WebApplication app = BuildHost(file: null, homeAddress: "nonsense");

        int exit = app.Services.GetRequiredService<IHomeNetworkCommand>().Run(_output);

        Assert.Equal(1, exit);
        string report = _output.ToString();
        Assert.Contains("Refused", report, StringComparison.Ordinal);
        Assert.Contains("Atlas:Network:HomeAddress", report, StringComparison.Ordinal);
        Assert.Equal(0, _adapters.ListCalls);
    }

    private WebApplication BuildHost(IHomeRouterFile? file, string homeAddress)
    {
        WebApplicationBuilder builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { ContentRootPath = TestSettings.ServiceContentRoot, EnvironmentName = "Test" });
        builder.Configuration["Atlas:Db:Database"] = "";
        builder.Configuration["Atlas:Db:PasswordFile"] = Path.Combine(Path.GetTempPath(), "no-password-" + Guid.NewGuid().ToString("N"));
        builder.Configuration["Atlas:Network:HomeAddress"] = homeAddress;
        // Never the real data folder: this path is outside it, so even a file that is reached refuses.
        builder.Configuration["Atlas:Network:Path"] = Path.Combine(_repository, "elsewhere");
        builder.Configuration["Urls"] = null;
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.AddAtlasPlatform(serves: false);
        builder.Services.RemoveAll<INetworkAdapters>();
        builder.Services.AddSingleton<INetworkAdapters>(_adapters);
        if (file is not null)
        {
            builder.Services.RemoveAll<IHomeRouterFile>();
            builder.Services.AddSingleton(file);
        }

        return builder.Build();
    }
}
