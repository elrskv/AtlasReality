using Atlas.Infrastructure.Ai;
using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Ai;

public sealed class ReplayGatewayTests(AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private IAiGateway Gateway => factory.Services.GetRequiredService<IAiGateway>();

    [Fact]
    public void Tests_never_reach_the_real_ai() => Assert.IsType<ReplayGateway>(Gateway);

    [Fact]
    public async Task The_answer_recorded_for_the_question_is_chosen()
    {
        var reply = await Gateway.AskAsync(RoutePrompt.For("Вопрос, на который ИИ отвечает не по форме"), TestContext.Current.CancellationToken);

        Assert.True(reply.IsOk);
        Assert.Equal(ProblemCode.AiBadAnswer, RouteAnswerParser.Parse(reply.Value.Text).Failure?.Code);
    }

    [Fact]
    public async Task Any_other_question_gets_the_default_answer()
    {
        var reply = await Gateway.AskAsync(RoutePrompt.For("Отчего бывают приливы?"), TestContext.Current.CancellationToken);

        Assert.Equal("replay", reply.Value.Model);
        Assert.Equal("Прилив и отлив", RouteAnswerParser.Parse(reply.Value.Text).Value.Route[0].Name);
    }
}
