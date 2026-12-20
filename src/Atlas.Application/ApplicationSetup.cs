using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Cards.Board;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;
using Atlas.Application.Features.Stars;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Atlas.Application;

/// <summary>
/// Registration of everything the Application assembly brings: MediatR with its pipeline, validators, slice services (ADR 0001,
/// 0002, 0008).
/// </summary>
public static class ApplicationSetup
{
    /// <summary>
    /// Registers MediatR 12.5.0 with its pipeline, the validators, the services of the slices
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
            // After logging, before validation: a retry of a written question is answered before its text is checked again (the limit may
            // have been lowered since), and the deadline of a question covers the validation too (spec B001, clarification 17).
            cfg.AddOpenBehavior(typeof(SubmissionBehavior<,>));
            // After submission (a refused input is logged with its duration), before the dry run (nothing to roll back yet).
            cfg.AddOpenBehavior(typeof(ValidationBehavior<,>));
            // Innermost: it wraps only the handler, so the rollback covers exactly what the command wrote (section 55).
            cfg.AddOpenBehavior(typeof(DryRunBehavior<,>));
        });
        // Validators sit next to their commands and are internal, so internal types are included (TD-09).
        services.AddValidatorsFromAssembly(typeof(ApplicationSetup).Assembly, includeInternalTypes: true);
        // Checks Atlas:Questions at start; the binding of the section is done by the API, which owns the configuration (ValidateOnStart).
        services.AddSingleton<IValidateOptions<QuestionOptions>, QuestionOptionsValidator>();
        // Scoped: it shares the request's DbContext.
        services.AddScoped<IQuestionAnswering, QuestionAnswering>();
        // The locks of the new names and the knowledge made for them: shared by questions and cards.
        services.AddScoped<INameSettling, NameSettling>();
        // What a card and a "more" write alike: rows of the call, the description, the links and their reconciliation.
        services.AddScoped<ICardRows, CardRows>();
        // The limit, the merge and the lock around the write of a card and of a "more".
        services.AddScoped<ICardTurn, CardTurn>();
        // The end of a write of a card and of a "more": the place, the answer, the commit, the queue.
        services.AddScoped<CardFinish>();
        // The end of the write of proposed links: the answer, the commit under the deadline, the outcome by the status of the transaction.
        services.AddScoped<LinksFinish>();
        // Reads the primary database in a scope of its own when the confirmation of a commit is lost.
        services.AddScoped<ICommitOutcome, CommitOutcome>();
        // Checks Atlas:Verification at start; the binding of the section is done by the API, which owns the configuration.
        services.AddSingleton<IValidateOptions<VerificationOptions>, VerificationOptionsValidator>();
        // The daily cap of the checks: the count of the attempts and the place taken in the memory are one step under one gate.
        services.AddScoped<IVerificationBudget, VerificationBudget>();
        // A singleton: it holds the numbers of submission that requests of this process are handling now (ADR 0010; one instance only).
        services.AddSingleton<ISubmissionLock, SubmissionLock>();
        // A singleton under several interfaces: the lock, the states, the queue and the marks of the cards of this process are one
        // memory with one lock and one counter of changes (plan B003, decision 2; one instance only).
        services.AddSingleton(sp => new CardBoard(sp.GetRequiredService<TimeProvider>()));
        services.AddSingleton<ICardLock>(sp => sp.GetRequiredService<CardBoard>());
        services.AddSingleton<ICheckBoard>(sp => sp.GetRequiredService<CardBoard>());
        services.AddSingleton<IVerificationConsumer>(sp => sp.GetRequiredService<CardBoard>());
        services.AddSingleton<ICardMarks>(sp => sp.GetRequiredService<CardBoard>());
        return services;
    }
}
