using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;

namespace Atlas.Tests.Infrastructure;

/// <summary>A host environment with a content root the test chooses.</summary>
internal sealed class FakeHostEnvironment(string contentRoot) : IHostEnvironment
{
    public string EnvironmentName { get; set; } = "Test";

    public string ApplicationName { get; set; } = "Atlas";

    public string ContentRootPath { get; set; } = contentRoot;

    public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
}
