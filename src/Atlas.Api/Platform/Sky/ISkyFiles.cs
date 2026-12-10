using Microsoft.Extensions.FileProviders;

namespace Atlas.Api.Platform.Sky;

/// <summary>The files of the built sky: a file provider over the sky folder that may not exist yet.</summary>
internal interface ISkyFiles : IFileProvider
{
    /// <summary>True when the folder has <c>index.html</c> now: the build is there. Asked at every request, no restart needed.</summary>
    bool HasIndex { get; }
}
