namespace Atlas.Application.Common.Endpoints;

/// <summary>An address of the API. Each use case maps its own address; Program.cs maps them all with one line.</summary>
public interface IEndpoint
{
    /// <summary>Maps the address of the use case on the given route builder; called once at start by <c>MapEndpoints</c>.</summary>
    /// <param name="app">The route group all endpoints share.</param>
    static abstract void Map(IEndpointRouteBuilder app);
}
