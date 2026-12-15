using System.Globalization;

namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The service under test for the cards (plan B003, "Check"): the AI answers from the script of the test
/// (<see cref="GateHooks.Answer"/>), the clock moves only when the test moves it, and the daily cap of the checks is a parameter. A
/// test that does not need the checks makes the factory with the cap 0: the card is at once <c>deferred</c> and the service asks no one.
/// </summary>
public class CardFactory : GatedFactory
{
    private const string CapKey = "Atlas:Verification:DailyCap";

    private readonly ManualTimeProvider _clock = new();
    private readonly int _dailyCap;
    private readonly bool _worker;

    /// <summary>A factory with the cap 0: the checks are off for the day.</summary>
    public CardFactory()
        : this(0)
    {
    }

    /// <summary>A factory with the given cap of checks a day.</summary>
    /// <param name="dailyCap">How many checks may start in a local day.</param>
    /// <param name="worker">
    /// False runs the service without its background part: the queue and the states stay as the test leaves them, nobody takes the
    /// cards to check them. The default is the service as it runs.
    /// </param>
    public CardFactory(int dailyCap, bool worker = true)
    {
        _dailyCap = dailyCap;
        _worker = worker;
    }

    /// <summary>The clock of the service.</summary>
    public ManualTimeProvider Clock => _clock;

    /// <inheritdoc />
    protected override ManualTimeProvider? Time => _clock;

    /// <inheritdoc />
    protected override bool RunsWorker => _worker;

    /// <inheritdoc />
    protected override IReadOnlyDictionary<string, string?> Extra => CapSetting(_dailyCap);

    private static Dictionary<string, string?> CapSetting(int cap) => new() { [CapKey] = cap.ToString(CultureInfo.InvariantCulture) };
}
