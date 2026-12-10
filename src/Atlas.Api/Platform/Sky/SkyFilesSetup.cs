using Microsoft.AspNetCore.StaticFiles;

namespace Atlas.Api.Platform.Sky;

/// <summary>The part of the pipeline that serves the files of the sky.</summary>
internal static class SkyFilesSetup
{
    private const string Hashed = "public, max-age=31536000, immutable";

    /// <summary>
    /// <c>/</c> becomes <c>index.html</c>, files come from <see cref="ISkyFiles"/> in the types of <see cref="SkyContentTypes"/> only.
    /// Cache: what the build puts in <c>/assets/</c> has a hash in its name and lives a year; the rest is asked again every time.
    /// </summary>
    /// <param name="app">The pipeline.</param>
    public static IApplicationBuilder UseSkyFiles(this IApplicationBuilder app)
    {
        ISkyFiles sky = app.ApplicationServices.GetRequiredService<ISkyFiles>();
        var defaults = new DefaultFilesOptions { FileProvider = sky };
        defaults.DefaultFileNames.Clear();
        defaults.DefaultFileNames.Add("index.html");
        app.UseDefaultFiles(defaults);
        return app.UseStaticFiles(new StaticFileOptions
        {
            FileProvider = sky,
            ContentTypeProvider = new SkyContentTypes(),
            ServeUnknownFileTypes = false,
            OnPrepareResponse = SetCacheControl,
        });
    }

    private static void SetCacheControl(StaticFileResponseContext context)
    {
        bool hashed = context.Context.Request.Path.StartsWithSegments("/assets");
        context.Context.Response.Headers.CacheControl = hashed ? Hashed : "no-cache";
    }
}
