namespace Atlas.Application.Common.Endpoints;

/// <summary>Declares the failures of an address in the OpenAPI description: every one is a <c>ProblemDetails</c>.</summary>
internal static class ProblemResponses
{
    public static RouteHandlerBuilder ProducesProblems(this RouteHandlerBuilder builder, params int[] statuses)
    {
        foreach (var status in statuses)
            builder.ProducesProblem(status);
        return builder;
    }
}
