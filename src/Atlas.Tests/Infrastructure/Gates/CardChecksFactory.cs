namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The service under test for the cards with room for the checks (the daily cap is 20): a card written here is <c>pending</c>, not
/// <c>deferred</c>. A test that uses it holds the AI of the checks (<see cref="GateHooks.AiBefore"/>) so that the background service
/// does not finish before the test has looked.
/// </summary>
public sealed class CardChecksFactory() : CardFactory(20);
