using Atlas.Infrastructure.Persistence;
using Atlas.Infrastructure.Persistence.Migrating;
using Atlas.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Atlas.Tests.Data.Migrating;

/// <summary>The test database is migrated and matches what the migrations create (criterion 7); migrations 3 and 4 (criterion 6).</summary>
public sealed class MigrationsTests(TestDatabase database, AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private const string BeforeUniqueVisit = "20261209000002_FictionalKind";

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_test_database_has_no_differences_from_the_migrations()
    {
        using var output = new StringWriter();

        await using AsyncServiceScope scope = factory.Services.CreateAsyncScope();
        int exit = await scope.ServiceProvider.GetRequiredService<IMigrateCommand>().RunAsync(
            new MigrateArguments(database.Name, Compare: true), output, Ct);

        Assert.True(exit == 0, output.ToString());
        Assert.Contains("No differences.", output.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task UniqueVisit_refuses_a_database_with_a_knowledge_visited_twice_and_changes_nothing()
    {
        await using ScratchDatabase scratch = await CreateScratchAsync();
        await MigrateAsync(scratch, BeforeUniqueVisit);
        await ExecuteAsync(scratch, """
            INSERT INTO atlas.knowledge (title, origin) VALUES ('One', 'ai'), ('Two', 'ai'), ('Three', 'ai');
            INSERT INTO atlas.visit (knowledge_id) SELECT id FROM atlas.knowledge;
            INSERT INTO atlas.visit (knowledge_id) SELECT id FROM atlas.knowledge WHERE title IN ('One', 'Three');
            INSERT INTO atlas.visit (knowledge_id) SELECT id FROM atlas.knowledge WHERE title = 'Three';
            """);
        int two = await ScalarAsync<int>(scratch, "SELECT id FROM atlas.knowledge WHERE title = 'Two'");
        int one = await ScalarAsync<int>(scratch, "SELECT id FROM atlas.knowledge WHERE title = 'One'");
        int three = await ScalarAsync<int>(scratch, "SELECT id FROM atlas.knowledge WHERE title = 'Three'");

        PostgresException error = await Assert.ThrowsAsync<PostgresException>(() => MigrateAsync(scratch, null));

        // The knowledge with the duplicate rows is named with the number of its rows; the one without is not
        Assert.Contains($"{one} (2 rows)", error.MessageText, StringComparison.Ordinal);
        Assert.Contains($"{three} (3 rows)", error.MessageText, StringComparison.Ordinal);
        Assert.DoesNotContain($"{two} (", error.MessageText, StringComparison.Ordinal);
        // Nothing was deleted, the index is still the old one and the migration is not recorded
        Assert.Equal(6, await ScalarAsync<long>(scratch, "SELECT count(*) FROM atlas.visit"));
        Assert.Equal(0, await ScalarAsync<long>(
            scratch, "SELECT count(*) FROM atlas.ef_migrations_history WHERE migration_id LIKE '%UniqueVisit'"));
        Assert.DoesNotContain("UNIQUE", await ScalarAsync<string>(
            scratch, "SELECT indexdef FROM pg_indexes WHERE indexname = 'ix_visit_knowledge_id'"), StringComparison.Ordinal);
    }

    [Fact]
    public async Task UniqueVisit_makes_the_index_unique_when_every_knowledge_is_visited_once()
    {
        await using ScratchDatabase scratch = await CreateScratchAsync();
        await MigrateAsync(scratch, BeforeUniqueVisit);
        await ExecuteAsync(scratch, """
            INSERT INTO atlas.knowledge (title, origin) VALUES ('One', 'ai');
            INSERT INTO atlas.visit (knowledge_id) SELECT id FROM atlas.knowledge;
            """);

        await MigrateAsync(scratch, null);

        Assert.Contains("UNIQUE", await ScalarAsync<string>(
            scratch, "SELECT indexdef FROM pg_indexes WHERE indexname = 'ix_visit_knowledge_id'"), StringComparison.Ordinal);
        await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(
            scratch, "INSERT INTO atlas.visit (knowledge_id) SELECT id FROM atlas.knowledge"));
    }

    [Fact]
    public async Task A_question_with_a_number_and_no_fingerprint_violates_the_pair_check()
    {
        await using ScratchDatabase scratch = await CreateScratchAsync();
        await MigrateAsync(scratch, null);

        PostgresException number = await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(
            scratch, "INSERT INTO atlas.question (body, submission_id) VALUES ('q', gen_random_uuid())"));
        PostgresException fingerprint = await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(
            scratch, "INSERT INTO atlas.question (body, submission_fingerprint) VALUES ('q', 'v1:00')"));
        // No number at all is fine, any number of times; a number with its fingerprint is fine too
        await ExecuteAsync(scratch, "INSERT INTO atlas.question (body) VALUES ('no number'), ('no number either')");
        await ExecuteAsync(scratch, """
            INSERT INTO atlas.question (body, submission_id, submission_fingerprint) VALUES ('q', gen_random_uuid(), 'v1:00')
            """);

        Assert.Equal("ck_question_submission_pair", number.ConstraintName);
        Assert.Equal("ck_question_submission_pair", fingerprint.ConstraintName);
    }

    [Fact]
    public async Task Two_questions_with_one_number_violate_the_unique_index()
    {
        await using ScratchDatabase scratch = await CreateScratchAsync();
        await MigrateAsync(scratch, null);
        await ExecuteAsync(scratch, """
            INSERT INTO atlas.question (body, submission_id, submission_fingerprint)
            VALUES ('a', '7f1e2d3c-0000-4000-8000-000000000001', 'v1:00')
            """);

        PostgresException error = await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(scratch, """
            INSERT INTO atlas.question (body, submission_id, submission_fingerprint)
            VALUES ('b', '7f1e2d3c-0000-4000-8000-000000000001', 'v1:11')
            """));

        Assert.Equal("23505", error.SqlState);
        Assert.Equal("ix_question_submission_id", error.ConstraintName);
    }

    [Fact]
    public async Task The_new_question_columns_are_nullable_without_a_default_and_have_comments()
    {
        await using ScratchDatabase scratch = await CreateScratchAsync();
        await MigrateAsync(scratch, null);

        string columns = await ScalarAsync<string>(scratch, """
            SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '-')
                || ':' || (col_description('atlas.question'::regclass, ordinal_position) IS NOT NULL), ' | ' ORDER BY column_name)
            FROM information_schema.columns
            WHERE table_schema = 'atlas' AND table_name = 'question' AND column_name LIKE 'submission%'
            """);

        Assert.Equal("submission_fingerprint:text:YES:-:true | submission_id:uuid:YES:-:true", columns);
    }

    [Fact]
    public async Task A_generation_for_links_is_accepted_and_an_unknown_purpose_is_not()
    {
        await using ScratchDatabase scratch = await CreateScratchAsync();
        await MigrateAsync(scratch, null);

        await ExecuteAsync(scratch, "INSERT INTO atlas.generation (purpose, model) VALUES ('links', 'sonnet')");
        PostgresException error = await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(
            scratch, "INSERT INTO atlas.generation (purpose, model) VALUES ('nonsense', 'sonnet')"));

        Assert.Equal("ck_generation_purpose", error.ConstraintName);
    }

    // The scratch database comes from the service the host composes, as the command gets it.
    private Task<ScratchDatabase> CreateScratchAsync()
        => factory.Services.GetRequiredService<IScratchDatabases>().CreateAsync(database.ConnectionString, Ct);

    private static async Task MigrateAsync(ScratchDatabase scratch, string? target)
    {
        var options = new DbContextOptionsBuilder<AtlasDbContext>();
        options.UseAtlas(scratch.ConnectionString);
        await using var context = new AtlasDbContext(options.Options);
        await context.GetService<IMigrator>().MigrateAsync(target, Ct);
    }

    private static async Task ExecuteAsync(ScratchDatabase scratch, string sql)
    {
        await using var connection = new NpgsqlConnection(scratch.ConnectionString);
        await connection.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(Ct);
    }

    private static async Task<T> ScalarAsync<T>(ScratchDatabase scratch, string sql)
    {
        await using var connection = new NpgsqlConnection(scratch.ConnectionString);
        await connection.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(sql, connection);
        return (T)(await command.ExecuteScalarAsync(Ct))!;
    }
}
