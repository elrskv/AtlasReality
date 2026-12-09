using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Travel;
using FluentValidation;

namespace Atlas.Application;

/// <summary>
/// Registration of everything the Application assembly brings: MediatR with its pipeline, validators, slice services, problems (ADR 0001,
/// 0002, 0008).
/// </summary>
public static class ApplicationSetup
{
    /// <summary>
    /// Registers MediatR 12.5.0 with its pipeline, the validators, the services of the slices and errors as ProblemDetails
    /// (ADR 0002, ADR 0005, ADR 0008). Called once from <c>Program.cs</c> through the setup of the API.
    /// </summary>
    public static IServiceCollection AddAtlasApplication(this IServiceCollection services)
    {
        // The one place where MediatR is configured (see ICommand and IQuery): every handler of this assembly is found by
        // scanning, so a new scenario touches no shared file. Behaviors run in the order they are added, outermost first.
        services.AddMediatR(cfg =>
        {
            cfg.RegisterServicesFromAssembly(typeof(ApplicationSetup).Assembly);
            // Outermost: it times the whole request, including a refused input.
            cfg.AddOpenBehavior(typeof(LoggingBehavior<,>));
            // After logging (a refused input is logged with its duration), before the dry run (nothing to roll back yet).
            cfg.AddOpenBehavior(typeof(ValidationBehavior<,>));
            // Innermost: it wraps only the handler, so the rollback covers exactly what the command wrote (section 55).
            cfg.AddOpenBehavior(typeof(DryRunBehavior<,>));
        });
        // Validators sit next to their commands and are internal, so internal types are included (TD-09).
        services.AddValidatorsFromAssembly(typeof(ApplicationSetup).Assembly, includeInternalTypes: true);
        // Scoped: they share the request's DbContext and the session (the trail lives in the session, section 52).
        services.AddScoped<ITrailStore, TrailStore>();
        services.AddScoped<IQuestionAnswering, QuestionAnswering>();
        services.AddScoped<IQuestionReader, QuestionReader>();
        // The trail store reaches the session of the current request through it.
        services.AddHttpContextAccessor();
        services.AddAtlasProblems();
        // Here, not in Atlas.Api: the validation source generator describes the input types of the endpoints
        // in the assembly that calls AddValidation, and the endpoints live in this one (ADR 0008).
        services.AddValidation();
        return services;
    }
}
