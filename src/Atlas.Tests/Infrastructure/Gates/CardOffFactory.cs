namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The service under test for the cards with the checks off for the day (the cap is 0): a card written here is <c>deferred</c> and
/// nobody is asked to check it. It writes the cards that another service, started on the same copy, picks up.
/// </summary>
public sealed class CardOffFactory() : CardFactory(0, worker: false);
