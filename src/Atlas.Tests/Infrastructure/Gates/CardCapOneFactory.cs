namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>The service under test for the cards with room for one check a day: the second card of the day is <c>deferred</c>.</summary>
public sealed class CardCapOneFactory() : CardFactory(1);
