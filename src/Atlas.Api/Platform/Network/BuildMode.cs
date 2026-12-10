using System.Reflection;

namespace Atlas.Api.Platform.Network;

/// <summary>Tells which tool runs the program: the build of the OpenAPI description starts the host without serving anything.</summary>
internal static class BuildMode
{
    /// <summary>
    /// True when the entry assembly is the tool that writes <c>openapi/v1.json</c> at build time (<c>GetDocument.Insider</c>). It builds
    /// the pipeline and never serves a request, so nothing that reads the network, the certificates or the log of a start may run then.
    /// </summary>
    public static bool IsDescriptionBuild => Assembly.GetEntryAssembly()?.GetName().Name == "GetDocument.Insider";
}
