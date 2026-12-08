using System.Text.Json;

namespace Atlas.Service;

/// <summary>One flight of the traveller.</summary>
public sealed record Move(int KnowledgeId, int? FromKnowledgeId, int? ViaLinkId, int? QuestionId, DateTimeOffset? At = null);

/// <summary>
/// The trail of one sitting: the flights in order. Kept in the session, which ASP.NET Core stores in IDistributedCache.
/// It is not the author's layer: it may be lost with the session.
/// </summary>
public static class Trail
{
    private const string Key = "trail";
    private const int Max = 500;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    public static List<Move> Read(ISession session) =>
        session.GetString(Key) is { } json ? JsonSerializer.Deserialize<List<Move>>(json, Web) ?? [] : [];

    public static void Write(ISession session, List<Move> trail) =>
        session.SetString(Key, JsonSerializer.Serialize(trail.Count > Max ? trail[^Max..] : trail, Web));
}
