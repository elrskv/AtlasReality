using Microsoft.AspNetCore.StaticFiles;

namespace Atlas.Api.Platform.Sky;

/// <summary>
/// The only file types the sky is served as: those of the sky build. A file with another extension (<c>.pfx</c>, <c>.crt</c>, <c>.key</c>
/// among them) is never given out, whatever lies in the folder. The extension is compared without regard to case: <c>Logo.PNG</c> is a PNG.
/// </summary>
internal sealed class SkyContentTypes() : FileExtensionContentTypeProvider(new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
{
    [".html"] = "text/html",
    [".js"] = "text/javascript",
    [".css"] = "text/css",
    [".map"] = "application/json",
    [".json"] = "application/json",
    [".svg"] = "image/svg+xml",
    [".png"] = "image/png",
    [".jpg"] = "image/jpeg",
    [".webp"] = "image/webp",
    [".woff"] = "font/woff",
    [".woff2"] = "font/woff2",
    [".glb"] = "model/gltf-binary",
    [".ktx2"] = "image/ktx2",
    [".wasm"] = "application/wasm",
});
