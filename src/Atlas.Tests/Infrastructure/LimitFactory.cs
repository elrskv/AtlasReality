namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The service with its own question limit (<c>Atlas:Questions:MaxLength</c>); optionally with nothing recorded for the AI.
/// </summary>
/// <param name="max">The value of the setting, as written in the configuration.</param>
/// <param name="noAi">True: the replay folder is missing, so any call of the AI fails with ai-unavailable (502).</param>
public class LimitFactory(int max, bool noAi = false) : AtlasFactory
{
    protected override IReadOnlyDictionary<string, string?> Extra
    {
        get
        {
            var extra = new Dictionary<string, string?>
            {
                ["Atlas:Questions:MaxLength"] = max.ToString(System.Globalization.CultureInfo.InvariantCulture),
            };
            if (noAi)
            {
                extra["Atlas:Ai:ReplayDir"] = Path.Combine(Path.GetTempPath(), "atlas-no-replay-" + Guid.NewGuid().ToString("N"));
            }
            return extra;
        }
    }
}

/// <summary>The service with the limit of 500, for the tests that share one instance as a class fixture.</summary>
public sealed class Limit500Factory() : LimitFactory(500);
