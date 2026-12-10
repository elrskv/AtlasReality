using Microsoft.AspNetCore.ResponseCompression;

namespace Atlas.Api.Platform.Network;

/// <summary>Response compression: brotli and gzip, also over https (spec B002, clarification on compression).</summary>
internal static class CompressionSetup
{
    /// <summary>Registers the two providers; brotli is preferred by the framework when the client accepts both.</summary>
    /// <param name="services">The service collection of the host.</param>
    public static IServiceCollection AddAtlasCompression(this IServiceCollection services)
    {
        return services.AddResponseCompression(o =>
        {
            o.EnableForHttps = true;
            o.Providers.Add<BrotliCompressionProvider>();
            o.Providers.Add<GzipCompressionProvider>();
            o.MimeTypes = ResponseCompressionDefaults.MimeTypes.Append("application/wasm");
        });
    }
}
