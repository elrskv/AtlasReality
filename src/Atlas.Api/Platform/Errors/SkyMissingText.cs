namespace Atlas.Api.Platform.Errors;

/// <summary>
/// The text of the page the service answers with while the sky is not built. Kept next to <see cref="ProblemTable"/>, with the other
/// texts that go out of the service, so that they move to resources together (constitution, article 15; tech debt TD-19).
/// </summary>
internal static class SkyMissingText
{
    /// <summary>Plain text, UTF-8; says what to do.</summary>
    public const string Page =
        "Небо ещё не собрано: в папке неба нет index.html. Соберите небо (npm run build в src/sky) и обновите страницу.";
}
