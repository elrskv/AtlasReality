using Atlas.Infrastructure.Persistence.Migrating;

namespace Atlas.Tests.Data.Migrating;

public sealed class MigrateArgumentsTests
{
    [Fact]
    public void A_normal_start_is_not_a_migration() => Assert.Null(MigrateArguments.Parse(["--urls", "http://127.0.0.1:5090"]));

    [Fact]
    public void The_database_is_named()
    {
        Assert.Equal(
            new MigrateArguments("atlas_test", Compare: true),
            MigrateArguments.Parse(["migrate", "--compare", "--database", "atlas_test"]));
    }

    [Theory]
    [InlineData]
    [InlineData("--compare")]
    [InlineData("--database")]
    [InlineData("--database", "atlas_test", "--force")]
    public void Without_a_database_or_with_an_unknown_argument_it_refuses(params string[] rest) =>
        Assert.Throws<ArgumentException>(() => MigrateArguments.Parse(["migrate", .. rest]));
}
