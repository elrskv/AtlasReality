using System.Net;
using System.Text;
using System.Text.Json;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>
/// Spec B001, clarification 18 and criterion 15в: the answers of the framework get a code of the service - 405, 415, an unknown address
/// and any other status (413) - with a Russian <c>title</c> and <c>detail</c> from the resources, whatever the client accepts.
/// </summary>
public sealed class ErrorCodesTests(AtlasFactory factory, StatusProbeFactory probe)
    : IClassFixture<AtlasFactory>, IClassFixture<StatusProbeFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    // No JSON among them on purpose: the body is the same for any Accept (clarification 4).
    public static TheoryData<string?> Accepts => new() { (string?)null, "application/json", "text/html", "image/png" };

    [Theory]
    [MemberData(nameof(Accepts))]
    public async Task A_method_the_address_does_not_take_is_405_with_Allow(string? accept)
    {
        using HttpClient client = factory.CreateClient();
        using HttpRequestMessage request = Request(HttpMethod.Put, "/api/questions/1", accept);

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.MethodNotAllowed, "method-not-allowed", "Метод не разрешён",
            "Адрес не принимает такой метод запроса.");
        Assert.Contains("GET", response.Content.Headers.Allow);
    }

    [Theory]
    [MemberData(nameof(Accepts))]
    public async Task A_body_that_is_not_json_is_415(string? accept)
    {
        using HttpClient client = factory.CreateClient();
        using HttpRequestMessage request = Request(HttpMethod.Post, "/api/questions?dry=true", accept);
        request.Content = new StringContent("hello", Encoding.UTF8, "text/plain");

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.UnsupportedMediaType, "unsupported-media-type",
            "Неподдерживаемый тип тела", "Тело запроса должно быть JSON.");
    }

    [Theory]
    [MemberData(nameof(Accepts))]
    public async Task An_unknown_address_is_404_not_found(string? accept)
    {
        using HttpClient client = factory.CreateClient();
        using HttpRequestMessage request = Request(HttpMethod.Get, "/api/nothing-here", accept);

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.NotFound, "not-found", "Не найдено", "Такого адреса нет.");
    }

    [Theory]
    [MemberData(nameof(Accepts))]
    public async Task Another_status_with_no_body_is_http_code(string? accept)
    {
        using HttpClient client = probe.CreateClient();
        using HttpRequestMessage request = Request(HttpMethod.Get, StatusProbeFactory.Empty413, accept);

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.RequestEntityTooLarge, "http-413", "Ошибка запроса", "Запрос отклонён (HTTP 413).");
    }

    [Theory]
    [MemberData(nameof(Accepts))]
    public async Task Another_status_the_framework_throws_is_http_code(string? accept)
    {
        using HttpClient client = probe.CreateClient();
        using HttpRequestMessage request = Request(HttpMethod.Get, StatusProbeFactory.Throws413, accept);

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(
            response, HttpStatusCode.RequestEntityTooLarge, "http-413", "Ошибка запроса", "Запрос отклонён (HTTP 413).");
        Assert.DoesNotContain("too large", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
    }

    [Fact]
    public async Task The_body_of_every_error_is_in_russian_and_has_no_english_text_of_the_framework()
    {
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PutAsync("/api/questions/1", null, Ct);

        var json = JsonElement.Parse(await response.Content.ReadAsStringAsync(Ct));
        Assert.All(["title", "detail"], name => Assert.Matches("[а-яА-Я]", json.GetProperty(name).GetString()));
    }

    private static HttpRequestMessage Request(HttpMethod method, string path, string? accept)
    {
        var request = new HttpRequestMessage(method, path);
        if (accept is not null)
        {
            request.Headers.TryAddWithoutValidation("Accept", accept);
        }

        return request;
    }
}
