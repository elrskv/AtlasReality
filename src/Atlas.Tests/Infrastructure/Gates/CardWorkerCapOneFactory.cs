namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>The service as it runs, with room for one check a day: the background service takes the place the card holds.</summary>
public sealed class CardWorkerCapOneFactory() : CardFactory(1);
