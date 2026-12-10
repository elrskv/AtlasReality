using System.Net;
using Atlas.Application.Common.Ai;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Atlas.Tests.Features;

/// <summary>
/// An exception nobody expected is answered with the body of <c>unexpected</c> for any <c>Accept</c> (not an empty 500 when the header
/// excludes JSON), and it is in the log once at Error: the handler of the service writes the answer, the framework must not log it twice.
/// </summary>
public sealed class UnexpectedErrorTests(ThrowingAiFactory factory) : IClassFixture<ThrowingAiFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData(null)]
    [InlineData("application/json")]
    [InlineData("text/plain")]
    [InlineData("text/html")]
    [InlineData("image/png")]
    public async Task An_unexpected_exception_is_a_500_with_the_unexpected_body_for_any_Accept(string? accept)
    {
        using HttpClient client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/questions?dry=true")
        {
            Content = JsonContent.Create(new { question = "Любой вопрос" }),
        };
        if (accept is not null)
        {
            request.Headers.TryAddWithoutValidation("Accept", accept);
        }

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.InternalServerError, "unexpected", "Internal Server Error",
            "Неожиданная ошибка сервиса. Подробности — в журнале.");
        Assert.DoesNotContain("The AI is broken", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
    }

    [Fact]
    public async Task An_unexpected_exception_is_logged_once_at_Error()
    {
        factory.Errors.Clear();
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsJsonAsync("/api/questions?dry=true", new { question = "Любой вопрос" }, Ct);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        IReadOnlyList<string> entries = factory.Errors.Snapshot();
        Assert.Single(entries);
    }

    // BadHttpRequestException thrown while the request is read (a body over the limit, for one) is not a fault of the service.
    [Theory]
    [InlineData(null)]
    [InlineData("text/plain")]
    public async Task A_bad_request_exception_keeps_its_status_and_is_not_logged_as_an_error(string? accept)
    {
        using var bad = new ThrowingAiFactory
        {
            Fault = () => new BadHttpRequestException("Request body too large.", StatusCodes.Status413PayloadTooLarge),
        };
        using HttpClient client = bad.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/questions?dry=true")
        {
            Content = JsonContent.Create(new { question = "Любой вопрос" }),
        };
        if (accept is not null)
        {
            request.Headers.TryAddWithoutValidation("Accept", accept);
        }

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Empty(bad.Errors.Snapshot());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("text/plain")]
    public async Task A_bad_request_exception_with_400_is_invalid_input(string? accept)
    {
        using var bad = new ThrowingAiFactory
        {
            Fault = () => new BadHttpRequestException("Cannot read.", StatusCodes.Status400BadRequest),
        };
        using HttpClient client = bad.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/questions?dry=true")
        {
            Content = JsonContent.Create(new { question = "Любой вопрос" }),
        };
        if (accept is not null)
        {
            request.Headers.TryAddWithoutValidation("Accept", accept);
        }

        HttpResponseMessage response = await client.SendAsync(request, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.BadRequest, "invalid-input", "Invalid input",
            "Тело или параметр запроса не удаётся прочитать.");
        Assert.Empty(bad.Errors.Snapshot());
    }
}

/// <summary>The service under test whose AI throws what nobody expected, and whose entries at Error (with an exception) are kept.</summary>
public sealed class ThrowingAiFactory : AtlasFactory
{
    /// <summary>Makes the exception the AI throws on every call; set before the first request.</summary>
    public Func<Exception> Fault { get; init; } = () => new InvalidOperationException("The AI is broken.");

    /// <summary>The entries at Error or worse that carry an exception, by any category.</summary>
    public ErrorLog Errors { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<IAiGateway>(new ThrowingGateway(() => Fault())));
        builder.ConfigureLogging(logging => logging.AddProvider(new ErrorProvider(Errors)));
    }

    private sealed class ThrowingGateway(Func<Exception> fault) : IAiGateway
    {
        public Task<AiReply> AskAsync(AiRequest request, CancellationToken ct) => throw fault();
    }

    /// <summary>The kept entries.</summary>
    public sealed class ErrorLog
    {
        private readonly List<string> _entries = [];

        public void Add(string entry)
        {
            lock (_entries)
            {
                _entries.Add(entry);
            }
        }

        public void Clear()
        {
            lock (_entries)
            {
                _entries.Clear();
            }
        }

        public IReadOnlyList<string> Snapshot()
        {
            lock (_entries)
            {
                return [.. _entries];
            }
        }
    }

    private sealed class ErrorProvider(ErrorLog log) : ILoggerProvider
    {
        public ILogger CreateLogger(string categoryName) => new Capturing(categoryName, log);

        public void Dispose()
        {
        }

        private sealed class Capturing(string category, ErrorLog log) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Error;

            public void Log<TState>(
                LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            {
                if (logLevel >= LogLevel.Error && exception is not null)
                {
                    log.Add($"{category}: {exception.GetType().Name}");
                }
            }
        }
    }
}
