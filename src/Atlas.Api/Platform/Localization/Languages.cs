using System.Globalization;

namespace Atlas.Api.Platform.Localization;

/// <summary>The languages the service answers in (ADR 0009). One for now: Russian, the neutral language of the resources.</summary>
internal static class Languages
{
    /// <summary>The language of the messages when the request names none; today the only one.</summary>
    public static readonly CultureInfo Default = CultureInfo.GetCultureInfo("ru");

    /// <summary>Every language that has a <c>Messages.&lt;language&gt;.resx</c> (the neutral one has <c>Messages.resx</c>).</summary>
    public static readonly IReadOnlyList<CultureInfo> All = [Default];
}
