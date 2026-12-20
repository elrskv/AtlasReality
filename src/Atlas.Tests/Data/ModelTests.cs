using Atlas.Domain;
using Atlas.Domain.Codes;
using Atlas.Infrastructure.Persistence;
using Atlas.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Data;

/// <summary>The EF Core model reads the copy of the working database (spec B001, task T09).</summary>
public sealed class ModelTests(TestDatabase database, AtlasFactory factory) : IClassFixture<AtlasFactory>, IAsyncLifetime
{
    private AsyncServiceScope _scope;

    private AtlasReadDbContext Read => _scope.ServiceProvider.GetRequiredService<AtlasReadDbContext>();

    public ValueTask InitializeAsync()
    {
        Assert.NotEqual(WorkingDatabaseGuard.WorkingDatabase, database.Name);
        _scope = factory.Services.CreateAsyncScope();
        return ValueTask.CompletedTask;
    }

    public ValueTask DisposeAsync() => _scope.DisposeAsync();

    [Fact]
    public void The_model_equals_the_snapshot_of_the_migrations()
    {
        AtlasDbContext context = _scope.ServiceProvider.GetRequiredService<AtlasDbContext>();
        IMigrationsModelDiffer differ = context.GetService<IMigrationsModelDiffer>();
        IModel snapshot = context.GetService<IMigrationsAssembly>().ModelSnapshot!.Model;
        if (snapshot is IMutableModel mutable)
        {
            snapshot = mutable.FinalizeModel();
        }

        snapshot = context.GetService<IModelRuntimeInitializer>().Initialize(snapshot);

        IReadOnlyList<MigrationOperation> differences = differ.GetDifferences(
            snapshot.GetRelationalModel(), context.GetService<IDesignTimeModel>().Model.GetRelationalModel());

        Assert.Empty(differences);
    }

    [Fact]
    public async Task A_knowledge_is_read_with_its_article()
    {
        CancellationToken ct = TestContext.Current.CancellationToken;

        var light = await Read.Knowledge
            .Where(k => k.Title == "Свет")
            .Join(Read.Articles, k => k.Id, a => a.KnowledgeId, (k, a) => new { k.Id, k.Origin, a.Lead })
            .SingleAsync(ct);

        Assert.Equal(KnowledgeOrigin.Wikipedia, light.Origin);
        Assert.False(string.IsNullOrWhiteSpace(light.Lead));
    }

    [Fact]
    public async Task Every_code_in_the_authors_layer_reads_back()
    {
        CancellationToken ct = TestContext.Current.CancellationToken;

        List<KnowledgeOrigin> origins = await Read.Knowledge.Select(k => k.Origin).Distinct().ToListAsync(ct);
        List<Verification> verifications = await Read.Descriptions.Select(d => d.Verification).Distinct().ToListAsync(ct);
        List<ReconciliationOutcome> outcomes = await Read.Reconciliations.Select(r => r.Outcome).Distinct().ToListAsync(ct);
        List<string> families = await Read.LinkFamilies.OrderBy(f => f.Position).Select(f => f.Code).ToListAsync(ct);

        Assert.Contains(KnowledgeOrigin.Wikipedia, origins);
        Assert.NotEmpty(verifications);
        Assert.NotEmpty(outcomes);
        Assert.Equal(["structure", "cause", "explanation", "history", "application", "kinship_dispute"], families);
    }

    [Fact]
    public async Task Names_are_found_through_the_lookup_view()
    {
        CancellationToken ct = TestContext.Current.CancellationToken;

        List<int> found = await Read.NameLookup.Where(n => n.Norm == "свет").Select(n => n.KnowledgeId).ToListAsync(ct);

        Assert.NotEmpty(found);
    }

    [Fact]
    public void The_purpose_check_lists_every_purpose_with_links_last()
    {
        AtlasDbContext write = _scope.ServiceProvider.GetRequiredService<AtlasDbContext>();

        string sql = write.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(Generation))!.GetCheckConstraints()
            .Single(c => c.Name == "ck_generation_purpose").Sql;

        Assert.Equal("purpose IN ('card', 'verify', 'route', 'links')", sql);
    }

    [Fact]
    public void The_read_context_never_saves() =>
        Assert.Throws<InvalidOperationException>(() => Read.SaveChanges());

    [Fact]
    public void The_model_matches_the_migration_snapshot()
    {
        // The snapshot was renamed by hand when the entities moved to Atlas.Domain (ADR 0008):
        // a drift here would put stray operations into the next migration.
        AtlasDbContext write = _scope.ServiceProvider.GetRequiredService<AtlasDbContext>();

        Assert.False(write.Database.HasPendingModelChanges());
    }
}
