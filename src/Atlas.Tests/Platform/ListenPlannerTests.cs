using System.Net;
using System.Net.NetworkInformation;
using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Settings;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Platform;

/// <summary>
/// The plan of what the service listens on (spec B002, clarification 6 and 17; criteria 9-12). The adapters of the PC and the file of the
/// router are the test's own, so no result depends on the address the machine has today.
/// </summary>
public sealed class ListenPlannerTests
{
    private const string Urls = "http://127.0.0.1:5090";

    private readonly StubNetworkAdapters _adapters = new StubNetworkAdapters(TestNetwork.Home());

    private readonly StubHomeRouterFile _file = new StubHomeRouterFile(TestNetwork.Router);

    private ListenPlanner Planner(string home = "")
        => new ListenPlanner(Options.Create(new NetworkOptions { HomeAddress = home }), _adapters, _file);

    [Theory]
    [InlineData("http://127.0.0.1:5090", 5090)]
    [InlineData("http://127.0.0.1:5091/", 5091)]
    [InlineData(" http://127.0.0.1:5092 ; ", 5092)]
    [InlineData("HTTP://127.0.0.1:1", 1)]
    [InlineData("http://127.0.0.1:65535", 65535)]
    public void One_loopback_address_gives_its_port(string urls, int port)
    {
        ListenPlan plan = Planner().Plan(urls);

        Assert.Equal(port, plan.Port);
        Assert.Equal([IPAddress.Loopback], plan.Addresses);
        Assert.Empty(plan.Warnings);
        Assert.Null(plan.Home);
    }

    [Fact]
    public void Hosts_and_own_origins_are_the_two_loopback_names_with_the_port()
    {
        ListenPlan plan = Planner().Plan("http://127.0.0.1:5091");

        Assert.Equal(["localhost", "127.0.0.1"], plan.Hosts);
        Assert.Equal(["http://localhost:5091", "http://127.0.0.1:5091"], plan.Origins);
    }

    // A browser leaves the default port out of the Origin it sends.
    [Fact]
    public void Port_80_is_left_out_of_the_own_origins()
    {
        ListenPlan plan = Planner().Plan("http://127.0.0.1:80");

        Assert.Equal(80, plan.Port);
        Assert.Equal(["http://localhost", "http://127.0.0.1"], plan.Origins);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(";")]
    [InlineData("http://127.0.0.1")]
    [InlineData("http://127.0.0.1:0")]
    [InlineData("http://127.0.0.1:65536")]
    [InlineData("http://127.0.0.1:123456")]
    [InlineData("https://127.0.0.1:5090")]
    [InlineData("http://localhost:5090")]
    [InlineData("http://0.0.0.0:5090")]
    [InlineData("http://*:5090")]
    [InlineData("http://[::1]:5090")]
    [InlineData("http://192.168.50.10:5090")]
    [InlineData("http://127.0.0.1:5090/path")]
    [InlineData("http://127.0.0.1:5090;http://127.0.0.1:5091")]
    [InlineData("http://127.0.0.1:5090;http://localhost:5090")]
    public void Anything_but_exactly_one_loopback_address_stops_the_start_and_names_the_setting(string? urls)
    {
        InvalidOperationException error = Assert.Throws<InvalidOperationException>(() => Planner().Plan(urls));

        Assert.Contains("Urls", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void An_empty_home_address_asks_nothing_of_the_PC()
    {
        ListenPlan plan = Planner().Plan(Urls);

        Assert.Equal([IPAddress.Loopback], plan.Addresses);
        Assert.Equal(0, _adapters.ListCalls);
        Assert.Equal(0, _adapters.ResolveCalls);
        Assert.Equal(0, _file.Reads);
    }

    [Theory]
    [InlineData("192.168.50.10")]
    [InlineData("auto")]
    public void A_home_address_the_PC_has_on_the_remembered_router_is_listened_on_and_let_in(string home)
    {
        ListenPlan plan = Planner(home).Plan(Urls);

        Assert.Equal([IPAddress.Loopback, TestNetwork.HomeAddress], plan.Addresses);
        Assert.Equal(["localhost", "127.0.0.1", "192.168.50.10"], plan.Hosts);
        Assert.Equal(["http://localhost:5090", "http://127.0.0.1:5090", "http://192.168.50.10:5090"], plan.Origins);
        Assert.Empty(plan.Warnings);
        Assert.Equal(new HomeNetwork(TestNetwork.HomeAddress, TestNetwork.Router), plan.Home);
    }

    [Fact]
    public void The_home_origin_leaves_out_port_80_too()
    {
        ListenPlan plan = Planner("192.168.50.10").Plan("http://127.0.0.1:80");

        Assert.Contains("http://192.168.50.10", plan.Origins);
        Assert.DoesNotContain("http://192.168.50.10:80", plan.Origins);
    }

    // Criterion 9: a private address the PC does not have (the address changed): 127.0.0.1 and a warning that names the setting.
    [Fact]
    public void A_private_address_the_PC_does_not_have_gives_loopback_and_a_warning_with_the_setting_and_the_address()
    {
        ListenPlan plan = Planner("10.255.255.254").Plan(Urls);

        AssertLoopbackOnly(plan);
        string warning = Assert.Single(plan.Warnings);
        Assert.Contains("Atlas:Network:HomeAddress", warning, StringComparison.Ordinal);
        Assert.Contains("10.255.255.254", warning, StringComparison.Ordinal);
        Assert.DoesNotContain("10.255.255.254", string.Join(' ', plan.Hosts.Concat(plan.Origins)), StringComparison.Ordinal);
        Assert.Equal(0, _adapters.ResolveCalls);
    }

    [Fact]
    public void Auto_with_no_adapter_gives_loopback_and_a_warning_that_says_none_were_found()
    {
        _adapters.Adapters = [];

        ListenPlan plan = Planner("auto").Plan(Urls);

        AssertLoopbackOnly(plan);
        string warning = Assert.Single(plan.Warnings);
        Assert.Contains("Atlas:Network:HomeAddress", warning, StringComparison.Ordinal);
        Assert.Contains("none", warning, StringComparison.Ordinal);
    }

    [Fact]
    public void Auto_with_several_private_addresses_lists_them_and_listens_on_none()
    {
        _adapters.Adapters = [TestNetwork.Home(), TestNetwork.Adapter("Wi-Fi", 9, "10.0.0.8", "10.0.0.1")];

        ListenPlan plan = Planner("auto").Plan(Urls);

        AssertLoopbackOnly(plan);
        string warning = Assert.Single(plan.Warnings);
        Assert.Contains("192.168.50.10", warning, StringComparison.Ordinal);
        Assert.Contains("10.0.0.8", warning, StringComparison.Ordinal);
        Assert.Equal(0, _adapters.ResolveCalls);
    }

    [Fact]
    public void Auto_ignores_an_address_of_a_public_range()
    {
        _adapters.Adapters = [TestNetwork.Home(), TestNetwork.Adapter("Public", 12, "203.0.113.5", "203.0.113.1")];

        Assert.NotNull(Planner("auto").Plan(Urls).Home);
    }

    [Fact]
    public void An_explicit_address_is_found_among_several_and_its_own_router_is_asked()
    {
        NetworkAdapter wifi = TestNetwork.Adapter("Wi-Fi", 9, "10.0.0.8", "10.0.0.1");
        _adapters.Adapters = [TestNetwork.Home(), wifi];
        _adapters.Answer = a => a == wifi ? TestNetwork.OtherRouter : TestNetwork.Router;
        _file.Remembered = TestNetwork.OtherRouter;

        ListenPlan plan = Planner("10.0.0.8").Plan(Urls);

        Assert.Equal(IPAddress.Parse("10.0.0.8"), plan.Home?.Address);
        Assert.Equal(TestNetwork.OtherRouter, plan.Home?.RouterMac);
    }

    // Criterion 9: the same subnet behind another router (another network with the same range): loopback and the MAC that was found.
    [Fact]
    public void Another_router_in_the_same_subnet_gives_loopback_and_a_warning_with_the_found_MAC()
    {
        _adapters.Answer = _ => TestNetwork.OtherRouter;

        ListenPlan plan = Planner("192.168.50.10").Plan(Urls);

        AssertLoopbackOnly(plan);
        string warning = Assert.Single(plan.Warnings);
        Assert.Contains(RouterMac.Format(TestNetwork.OtherRouter), warning, StringComparison.Ordinal);
        Assert.DoesNotContain(RouterMac.Format(TestNetwork.Router), warning, StringComparison.Ordinal);
    }

    [Fact]
    public void The_same_check_holds_for_auto()
    {
        _adapters.Answer = _ => TestNetwork.OtherRouter;

        ListenPlan plan = Planner("auto").Plan(Urls);

        AssertLoopbackOnly(plan);
        Assert.Contains(RouterMac.Format(TestNetwork.OtherRouter), Assert.Single(plan.Warnings), StringComparison.Ordinal);
    }

    [Fact]
    public void No_file_of_the_router_gives_loopback_and_a_warning_that_names_the_command()
    {
        _file.Remembered = null;

        ListenPlan plan = Planner("192.168.50.10").Plan(Urls);

        AssertLoopbackOnly(plan);
        Assert.Contains("home-network remember", Assert.Single(plan.Warnings), StringComparison.Ordinal);
        Assert.Equal(0, _adapters.ResolveCalls);
    }

    [Fact]
    public void A_silent_router_gives_loopback_and_a_warning_that_it_did_not_answer()
    {
        _adapters.Answer = _ => null;

        ListenPlan plan = Planner("192.168.50.10").Plan(Urls);

        AssertLoopbackOnly(plan);
        Assert.Contains("did not answer", Assert.Single(plan.Warnings), StringComparison.Ordinal);
    }

    [Fact]
    public void The_router_is_asked_anew_for_every_plan()
    {
        Planner("192.168.50.10").Plan(Urls);
        Planner("192.168.50.10").Plan(Urls);

        Assert.Equal(2, _adapters.ResolveCalls);
    }

    // The validator stops the start first; a planner given a value it does not accept refuses by itself and names the setting.
    [Theory]
    [InlineData("0.0.0.0")]
    [InlineData("8.8.8.8")]
    [InlineData("nonsense")]
    public void A_value_that_is_not_empty_auto_or_a_private_address_is_refused_and_the_setting_is_named(string home)
    {
        InvalidOperationException error = Assert.Throws<InvalidOperationException>(() => Planner(home).Plan(Urls));

        Assert.Contains("Atlas:Network:HomeAddress", error.Message, StringComparison.Ordinal);
    }

    // Spec 1.1.2: with a home address set the folder is checked at once, whatever the adapters and the router say afterwards.
    [Theory]
    [InlineData("auto", 0)]
    [InlineData("auto", 2)]
    [InlineData("auto", 1)]
    [InlineData("10.255.255.254", 1)]
    [InlineData("192.168.50.10", 1)]
    public void A_folder_outside_data_stops_the_start_for_any_home_address_that_is_set(string home, int adapterCount)
    {
        _adapters.Adapters = [.. new[]
        {
            TestNetwork.Home(), TestNetwork.Adapter("Wi-Fi", 9, "10.0.0.8", "10.0.0.1"),
        }.Take(adapterCount)];
        _file.Refusal = "Atlas:Network:Path is outside the data folder.";
        _file.Remembered = null;

        InvalidOperationException error = Assert.Throws<InvalidOperationException>(() => Planner(home).Plan(Urls));

        Assert.Contains("Atlas:Network:Path", error.Message, StringComparison.Ordinal);
        Assert.Equal(1, _file.Checks);
        Assert.Equal(0, _adapters.ListCalls);
        Assert.Equal(0, _adapters.ResolveCalls);
    }

    [Fact]
    public void A_folder_outside_data_stops_the_start_when_the_router_is_silent()
    {
        _file.Refusal = "Atlas:Network:Path is outside the data folder.";
        _adapters.Answer = _ => null;

        Assert.Throws<InvalidOperationException>(() => Planner("192.168.50.10").Plan(Urls));
    }

    [Fact]
    public void An_empty_home_address_does_not_look_at_the_folder()
    {
        _file.Refusal = "Atlas:Network:Path is outside the data folder.";

        ListenPlan plan = Planner().Plan(Urls);

        Assert.Null(plan.Home);
        Assert.Equal(0, _file.Checks);
    }

    // An all-zero MAC is no address of a router: it is never a match, even when the file somehow holds it.
    [Fact]
    public void An_all_zero_MAC_is_never_the_router()
    {
        var zero =PhysicalAddress.Parse("00-00-00-00-00-00");
        _adapters.Answer = _ => zero;
        _file.Remembered = zero;

        ListenPlan plan = Planner("192.168.50.10").Plan(Urls);

        AssertLoopbackOnly(plan);
        Assert.Single(plan.Warnings);
    }

    private static void AssertLoopbackOnly(ListenPlan plan)
    {
        Assert.Equal([IPAddress.Loopback], plan.Addresses);
        Assert.Equal(["localhost", "127.0.0.1"], plan.Hosts);
        Assert.Equal(["http://localhost:5090", "http://127.0.0.1:5090"], plan.Origins);
        Assert.Null(plan.Home);
    }
}
