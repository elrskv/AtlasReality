using Atlas.Application;
using Atlas.Application.Common.Pipeline;
using Atlas.Infrastructure;
using Atlas.Infrastructure.Settings;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.Extensions.Options;

namespace Atlas.Api.Platform;

public static class Setup
{
    /// <summary>Everything every use case relies on: settings, mediator and its pipeline, errors, OpenAPI, the session that holds the trail.</summary>
    public static WebApplicationBuilder AddAtlasPlatform(this WebApplicationBuilder builder)
    {
        var services = builder.Services;

        services.AddAtlasInfrastructure(builder.Configuration);
        services.AddAtlasApplication();

        services.AddScoped(sp => new WriteMode { IsDry = sp.GetRequiredService<IOptions<AtlasOptions>>().Value.ForceDry });
        services.AddSingleton(TimeProvider.System);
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
}
