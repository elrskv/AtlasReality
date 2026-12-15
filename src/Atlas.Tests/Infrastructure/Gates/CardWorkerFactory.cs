namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The service under test for the cards as it runs: room for 20 checks a day and the background service that does them. A test that
/// writes a card here waits for the end of its check (<c>done</c>, <c>failed</c>) or holds the AI of the check
/// (<see cref="GateHooks.AiBefore"/>) before the rows are taken back, or the service would write its rows after that.
/// </summary>
public sealed class CardWorkerFactory() : CardFactory(20);
