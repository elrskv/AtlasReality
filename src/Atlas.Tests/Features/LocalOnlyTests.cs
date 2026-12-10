using System.Net;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 8 of spec B002 for the stage of the PC: the description of the API and its page answer only a connection accepted on
/// <c>127.0.0.1</c>; any other local address, or none, gets the 404 of B001. The test server has no socket, so the address is set by
/// <see cref="LocalAddressStartupFilter"/> from a header the tests send.
/// </summary>
public sealed class LocalOnlyTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("/openapi/v1.json")]
    [InlineData("/swagger/index.html")]
    public async Task The_loopback_address_gets_the_description_and_its_page(string path)
    {
        HttpResponseMessage response = await Get(path, null, null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData("/openapi/v1.json", "192.168.50.10", null)]
    [InlineData("/swagger/index.html", "192.168.50.10", null)]
    [InlineData("/swagger/index.html", "127.0.0.2", null)]
    [InlineData("/openapi/v1.json", "none", null)]
    [InlineData("/swagger/index.html", "none", null)]
    [InlineData("/openapi/v1.json", "192.168.50.10", "text/html")]
    [InlineData("/swagger/index.html", "none", "text/html")]
    [InlineData("/swagger/index.html", "::1", "text/html")]
    [InlineData("/SWAGGER/index.html", "192.168.50.10", "application/json")]
    [InlineData("/openapi/other.json", "192.168.50.10", "image/png")]
    public async Task Any_other_address_and_no_address_get_404_with_the_body_of_B001(string path, string local, string? accept)
    {
        HttpResponseMessage response = await Get(path, local, accept);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Такого адреса нет.");
    }

    [Fact]
    public async Task The_API_and_the_other_paths_do_not_depend_on_the_local_address()
    {
        foreach (string local in new[] { "192.168.50.10", "none" })
        {
            HttpResponseMessage response = await Get("/api/sky", local, null);

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
    }

    [Fact]
    public async Task A_foreign_origin_is_refused_with_403_before_the_closed_path_is_hidden()
    {
        using HttpClient client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/swagger/index.html");
        request.Headers.TryAddWithoutValidation(LocalAddressStartupFilter.Header, "192.168.50.10");
        request.Headers.TryAddWithoutValidation("Origin", "http://example.com");

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.Forbidden, "forbidden-origin", "Запрос с чужого сайта", "Запрос с чужого сайта отклонён.");
    }

    private async Task<HttpResponseMessage> Get(string path, string? local, string? accept)
    {
        using HttpClient client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (local is not null)
        {
            request.Headers.TryAddWithoutValidation(LocalAddressStartupFilter.Header, local);
        }

        if (accept is not null)
        {
            request.Headers.TryAddWithoutValidation("Accept", accept);
        }

        return await client.SendAsync(request, Ct);
    }
}
