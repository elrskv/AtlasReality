using System.Net;
using Atlas.Infrastructure.Network;
using Atlas.Infrastructure.Settings;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.Options;

namespace Atlas.Tests.Platform;

/// <summary>The settings of the home network: what the address may be and where the folder is (spec B002, criterion 9).</summary>
public sealed class NetworkOptionsTests
{
    private static readonly string Root = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "atlas-content-root", "src", "api"));

    private readonly NetworkOptionsValidator _validator = new NetworkOptionsValidator(new FakeHostEnvironment(Root));

    [Fact]
    public void The_default_is_no_home_address_and_the_network_folder_inside_data()
    {
        var options = new NetworkOptions();

        Assert.Equal("", options.HomeAddress);
        Assert.Equal("../../data/network", options.Path);
        Assert.Equal(Path.GetFullPath(Path.Combine(Root, "..", "..", "data", "network")), options.FullPath(Root));
        Assert.Equal(Path.GetFullPath(Path.Combine(Root, "..", "..", "data")), NetworkOptions.DataRoot(Root));
        Assert.True(_validator.Validate(null, options).Succeeded);
    }

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    [InlineData("auto")]
    [InlineData("192.168.50.10")]
    [InlineData("192.168.0.1")]
    [InlineData("10.0.0.5")]
    [InlineData("10.255.255.254")]
    [InlineData("172.16.0.1")]
    [InlineData("172.31.255.255")]
    public void An_empty_value_auto_and_a_private_address_are_accepted(string home)
        => Assert.True(_validator.Validate(null, new NetworkOptions { HomeAddress = home }).Succeeded);

    [Theory]
    [InlineData("0.0.0.0")]
    [InlineData("8.8.8.8")]
    [InlineData("127.0.0.1")]
    [InlineData("169.254.1.1")]
    [InlineData("172.15.0.1")]
    [InlineData("172.32.0.1")]
    [InlineData("192.169.0.1")]
    [InlineData("nonsense")]
    [InlineData("AUTO")]
    [InlineData("192.168.1")]
    [InlineData("192.168.50.10:5090")]
    [InlineData("192.168.050.10x")]
    [InlineData("192.168.50.256")]
    [InlineData("192.168.010.1")]
    [InlineData("010.0.0.1")]
    [InlineData("192.168.50.01")]
    [InlineData("192.168.50.00")]
    [InlineData("192.168.50.10.1")]
    [InlineData("::1")]
    [InlineData("fe80::1")]
    [InlineData("http://192.168.50.10")]
    public void Anything_else_stops_the_start_and_the_message_names_the_setting(string home)
    {
        ValidateOptionsResult result = _validator.Validate(null, new NetworkOptions { HomeAddress = home });

        Assert.True(result.Failed);
        Assert.Contains("Atlas:Network:HomeAddress", result.FailureMessage, StringComparison.Ordinal);
    }

    [Fact]
    public void An_empty_or_unusable_folder_path_is_refused_and_named()
    {
        ValidateOptionsResult empty = _validator.Validate(null, new NetworkOptions { Path = " " });
        ValidateOptionsResult unusable = _validator.Validate(null, new NetworkOptions { Path = "bad\0path" });

        Assert.Contains("Atlas:Network:Path", empty.FailureMessage, StringComparison.Ordinal);
        Assert.Contains("Atlas:Network:Path", unusable.FailureMessage, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("10.1.2.3", true)]
    [InlineData("172.20.0.1", true)]
    [InlineData("192.168.50.10", true)]
    [InlineData("11.0.0.1", false)]
    [InlineData("100.64.0.1", false)]
    public void Private_ranges_are_ten_172_16_to_31_and_192_168(string text, bool expected)
        => Assert.Equal(expected, PrivateAddress.IsPrivate(IPAddress.Parse(text)));

    [Fact]
    public void An_IPv6_address_is_never_private_here()
    {
        Assert.False(PrivateAddress.IsPrivate(IPAddress.IPv6Loopback));
        Assert.False(PrivateAddress.IsPrivate(IPAddress.Parse("fd00::1")));
    }
}
