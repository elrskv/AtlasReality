namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The service under test for the cards with room for one check a day: the second card of the day is <c>deferred</c>. Without its
/// background part: the card that has the place stays <c>pending</c>.
/// </summary>
public sealed class CardCapOneFactory() : CardFactory(1, worker: false);
