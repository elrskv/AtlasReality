namespace Atlas.Tests.Infrastructure;

/// <summary>
/// The guards of the factory hold for every way a setting can be spelled or overridden: the service under test is bound to the
/// copy the fixture verified, and the real AI is out of reach (GPT checks 20261220-064049).
/// </summary>
public sealed class TestGuardRegressionTests
{
    [Theory]
    [InlineData("Atlas:Db:Host", "127.0.0.2")]
    [InlineData("Atlas:Db:Port", "5999")]
    [InlineData("Atlas:Db:User", "someone_else")]
    public void A_factory_that_moves_the_service_to_another_server_is_refused_before_the_start(string key, string value)
    {
        using var factory = new OverrideFactory(key, value);

        Exception failure = Assert.ThrowsAny<Exception>(() => factory.Services);

        Assert.Contains(key, failure.ToString(), StringComparison.Ordinal);
        Assert.Contains("verified", failure.ToString(), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("0")]
    [InlineData("00")]
    [InlineData(" cli ")]
    public void The_real_ai_is_refused_however_the_mode_is_spelled(string mode)
    {
        using var factory = new OverrideFactory("Atlas:Ai:Mode", mode);

        Exception failure = Assert.ThrowsAny<Exception>(() => factory.Services);

        Assert.Contains("real AI", failure.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public void A_mode_the_service_does_not_know_is_refused()
    {
        using var factory = new OverrideFactory("Atlas:Ai:Mode", "7");

        Exception failure = Assert.ThrowsAny<Exception>(() => factory.Services);

        Assert.Contains("Atlas:Ai:Mode", failure.ToString(), StringComparison.Ordinal);
    }

    private sealed class OverrideFactory(string key, string value) : AtlasFactory
    {
        protected override IReadOnlyDictionary<string, string?> Extra { get; } = new Dictionary<string, string?> { [key] = value };
    }
}
