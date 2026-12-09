using Atlas.Application.Common.Errors;
using FluentValidation;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Questions;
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
            // After logging (a refused input is logged with its duration), before the dry run (nothing to roll back yet).
            cfg.AddOpenBehavior(typeof(ValidationBehavior<,>));
            cfg.AddOpenBehavior(typeof(DryRunBehavior<,>));
        });
        // Validators sit next to their commands and are internal, so internal types are included (TD-09).
        services.AddValidatorsFromAssembly(typeof(ApplicationSetup).Assembly, includeInternalTypes: true);
        services.AddScoped<ITrailStore, TrailStore>();
        services.AddScoped<IQuestionAnswering, QuestionAnswering>();
        services.AddScoped<IQuestionReader, QuestionReader>();
        services.AddHttpContextAccessor();
        services.AddAtlasProblems();
        // Here, not in Atlas.Api: the validation source generator describes the input types of the endpoints
        // in the assembly that calls AddValidation, and the endpoints live in this one (ADR 0008).
        services.AddValidation();
        return services;
    }
}
