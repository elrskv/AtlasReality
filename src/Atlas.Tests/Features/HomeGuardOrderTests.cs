using System.Globalization;
using System.Net;
using Atlas.Infrastructure.Network;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Features;

/// <summary>
/// Where the origin check and the local-only check both apply (spec B002, plan, order of steps; criteria 8 and 11): a writing request to
/// the closed prefix. The stand-in handler of <see cref="ClosedPathProbeFactory"/> answers such a request once it passes both steps, so
/// each refusal below is told apart from "no such address".
/// </summary>
public sealed class HomeGuardOrderTests(TestDatabase database, ClosedPathProbeFactory factory)
    : ScenarioTest(database, factory), IClassFixture<ClosedPathProbeFactory>
{
    private const string Home = "192.168.50.10";

    private const string Loopback = "127.0.0.1";

    private string Port => factory.Services.GetRequiredService<ListenPlan>().Port.ToString(CultureInfo.InvariantCulture);

    // The stand-in is reachable: on 127.0.0.1 with the page's own Origin both steps let the post through.
    [Fact]
    public async Task A_post_under_the_closed_prefix_on_127_0_0_1_with_its_own_origin_reaches_the_handler()
    {
        using HttpRequestMessage request = Post(Loopback, $"http://{Loopback}:{Port}");

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(ClosedPathProbeFactory.Reached, await response.Content.ReadAsStringAsync(Ct));
    }

    // The origin check stands first: a foreign site is 403 on either address, before the local-only step is asked.
    [Theory]
    [InlineData(Loopback)]
    [InlineData(Home)]
    public async Task A_post_under_the_closed_prefix_from_a_foreign_site_is_403_forbidden_origin(string address)
    {
        using HttpRequestMessage request = Post(address, "http://example.com");

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.Forbidden, "forbidden-origin", "Запрос с чужого сайта", "Запрос с чужого сайта отклонён.");
    }

    // The page of the home address passes the origin check, and the local-only step refuses it with the 404 of a missing address.
    [Fact]
    public async Task A_post_under_the_closed_prefix_on_the_home_address_with_its_own_origin_is_404_of_the_local_only_step()
    {
        using HttpRequestMessage request = Post(Home, $"http://{Home}:{Port}");

        HttpResponseMessage response = await Client.SendAsync(request, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Такого адреса нет.");
    }

    private HttpRequestMessage Post(string address, string origin)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, ClosedPathProbeFactory.Path);
        request.Headers.Host = $"{address}:{Port}";
        request.Headers.TryAddWithoutValidation(LocalAddressStartupFilter.Header, address);
        request.Headers.TryAddWithoutValidation("Origin", origin);
        return request;
    }
}
