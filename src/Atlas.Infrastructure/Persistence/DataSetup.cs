using Atlas.Application.Common.Persistence;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Sky;
using Atlas.Application.Features.Stars;
using Atlas.Infrastructure.Readers;
using Atlas.Infrastructure.Settings;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Persistence;

public static class DataSetup
{
    /// <summary>The write and the read context on the database named in <c>Atlas:Db</c> (ADR 0003).</summary>
    public static IServiceCollection AddAtlasData(this IServiceCollection services)
    {
        services.AddScoped<DryRunInterceptor>();
        services.AddScoped<IDryRunScope>(sp => sp.GetRequiredService<DryRunInterceptor>());
        services.AddDbContext<AtlasDbContext>((sp, options) => Configure(sp, options).AddInterceptors(sp.GetRequiredService<DryRunInterceptor>()));
        services.AddDbContext<AtlasReadDbContext>((sp, options) =>
            Configure(sp, options).UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking));
        services.AddScoped<IAtlasDb>(sp => sp.GetRequiredService<AtlasDbContext>());
        services.AddScoped<IAtlasReadDb>(sp => sp.GetRequiredService<AtlasReadDbContext>());
        services.AddScoped<IWriteTransactions, WriteTransactions>();
        // Readers that run SQL by hand stay here, behind the interfaces of the slices that use them (ADR 0008).
        services.AddScoped<INameReconciler, NameReconciler>();
        services.AddScoped<IKnowledgeReader, KnowledgeReader>();
        services.AddScoped<ISkyReader, SkyReader>();
        return services;
    }

    private static DbContextOptionsBuilder Configure(IServiceProvider sp, DbContextOptionsBuilder options)
    {
        var db = sp.GetRequiredService<IOptions<AtlasOptions>>().Value.Db;
        var root = sp.GetRequiredService<IHostEnvironment>().ContentRootPath;
        return options.UseAtlas(db.ConnectionString(root));
    }

    /// <summary>Npgsql, snake_case names, migrations history in schema atlas.</summary>
    public static DbContextOptionsBuilder UseAtlas(this DbContextOptionsBuilder options, string connectionString) =>
        options
            .UseNpgsql(connectionString, npgsql => npgsql.MigrationsHistoryTable("ef_migrations_history", "atlas"))
            .UseSnakeCaseNamingConvention();
}
