using Atlas.Service.Domain.Reconciling;
using Atlas.Service.Platform.Pipeline;
using Atlas.Service.Platform.Settings;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Atlas.Service.Data;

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
        services.AddScoped<NameReconciler>();
        services.AddScoped<Features.Stars.KnowledgeReader>();
        services.AddScoped<Features.Travel.TrailStore>();
        services.AddHttpContextAccessor();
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
