using System.Reflection;
using Atlas.Infrastructure.Network;
using Microsoft.AspNetCore.HostFiltering;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// The hosts a request may name in its <c>Host</c> header come from the <see cref="ListenPlan"/>, not from <c>AllowedHosts</c>
/// (spec B002, clarification 12): another name, for example <c>example.com</c> or <c>[::1]</c>, gets 400 from the host filter of the
/// framework. A DNS-rebinding page cannot reach the service under its own name.
/// </summary>
internal sealed class HostFilterSetup(IServiceProvider services) : IPostConfigureOptions<HostFilteringOptions>
{
    /// <summary>The build of the OpenAPI description starts the host filter without a request; it gets a fixed list.</summary>
    private static readonly string[] BuildHosts = ["localhost", "127.0.0.1"];

    /// <summary>Replaces the list of the framework, whatever <c>AllowedHosts</c> says.</summary>
    /// <param name="name">The name of the options; the filter reads the unnamed ones.</param>
    /// <param name="options">The options of the host filter.</param>
    public void PostConfigure(string? name, HostFilteringOptions options)
        => options.AllowedHosts = IsDescriptionBuild() ? [.. BuildHosts] : [.. services.GetRequiredService<ListenPlan>().Hosts];

    // The tool that writes openapi/v1.json at build time is the entry assembly then; it builds the pipeline and never serves a request.
    private static bool IsDescriptionBuild() => Assembly.GetEntryAssembly()?.GetName().Name == "GetDocument.Insider";
}
