using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>Criterion 14 for an instance with <c>Atlas:ForceDry=true</c>: no write address can write.</summary>
public sealed class ForceDryTests(
    TestDatabase database, ForceDryFactory factory) : ScenarioTest(database, factory), IClassFixture<ForceDryFactory>
{
    [Fact]
    public async Task Every_write_is_rolled_back() => await DryRunTests.DryWritesAsync(this, "");
}
