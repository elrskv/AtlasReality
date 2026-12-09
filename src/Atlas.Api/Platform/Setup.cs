using Atlas.Service.Ai;
using Atlas.Service.Data;
using Atlas.Service.Platform.Errors;
using Atlas.Service.Platform.Pipeline;
using Atlas.Service.Platform.Settings;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.Extensions.Options;

namespace Atlas.Service.Platform;

public static class Setup
{
    /// <summary>Everything every use case relies on: settings, mediator and its pipeline, errors, OpenAPI, the session that holds the trail.</summary>
    public static WebApplicationBuilder AddAtlasPlatform(this WebApplicationBuilder builder)
    {
        var services = builder.Services;

        services.AddOptions<AtlasOptions>().Bind(builder.Configuration.GetSection(AtlasOptions.Section)).ValidateOnStart();
        services.AddSingleton<IValidateOptions<AtlasOptions>, AtlasOptionsValidator>();

        services.AddScoped(sp => new WriteMode { IsDry = sp.GetRequiredService<IOptions<AtlasOptions>>().Value.ForceDry });
        services.AddMediatR(cfg =>
        {
            cfg.RegisterServicesFromAssembly(typeof(Setup).Assembly);
            cfg.AddOpenBehavior(typeof(LoggingBehavior<,>));
            cfg.AddOpenBehavior(typeof(DryRunBehavior<,>));
        });

        services.AddAtlasData();
        // Readers that two slices share (backend standard, section 2).
        services.AddScoped<Features.Stars.KnowledgeReader>();
        services.AddScoped<Features.Travel.TrailStore>();
        services.AddHttpContextAccessor();
        services.AddAtlasAi();
        services.AddSingleton(TimeProvider.System);
        services.AddAtlasProblems();
        services.AddValidation();
        // Codes go out as in the schema: natural_object, kinship_dispute (plan B001, codes and dates in answers).
        // Numbers are numbers: a string "5" for an id is invalid input, and the description says integer, not integer-or-string.
        services.ConfigureHttpJsonOptions(o =>
        {
            o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower));
            o.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
        });
        // Nested types are named with their slice: AskQuestionRequest and FlyToRequest, not two schemas "Request".
        services.AddOpenApi("v1", o => o.CreateSchemaReferenceId = type =>
            type.Type is { IsNested: true, DeclaringType: { } slice } nested && OpenApiOptions.CreateDefaultSchemaReferenceId(type) is { } id
                ? slice.Name + id
                : OpenApiOptions.CreateDefaultSchemaReferenceId(type));
        // A nullable code is described as oneOf [null, the code]; null inside the code's own enum would match both branches.
        services.ConfigureAll<OpenApiOptions>(o => o.AddSchemaTransformer((schema, _, _) =>
        {
            if (schema.Enum is { Count: > 0 } values)
            {
                for (var i = values.Count - 1; i >= 0; i--)
                {
                    if (values[i] is null)
                        values.RemoveAt(i);
                }
            }
            return Task.CompletedTask;
        }));

        // The trail lives in the session on top of IDistributedCache: memory now, Redis later (ADR 0004, section 52).
        services.AddDistributedMemoryCache();
        services.AddSession(o =>
        {
            o.Cookie.Name = ".atlas.session";
            o.Cookie.HttpOnly = true;
            o.Cookie.IsEssential = true;
            o.Cookie.SameSite = SameSiteMode.Lax;
            o.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
            o.IdleTimeout = TimeSpan.FromDays(30);
        });
        return builder;
    }

    /// <summary>A write address asks for a dry run with <c>dry=true</c>; <c>Atlas:ForceDry</c> makes every write one.</summary>
    public static void Request(this WriteMode mode, bool? dry)
    {
        if (dry == true)
            mode.IsDry = true;
    }
}
