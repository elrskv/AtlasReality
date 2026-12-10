using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace Atlas.Tests.Infrastructure;

/// <summary>The settings of the sky folder: a relative path is read from the content root (spec B002, criterion 4).</summary>
public sealed class SkyOptionsTests
{
    private static readonly string Root = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "atlas-content-root", "api"));

    [Fact]
    public void The_default_is_the_build_of_the_sky_next_to_the_service()
    {
        Assert.Equal("../sky/dist", new SkyOptions().Path);
        Assert.Equal(Path.GetFullPath(Path.Combine(Root, "..", "sky", "dist")), new SkyOptions().FullPath(Root));
    }

    [Fact]
    public void A_relative_path_is_read_from_the_content_root_and_an_absolute_one_stays()
    {
        string absolute = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "somewhere"));

        Assert.Equal(Path.Combine(Root, "dist"), new SkyOptions { Path = "dist" }.FullPath(Root));
        Assert.Equal(absolute, new SkyOptions { Path = absolute }.FullPath(Root));
    }

    [Fact]
    public void The_validator_accepts_a_usable_path_and_refuses_an_empty_or_unusable_one()
    {
        var validator = new SkyOptionsValidator(new Environment(Root));

        Assert.True(validator.Validate(null, new SkyOptions()).Succeeded);
        Assert.True(validator.Validate(null, new SkyOptions { Path = " " }).Failed);
        Assert.True(validator.Validate(null, new SkyOptions { Path = "bad\0path" }).Failed);
    }

    private sealed class Environment(string root) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Test";

        public string ApplicationName { get; set; } = "Atlas";

        public string ContentRootPath { get; set; } = root;

        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
