using Atlas.Service.Data.Migrating;
using Atlas.Service.Tests.Infrastructure;

namespace Atlas.Service.Tests.Data.Migrating;

/// <summary>The test database is migrated and matches what the migrations create (criterion 7).</summary>
public sealed class MigrationsTests(TestDatabase database, AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    [Fact]
    public async Task The_test_database_has_no_differences_from_the_migrations()
    {
        using var output = new StringWriter();

        var exit = await MigrateCommand.RunAsync(
            factory.Services, new MigrateArguments(database.Name, Compare: true), output, TestContext.Current.CancellationToken);

        Assert.True(exit == 0, output.ToString());
        Assert.Contains("No differences.", output.ToString(), StringComparison.Ordinal);
    }
}
