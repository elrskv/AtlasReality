using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Sky;
using Atlas.Application.Features.Stars;
using Atlas.Application.Features.Travel;
using Atlas.Infrastructure.Persistence.Migrating;
using Atlas.Infrastructure.Readers;
using Atlas.Infrastructure.Settings;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Persistence;

/// <summary>
/// Registration of data access: two contexts, the dry-run interceptor, transactions and the readers that run SQL (ADR 0003, ADR 0008).
/// </summary>
public static class DataSetup
{
    /// <summary>The write and the read context on the database named in <c>Atlas:Db</c> (ADR 0003).</summary>
    /// <param name="services">The service collection of the host.</param>
    public static IServiceCollection AddAtlasData(this IServiceCollection services)
    {
        // Scoped and shared: the interceptor holds the dry-run transaction, and the pipeline reaches the same instance as IDryRunScope to
        // roll it back.
        services.AddScoped<DryRunInterceptor>();
        services.AddScoped<IDryRunScope>(sp => sp.GetRequiredService<DryRunInterceptor>());
        services.AddDbContext<AtlasDbContext>(
            (sp, options) => Configure(sp, options).AddInterceptors(sp.GetRequiredService<DryRunInterceptor>()));
        // No tracking and no interceptor: the read context cannot write and need not be rolled back.
        services.AddDbContext<AtlasReadDbContext>((sp, options) =>
            Configure(sp, options).UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking));
        // The slices see the interfaces (ADR 0002); one context instance per request serves both the interface and the DbContext type.
        services.AddScoped<IAtlasDb>(sp => sp.GetRequiredService<AtlasDbContext>());
        services.AddScoped<IAtlasReadDb>(sp => sp.GetRequiredService<AtlasReadDbContext>());
        services.AddScoped<IWriteTransactions, WriteTransactions>();
        // Readers that run SQL by hand stay here, behind the interfaces of the slices that use them (ADR 0008).
        services.AddScoped<IVisitWriter, VisitWriter>();
        services.AddScoped<INameReconciler, NameReconciler>();
        services.AddScoped<ICardReader, CardReader>();
        services.AddScoped<ICardSourceReader, CardSourceReader>();
        services.AddScoped<IKnowledgeReader, KnowledgeReader>();
        services.AddScoped<IWrittenKnowledgeReader, WrittenKnowledgeReader>();
        services.AddScoped<ISkyReader, SkyReader>();
        // The services of the migrate command (TD-13); the command is scoped because it works on the scoped write context.
        services.AddSingleton<IRowCounts, RowCounts>();
        services.AddSingleton<ISchemaCatalog, SchemaCatalog>();
        services.AddSingleton<IScratchDatabases, ScratchDatabases>();
        services.AddSingleton<IScratchContexts, ScratchContexts>();
        services.AddSingleton<IExpectedSchema, ExpectedSchema>();
        services.AddScoped<IMigrateCommand, MigrateCommand>();
        // The mark of a copy: read once and remembered by the singleton; the source is the one a test replaces (spec B001 1.4).
        services.AddSingleton<ICopyMarkSource, CopyMarkSource>();
        services.AddSingleton<IDatabaseCopy, DatabaseCopy>();
        return services;
    }

    // The connection string is built when the context is first resolved (the password file is read then), never at start (see DbOptions).
    private static DbContextOptionsBuilder Configure(IServiceProvider sp, DbContextOptionsBuilder options)
    {
        DbOptions db = sp.GetRequiredService<IOptions<AtlasOptions>>().Value.Db;
        string root = sp.GetRequiredService<IHostEnvironment>().ContentRootPath;
        return options.UseAtlas(db.ConnectionString(root));
    }

    /// <summary>Npgsql, snake_case names, migrations history in schema atlas.</summary>
    /// <param name="options">The options builder of a context.</param>
    /// <param name="connectionString">Connection string of the database.</param>
    public static DbContextOptionsBuilder UseAtlas(this DbContextOptionsBuilder options, string connectionString)
    {
        return options
            // History in atlas.ef_migrations_history: the migrations own schema atlas only (B001, T15).
            .UseNpgsql(connectionString, npgsql => npgsql.MigrationsHistoryTable("ef_migrations_history", "atlas"))
            .UseSnakeCaseNamingConvention();
    }
}
