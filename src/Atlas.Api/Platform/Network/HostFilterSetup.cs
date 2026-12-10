using Atlas.Infrastructure.Network;
using Microsoft.AspNetCore.HostFiltering;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform.Network;

/// <summary>
/// The hosts a request may name in its <c>Host</c> header come from the <see cref="ListenPlan"/>, not from <c>AllowedHosts</c>
/// (spec B002, clarification 8): another name, for example <c>example.com</c> or <c>[::1]</c>, gets 400 from the host filter of the
/// framework. A DNS-rebinding page cannot reach the service under its own name.
/// </summary>
internal sealed class HostFilterSetup(IServiceProvider services) : IPostConfigureOptions<HostFilteringOptions>
{
    /// <summary>The build of the OpenAPI description starts the host filter without a request; it gets a fixed list.</summary>
    private static readonly string[] BuildHosts = ["localhost", "127.0.0.1"];

    /// <summary>Replaces the list of the framework, whatever <c>AllowedHosts</c> says; an empty <c>Host</c> is refused too.</summary>
    /// <param name="name">The name of the options; the filter reads the unnamed ones.</param>
    /// <param name="options">The options of the host filter.</param>
    public void PostConfigure(string? name, HostFilteringOptions options)
    {
        options.AllowedHosts = BuildMode.IsDescriptionBuild ? [.. BuildHosts] : [.. services.GetRequiredService<ListenPlan>().Hosts];
        // HTTP/1.0 may come without Host; the framework lets such a request in by default.
        options.AllowEmptyHosts = false;
        // The refusal has no body: the framework would name the rejected host in plain text (spec B001, criterion 15ж).
        options.IncludeFailureMessage = false;
    }
}
