using Microsoft.AspNetCore.Localization;

namespace Atlas.Api.Platform.Localization;

/// <summary>The language of a request is decided in one place (ADR 0009).</summary>
internal static class LocalizationSetup
{
    /// <summary>
    /// The first step of the pipeline: the language of the request is <see cref="Languages.Default"/> whatever the client or Windows say.
    /// The culture providers are cleared on purpose: <c>Accept-Language</c>, <c>?culture=</c> and the culture cookie have no effect
    /// until a second language exists (a new version of the spec).
    /// </summary>
    /// <param name="app">The pipeline.</param>
    public static IApplicationBuilder UseAtlasLocalization(this IApplicationBuilder app)
    {
        var options = new RequestLocalizationOptions
        {
            DefaultRequestCulture = new RequestCulture(Languages.Default),
            SupportedCultures = [.. Languages.All],
            SupportedUICultures = [.. Languages.All],
        };
        options.RequestCultureProviders.Clear();
        return app.UseRequestLocalization(options);
    }
}
