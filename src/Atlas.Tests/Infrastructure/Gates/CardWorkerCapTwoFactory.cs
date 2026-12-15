namespace Atlas.Tests.Infrastructure.Gates;

/// <summary>The service as it runs, with room for two checks a day.</summary>
public sealed class CardWorkerCapTwoFactory() : CardFactory(2);
