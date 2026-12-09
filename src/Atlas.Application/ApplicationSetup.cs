using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Travel;

namespace Atlas.Application;

public static class ApplicationSetup
{
    /// <summary>Mediator and its pipeline, the services of the slices, errors as ProblemDetails (ADR 0002, ADR 0008).</summary>
    public static IServiceCollection AddAtlasApplication(this IServiceCollection services)
    {
        services.AddMediatR(cfg =>
        {
            cfg.RegisterServicesFromAssembly(typeof(ApplicationSetup).Assembly);
            cfg.AddOpenBehavior(typeof(LoggingBehavior<,>));
            cfg.AddOpenBehavior(typeof(DryRunBehavior<,>));
        });
        services.AddScoped<TrailStore>();
        services.AddHttpContextAccessor();
        services.AddAtlasProblems();
        return services;
    }
}
