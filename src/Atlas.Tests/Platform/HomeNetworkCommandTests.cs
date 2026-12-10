using System.Net.NetworkInformation;
using Atlas.Api.Platform;
using Atlas.Api.Platform.Commands;
using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Persistence.Migrating;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Platform;

/// <summary>
/// The command <c>home-network remember</c> and the reading of the command line (spec B002, clarification 6; plan 1.1, T30). Adapters and
/// the file of the router are the test's own: the real <c>data\network</c> is never touched and no command asks the real network.
/// </summary>
public sealed class HomeNetworkCommandTests : IDisposable
{
    private readonly StubNetworkAdapters _adapters = new StubNetworkAdapters(TestNetwork.Home());

    private readonly StubHomeRouterFile _file = new StubHomeRouterFile();

    private readonly StringWriter _output = new StringWriter();

    public void Dispose() => _output.Dispose();

    private HomeNetworkCommand Command(INetworkAdapters? adapters = null, IHomeRouterFile? file = null)
        => new HomeNetworkCommand(new HomeCandidateFinder(adapters ?? _adapters), adapters ?? _adapters, file ?? _file);

    [Fact]
    public void One_candidate_is_remembered_and_the_adapter_the_address_and_the_MAC_are_printed()
    {
        int exit = Command().Run(_output);

        Assert.Equal(0, exit);
        Assert.Equal(TestNetwork.Router, _file.Remembered);
        Assert.Equal(1, _file.Writes);
        string report = _output.ToString();
        Assert.Contains("Ethernet", report, StringComparison.Ordinal);
        Assert.Contains("192.168.50.10", report, StringComparison.Ordinal);
        Assert.Contains("02-00-00-00-00-01", report, StringComparison.Ordinal);
    }

    [Fact]
    public void No_candidate_is_a_refusal_and_nothing_is_written()
    {
        _adapters.Adapters = [];

        int exit = Command().Run(_output);

        Assert.Equal(1, exit);
        Assert.Equal(0, _file.Writes);
        Assert.Equal(0, _adapters.ResolveCalls);
        Assert.Contains("Refused", _output.ToString(), StringComparison.Ordinal);
    }

    // Several candidates: the command does not guess between Wi-Fi, Ethernet and a VPN; it lists them and stops (plan, amendment 3).
    [Fact]
    public void Several_candidates_are_a_refusal_with_the_list_and_nothing_is_written()
    {
        _adapters.Adapters = [TestNetwork.Home(), TestNetwork.Adapter("Wi-Fi", 9, "10.0.0.8", "10.0.0.1")];

        int exit = Command().Run(_output);

        Assert.Equal(1, exit);
        Assert.Equal(0, _file.Writes);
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

        int exit = Command().Run(_output);

        Assert.Equal(1, exit);
        Assert.Equal(0, _file.Writes);
        Assert.Contains("did not answer", _output.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public void A_folder_outside_data_is_a_refusal_that_names_the_setting()
    {
        int exit = Command(file: new RefusingFile()).Run(_output);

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

    // The host of the command is built as Program.cs builds it, with no database, no password file, no Urls and a wrong home address;
    // the command still runs on the adapters and the file the test puts in (the former step 0.2 of the plan).
    [Fact]
    public void The_host_of_the_command_is_built_without_a_database_a_password_file_or_a_valid_network_setting()
    {
        WebApplicationBuilder builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { ContentRootPath = TestSettings.ServiceContentRoot, EnvironmentName = "Test" });
        builder.Configuration["Atlas:Db:Database"] = "";
        builder.Configuration["Atlas:Db:PasswordFile"] = Path.Combine(Path.GetTempPath(), "no-password-" + Guid.NewGuid().ToString("N"));
        builder.Configuration["Atlas:Network:HomeAddress"] = "nonsense";
        builder.Configuration["Urls"] = null;
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.AddAtlasPlatform(serves: false);
        builder.Services.RemoveAll<INetworkAdapters>();
        builder.Services.AddSingleton<INetworkAdapters>(_adapters);
        builder.Services.RemoveAll<IHomeRouterFile>();
        builder.Services.AddSingleton<IHomeRouterFile>(_file);
        using WebApplication app = builder.Build();

        int exit = app.Services.GetRequiredService<IHomeNetworkCommand>().Run(_output);

        Assert.Equal(0, exit);
        Assert.Equal(TestNetwork.Router, _file.Remembered);
    }

    private sealed class RefusingFile : IHomeRouterFile
    {
        public PhysicalAddress? Read() => throw new InvalidOperationException("Atlas:Network:Path is outside the data folder.");

        public void Write(PhysicalAddress mac) => throw new InvalidOperationException("Atlas:Network:Path is outside the data folder.");
    }
}
