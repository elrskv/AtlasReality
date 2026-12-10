using System.Net;
using Atlas.Infrastructure.Network;

namespace Atlas.Tests.Platform;

/// <summary>The loopback part of the plan of what the service listens on (spec B002, clarification 17; criteria 10-12).</summary>
public sealed class ListenPlannerTests
{
    private readonly ListenPlanner _planner = new ListenPlanner();

    [Theory]
    [InlineData("http://127.0.0.1:5090", 5090)]
    [InlineData("http://127.0.0.1:5091/", 5091)]
    [InlineData(" http://127.0.0.1:5092 ; ", 5092)]
    [InlineData("HTTP://127.0.0.1:1", 1)]
    [InlineData("http://127.0.0.1:65535", 65535)]
    public void One_loopback_address_gives_its_port(string urls, int port)
    {
        ListenPlan plan = _planner.Plan(urls);

        Assert.Equal(port, plan.Port);
        Assert.Equal([IPAddress.Loopback], plan.Addresses);
        Assert.Empty(plan.Warnings);
    }

    [Fact]
    public void Hosts_and_own_origins_are_the_two_loopback_names_with_the_port()
    {
        ListenPlan plan = _planner.Plan("http://127.0.0.1:5091");

        Assert.Equal(["localhost", "127.0.0.1"], plan.Hosts);
        Assert.Equal(["http://localhost:5091", "http://127.0.0.1:5091"], plan.Origins);
    }

    // A browser leaves the default port out of the Origin it sends.
    [Fact]
    public void Port_80_is_left_out_of_the_own_origins()
    {
        ListenPlan plan = _planner.Plan("http://127.0.0.1:80");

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
        InvalidOperationException error = Assert.Throws<InvalidOperationException>(() => _planner.Plan(urls));

        Assert.Contains("Urls", error.Message, StringComparison.Ordinal);
    }
}
