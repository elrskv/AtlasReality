using System.Net;
using Atlas.Tests.Infrastructure;

namespace Atlas.Tests.Features;

/// <summary>
/// Criterion 21, the instance side (spec B001 1.4, clarification 28; plan 1.4, answer Q10): a failed read of the mark is a 500 and not
/// remembered, the next request reads again and decides; the answer read is remembered until restart, "a copy" and "not a copy" alike.
/// Each test has an instance of its own: the answer is kept per instance.
/// </summary>
public sealed class DryRunMarkReadTests
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task A_failed_read_is_500_the_next_request_reads_again_and_the_answer_is_then_remembered()
    {
        await using var factory = new NoMarkFactory();
        factory.Mark.FailNext(1);
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage failed = await client.PostAsync("/api/trail/back?dry=true", null, Ct);
        HttpResponseMessage decided = await client.PostAsync("/api/trail/back?dry=true", null, Ct);
        HttpResponseMessage remembered = await client.PostAsync("/api/trail/back?dry=true", null, Ct);

        await Expect.AssertAsync(failed, HttpStatusCode.InternalServerError, "unexpected", "Неожиданная ошибка", Expect.Any);
        await Expect.AssertAsync(decided, HttpStatusCode.Forbidden, "dry-run-forbidden", "Пробный прогон запрещён", Expect.Any);
        await Expect.AssertAsync(remembered, HttpStatusCode.Forbidden, "dry-run-forbidden", "Пробный прогон запрещён", Expect.Any);
        Assert.Equal(2, factory.Mark.Reads);
    }

    [Fact]
    public async Task A_copy_is_read_once_and_the_dry_run_goes_on()
    {
        await using var factory = new NoMarkFactory();
        factory.Mark.Comment = "copy of atlas_seed made by New-Copy.ps1";
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage first = await client.PostAsync("/api/trail/back?dry=true", null, Ct);
        HttpResponseMessage second = await client.PostAsync("/api/trail/back?dry=true", null, Ct);

        // Past the refusal the command runs: an empty trail has nothing behind it.
        await Expect.AssertAsync(first, HttpStatusCode.Conflict, "nothing-behind", "Позади ничего нет", Expect.Any);
        await Expect.AssertAsync(second, HttpStatusCode.Conflict, "nothing-behind", "Позади ничего нет", Expect.Any);
        Assert.Equal(1, factory.Mark.Reads);
    }

    [Theory]
    [InlineData("copy of atlas_seed made by New-Copy.ps1 ")]
    [InlineData("Copy of atlas_seed made by New-Copy.ps1")]
    public async Task A_comment_that_differs_in_a_space_or_in_case_is_not_a_copy(string comment)
    {
        await using var factory = new NoMarkFactory();
        factory.Mark.Comment = comment;
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/trail/back?dry=true", null, Ct);

        await Expect.AssertAsync(response, HttpStatusCode.Forbidden, "dry-run-forbidden", "Пробный прогон запрещён", Expect.Any);
    }

    [Fact]
    public async Task A_request_without_dry_never_reads_the_mark()
    {
        await using var factory = new NoMarkFactory();
        using HttpClient client = factory.CreateClient();

        HttpResponseMessage response = await client.PostAsync("/api/trail/back", null, Ct);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(0, factory.Mark.Reads);
    }
}
