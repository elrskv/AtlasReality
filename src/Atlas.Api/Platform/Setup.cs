using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;
using Atlas.Application;
using Atlas.Application.Common;
using Atlas.Api.Features.Questions.AskQuestion;
using Atlas.Api.Features.Travel;
using Atlas.Api.Platform.Background;
using Atlas.Api.Platform.DryRun;
using Atlas.Api.Platform.Errors;
using Atlas.Api.Platform.Network;
using Atlas.Api.Platform.Sky;
using Atlas.Application.Common.Pipeline;
using Atlas.Application.Features.Cards;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Travel;
using Atlas.Infrastructure;
using Atlas.Infrastructure.Settings;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform;

/// <summary>Wires the platform of the service: everything the scenarios rely on and none of them owns (ADR 0001, 0008).</summary>
public static class Setup
{
    /// <summary>
    /// Everything every use case relies on: settings, mediator and its pipeline, errors, OpenAPI, the session that holds the trail.
    /// </summary>
    /// <param name="builder">The builder of the host.</param>
    /// <param name="serves">
    /// False in a command mode (<c>migrate</c>, <c>home-network remember</c>): the host is built but never serves, so what Kestrel
    /// listens on is not configured and the network settings are not checked at launch (spec B002, task T12). <c>migrate</c> never reads
    /// them; <c>home-network remember</c> reads them through the file of the router and refuses with the message when one is wrong.
    /// </param>
    public static WebApplicationBuilder AddAtlasPlatform(this WebApplicationBuilder builder, bool serves = true)
    {
        IServiceCollection services = builder.Services;

        services.AddAtlasInfrastructure(builder.Configuration);
        services.AddAtlasApplication();
        services.AddAtlasDryRun();
        services.AddAtlasNetwork(builder.Configuration, serves: serves);
        services.AddAtlasSky(builder.Configuration);
        // The second pass of the cards runs in the background of the service that serves (ADR 0011).
        services.AddAtlasBackground(serves);
        // Bound here, the validator is registered by Application; a wrong value stops the service at launch (spec B001, clarification 9a).
        services.AddOptions<QuestionOptions>().Bind(builder.Configuration.GetSection(QuestionOptions.Section)).ValidateOnStart();
        services.AddOptions<VerificationOptions>().Bind(builder.Configuration.GetSection(VerificationOptions.Section)).ValidateOnStart();
        // Here, not in Application: the validation source generator describes the input types of the endpoints in the assembly that
        // calls AddValidation, and the endpoints live in this one (ADR 0008, addendum 2).
        services.AddValidation();
        AddRequestHandling(services);
        AddOpenApiDocuments(services);
        AddSchemaCleanup(services);
        AddTrailSession(services);
        return builder;
    }

    // The write mode, time, the exception handler and the JSON rules of every Minimal API answer and body.
    private static void AddRequestHandling(IServiceCollection services)
    {
        // Scoped: one mode per request. ForceDry makes an instance that cannot write (section 55), whatever the caller asks.
        services.AddScoped(sp => new WriteMode { IsDry = sp.GetRequiredService<IOptions<AtlasOptions>>().Value.ForceDry });
        // Time comes from TimeProvider, never DateTime.Now (backend standard, section 11), so tests can fake it.
        services.AddSingleton(TimeProvider.System);
        // Expected failures (AtlasException) are written from one table; the rest is answered as unexpected (ADR 0008).
        services.AddExceptionHandler<AtlasExceptionHandler>();
        services.AddAtlasProblems();
        // Codes go out as in the schema: natural_object, kinship_dispute (plan B001, codes and dates in answers).
        // Numbers are numbers: a string "5" for an id is invalid input, and the description says integer, not integer-or-string.
        // Applies to every Minimal API answer and body; the OpenAPI document describes the same naming and strictness.
        services.ConfigureHttpJsonOptions(o =>
        {
            o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower));
            o.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
        });
        // Development throws on a bad request by default; the answer must be the same 400 in every environment.
        // Library workaround: ThrowOnBadRequest defaults to true in Development, so a bad request would take the exception path there and
        // the status path elsewhere. Off, Minimal API writes the 400 itself everywhere; Problems.Customize gives it the invalid-input type.
        services.Configure<RouteHandlerOptions>(o => o.ThrowOnBadRequest = false);
    }

    private static void AddOpenApiDocuments(IServiceCollection services)
    {
        // Every scenario folder has its own Request, Command and Query: the schema is named with the folder,
        // AskQuestionRequest and FlyToRequest, not two schemas "Request" (ADR 0008).
        // The summaries, parameter and response descriptions and examples come from the XML comments (spec B001, criterion 8a).
        services.AddSingleton<IXmlDocs, XmlDocs>();
        services.AddOpenApi("v1", o =>
        {
            o.CreateSchemaReferenceId = SchemaReferenceId;
            o.AddOperationTransformer<XmlDocsOperationTransformer>();
            // The 403 of an address that takes dry: one example for each of its two codes.
            o.AddOperationTransformer<ForbiddenExamplesTransformer>();
            // maxLength of the question comes from the setting, the default at build time.
            o.AddSchemaTransformer<MaxLengthSchemaTransformer>();
        });
    }

    private static void AddSchemaCleanup(IServiceCollection services)
    {
        // A nullable code is described as oneOf [null, the code]; null inside the code's own enum would match both branches.
        // ConfigureAll: the transformer applies to every OpenAPI document, not only "v1".
        services.ConfigureAll<OpenApiOptions>(o => o.AddSchemaTransformer((schema, _, _) =>
        {
            // The generator of Microsoft turns the <example> of a type into "examples" of its schema; the examples of the contract are
            // the ones on the media type (XmlDocsOperationTransformer), schemas stay as they were (spec B001, clarification 1).
            schema.Examples = null;
            // A comment broken over lines reaches the description with the line break of the checkout (CRLF or LF): one line, so the
            // contract built from any checkout is the same file.
            if (schema.Description is { } description && description.Contains('\n', StringComparison.Ordinal))
            {
                schema.Description = string.Join(
                    ' ', description.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
            }
            if (schema.Enum is { Count: > 0 } values)
            {
                for (int i = values.Count - 1; i >= 0; i--)
                {
                    if (values[i] is null)
                    {
                        values.RemoveAt(i);
                    }
                }
            }
            return Task.CompletedTask;
        }));
    }

    private static void AddTrailSession(IServiceCollection services)
    {
        // The trail lives in the session over IDistributedCache (section 52). 30 days of idle time is the assistant's choice; the
        // cache is in memory, so a trail does not survive a restart (spec B001, Behaviour). Secure is not set: the service answers over
        // plain http, on 127.0.0.1 and, with a confirmed home address, on that address in the home network (spec B002); the sky reaches
        // it through the same origin or the Vite proxy (plan B001, Trail).
        services.AddDistributedMemoryCache();
        // Scoped like the DbContext it is used with; it reaches the session of the current request through the accessor.
        services.AddScoped<ITrailStore, SessionTrailStore>();
        // Flights and steps back of one session go one at a time; the table of locks is shared by all requests.
        services.AddSingleton<KeyedLocks>();
        services.AddScoped<ITrailLock, SessionTrailLock>();
        services.AddHttpContextAccessor();
        services.AddSession(o =>
        {
            o.Cookie.Name = ".atlas.session";
            o.Cookie.HttpOnly = true;
            o.Cookie.IsEssential = true;
            o.Cookie.SameSite = SameSiteMode.Lax;
            o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
            o.IdleTimeout = TimeSpan.FromDays(30);
        });
    }

    // Names that would collide between scenario folders; SchemaReferenceId refuses them.
    private static readonly string[] BareIds = ["Request", "Response", "Command", "Query"];

    /// <summary>
    /// The default schema name; for a type of a scenario folder (<c>Features.Questions.AskQuestion</c>) the folder name goes first.
    /// A bare <c>Request</c>, <c>Response</c>, <c>Command</c> or <c>Query</c> would be one schema for several folders: the document
    /// is not built then.
    /// </summary>
    /// <param name="type">The type OpenAPI is naming a schema for.</param>
    private static string? SchemaReferenceId(JsonTypeInfo type)
    {
        // Start from the default so framework types (generics, ProblemDetails) keep their usual names; only scenario types are renamed.
        string? id = OpenApiOptions.CreateDefaultSchemaReferenceId(type);
        if (id is not null && ScenarioName.Of(type.Type) is { } scenario)
        {
            id = scenario + id;
        }

        return id is not null && BareIds.Contains(id)
            ? throw new InvalidOperationException(
                $"The OpenAPI schema of {type.Type.FullName} would be named \"{id}\": put it in a scenario folder.")
            : id;
    }
}
