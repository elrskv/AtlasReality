namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>
/// The service under test for the cards with room for five checks a day, for the tests that look at the queue and the states of the
/// board themselves: nobody takes the queue but the test.
/// </summary>
public sealed class CardRoomFactory() : CardFactory(5);
