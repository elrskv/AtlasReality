namespace Atlas.Application.Common.Endpoints;

/// <summary>An address of the API. Each use case maps its own address; Program.cs maps them all with one line.</summary>
public interface IEndpoint
{
    static abstract void Map(IEndpointRouteBuilder app);
}
