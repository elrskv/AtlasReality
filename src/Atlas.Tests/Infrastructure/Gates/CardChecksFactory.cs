namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The service under test for the cards with room for the checks (the daily cap is 20) and without its background part: a card written
/// here is <c>pending</c>, not <c>deferred</c>, and stays so, since nobody takes it from the queue. The tests of the checks that run
/// in the background use <see cref="CardWorkerFactory"/>.
/// </summary>
public sealed class CardChecksFactory() : CardFactory(20, worker: false);
