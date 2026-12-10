using System.Net;
using System.Net.NetworkInformation;
using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Settings;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Platform;

/// <summary>
/// The choice of candidates among the adapters and the file of the router (spec B002, clarification 6). Adapters are the test's own
/// list; the file lives in a temporary repository whose <c>data</c> folder is the one the check allows. The real <c>data\network</c>
/// is never touched.
/// </summary>
public sealed class HomeNetworkFilesTests : IDisposable
{
    // <temp>/<guid>/src/api is the content root, so <temp>/<guid>/data is the data folder two levels above it.
    private readonly string _repository = Path.Combine(Path.GetTempPath(), "atlas-tests-" + Guid.NewGuid().ToString("N"));

    private string ContentRoot => Path.Combine(_repository, "src", "api");

    public void Dispose()
    {
        if (Directory.Exists(_repository))
        {
            Directory.Delete(_repository, recursive: true);
        }

        GC.SuppressFinalize(this);
    }

    [Fact]
    public void Candidates_are_the_private_addresses_of_the_adapters_and_nothing_else()
    {
        var adapters = new StubNetworkAdapters(
            TestNetwork.Home(),
            TestNetwork.Adapter("Wi-Fi", 9, "10.0.0.8", "10.0.0.1"),
            TestNetwork.Adapter("Public", 12, "203.0.113.5", "203.0.113.1"),
            TestNetwork.Adapter("Link", 14, "169.254.3.4", "169.254.3.1"));

        IReadOnlyList<NetworkAdapter> found = new HomeCandidateFinder(adapters).All();

        Assert.Equal(["192.168.50.10", "10.0.0.8"], found.Select(a => a.Address.ToString()));
    }

    [Fact]
    public void No_adapters_give_no_candidates() => Assert.Empty(new HomeCandidateFinder(new StubNetworkAdapters()).All());

    [Fact]
    public void A_given_address_is_looked_for_among_all_candidates_and_may_be_absent()
    {
        var finder = new HomeCandidateFinder(new StubNetworkAdapters(
            TestNetwork.Home(), TestNetwork.Adapter("Wi-Fi", 9, "10.0.0.8", "10.0.0.1")));

        Assert.Equal("Wi-Fi", finder.Find(IPAddress.Parse("10.0.0.8"))?.Name);
        Assert.Null(finder.Find(IPAddress.Parse("10.255.255.254")));
    }

    [Fact]
    public void The_same_address_twice_is_one_candidate()
    {
        var adapters = new StubNetworkAdapters(TestNetwork.Home(), TestNetwork.Home());

        Assert.Single(new HomeCandidateFinder(adapters).All());
    }

    [Fact]
    public void There_is_no_file_until_the_router_is_written_and_what_is_written_is_read_back()
    {
        HomeRouterFile file = FileIn("../../data/network");

        Assert.Null(file.Read());

        file.Write(TestNetwork.Router);

        Assert.Equal(TestNetwork.Router, file.Read());
        string text = File.ReadAllText(Path.Combine(_repository, "data", "network", "home-router.txt")).Trim();
        Assert.Equal("02-00-00-00-00-01", text);
    }

    [Fact]
    public void A_new_write_replaces_the_old_one_and_leaves_no_temporary_file()
    {
        HomeRouterFile file = FileIn("../../data/network");
        file.Write(TestNetwork.Router);

        file.Write(TestNetwork.OtherRouter);

        Assert.Equal(TestNetwork.OtherRouter, file.Read());
        Assert.Equal(["home-router.txt"], Directory.GetFiles(Path.Combine(_repository, "data", "network")).Select(Path.GetFileName));
    }

    [Theory]
    [InlineData("")]
    [InlineData("not a mac")]
    [InlineData("02-00-00-00-00")]
    [InlineData("zz-00-00-00-00-01")]
    public void A_file_that_holds_no_address_is_read_as_no_file(string content)
    {
        string folder = Path.Combine(_repository, "data", "network");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "home-router.txt"), content);

        Assert.Null(FileIn("../../data/network").Read());
    }

    [Theory]
    [InlineData("02:00:00:00:00:01")]
    [InlineData("020000000001")]
    [InlineData("  02-00-00-00-00-01 \r\n")]
    public void The_usual_forms_of_a_MAC_are_read(string content)
    {
        string folder = Path.Combine(_repository, "data", "network");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "home-router.txt"), content);

        Assert.Equal(TestNetwork.Router, FileIn("../../data/network").Read());
    }

    [Theory]
    [InlineData("../../data")]
    [InlineData("../../data/a/b")]
    public void The_data_folder_and_what_lies_in_it_are_allowed(string path) => Assert.Null(FileIn(path).Read());

    [Theory]
    [InlineData("../../data/../outside")]
    [InlineData("../../elsewhere")]
    [InlineData("..")]
    public void A_folder_outside_data_is_refused_for_reading_and_writing_and_the_setting_is_named(string path)
    {
        HomeRouterFile file = FileIn(path);

        InvalidOperationException reading = Assert.Throws<InvalidOperationException>(file.Read);
        InvalidOperationException writing = Assert.Throws<InvalidOperationException>(() => file.Write(TestNetwork.Router));

        Assert.Contains("Atlas:Network:Path", reading.Message, StringComparison.Ordinal);
        Assert.Contains("Atlas:Network:Path", writing.Message, StringComparison.Ordinal);
        Assert.False(Directory.Exists(Path.Combine(_repository, "elsewhere")));
    }

    [Fact]
    public void An_absolute_folder_outside_data_is_refused()
    {
        HomeRouterFile file = FileIn(Path.Combine(Path.GetTempPath(), "atlas-elsewhere-" + Guid.NewGuid().ToString("N")));

        Assert.Throws<InvalidOperationException>(file.Read);
    }

    [Fact]
    public void A_folder_whose_name_only_starts_like_data_is_outside()
        => Assert.Throws<InvalidOperationException>(FileIn("../../data-other/network").Read);

    [Fact]
    public void The_MAC_text_is_six_hyphenated_upper_case_pairs()
    {
        Assert.Equal("0A-1B-2C-3D-4E-5F", RouterMac.Format(PhysicalAddress.Parse("0a1b2c3d4e5f")));
        Assert.False(RouterMac.TryParse("0a-1b-2c", out _));
        Assert.False(RouterMac.TryParse(null, out _));
    }

    // An all-zero MAC is no router: not read from a file, not an answer of the adapters.
    [Theory]
    [InlineData("00-00-00-00-00-00")]
    [InlineData("000000000000")]
    public void An_all_zero_MAC_is_not_an_address(string text)
    {
        Assert.False(RouterMac.TryParse(text, out _));
        Assert.False(RouterMac.IsUsable(PhysicalAddress.Parse("00-00-00-00-00-00")));
        Assert.True(RouterMac.IsUsable(TestNetwork.Router));
    }

    [Fact]
    public void A_file_that_holds_an_all_zero_MAC_is_read_as_no_file()
    {
        string folder = Path.Combine(_repository, "data", "network");
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "home-router.txt"), "00-00-00-00-00-00");

        Assert.Null(FileIn("../../data/network").Read());
    }

    // A call of the system that failed reads as "not confirmed", not as an exception of the task.
    [Fact]
    public void A_faulted_question_to_the_router_reads_as_no_answer()
    {
        Task<PhysicalAddress?> faulted = Task.FromException<PhysicalAddress?>(new InvalidOperationException("boom"));

        Assert.Null(WindowsNetworkAdapters.Await(faulted, TimeSpan.FromSeconds(5)));
    }

    [Fact]
    public void A_question_that_never_returns_reads_as_no_answer_after_its_limit()
    {
        var never = new TaskCompletionSource<PhysicalAddress?>();

        Assert.Null(WindowsNetworkAdapters.Await(never.Task, TimeSpan.FromMilliseconds(20)));
    }

    [Fact]
    public void A_question_that_returns_gives_its_answer_unless_it_is_all_zero()
    {
        Assert.Equal(
            TestNetwork.Router,
            WindowsNetworkAdapters.Await(Task.FromResult<PhysicalAddress?>(TestNetwork.Router), TimeSpan.FromSeconds(5)));
        Assert.Null(WindowsNetworkAdapters.Await(
            Task.FromResult<PhysicalAddress?>(PhysicalAddress.Parse("00-00-00-00-00-00")), TimeSpan.FromSeconds(5)));
    }

    // Smoke test only: it reads the adapters of this PC and asserts nothing about the network (no MAC, no address is looked at).
    [Fact]
    public void The_real_adapters_can_be_listed_without_failing()
    {
        IReadOnlyList<NetworkAdapter> found = new WindowsNetworkAdapters().List();

        Assert.All(found, a => Assert.Equal(System.Net.Sockets.AddressFamily.InterNetwork, a.Address.AddressFamily));
    }

    private HomeRouterFile FileIn(string path)
    {
        return new HomeRouterFile(
            Options.Create(new NetworkOptions { Path = path }), new FakeHostEnvironment(ContentRoot));
    }
}
