namespace Atlas.Api.Platform.Localization;

/// <summary>
/// Keys of the messages that <c>Atlas.Api</c> itself writes (ADR 0009): <c>&lt;type&gt;.title</c>, <c>&lt;type&gt;.detail</c> and
/// <c>&lt;what&gt;.text</c>. A key is a constant, never a string at the place of use; <c>MessageResourcesTests</c> checks that every
/// constant has an entry in every language and every entry has a constant.
/// </summary>
internal static class MessageKeys
{
    /// <summary>The <c>title</c> of the 403 for a foreign origin.</summary>
    public const string ForbiddenOriginTitle = "forbidden-origin.title";

    /// <summary>The <c>detail</c> of the 403 for a foreign origin.</summary>
    public const string ForbiddenOriginDetail = "forbidden-origin.detail";

    /// <summary>The plain text of the page while the sky is not built.</summary>
    public const string SkyMissingText = "sky-missing.text";
}
