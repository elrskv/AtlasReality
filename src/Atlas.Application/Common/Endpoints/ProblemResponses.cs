namespace Atlas.Application.Common.Endpoints;

/// <summary>Declares the failures of an address in the OpenAPI description: every one is a <c>ProblemDetails</c>.</summary>
internal static class ProblemResponses
{
    /// <summary>
    /// Declares each given HTTP status as a <c>ProblemDetails</c> response of the address, so the OpenAPI file lists the failures a client
    /// can meet.
    /// </summary>
    /// <param name="builder">The address being described.</param>
    /// <param name="statuses">Statuses of the expected failures (ADR 0008).</param>
    public static RouteHandlerBuilder ProducesProblems(this RouteHandlerBuilder builder, params int[] statuses)
    {
        foreach (int status in statuses)
        {
            builder.ProducesProblem(status);
        }

        return builder;
    }
}
