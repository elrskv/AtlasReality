using Atlas.Application.Common.Ai;
using Atlas.Application.Common.Errors;
using Atlas.Infrastructure.Ai;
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
        AiReply reply = await Gateway.AskAsync(
            RoutePrompt.For("Вопрос, на который ИИ отвечает не по форме"), TestContext.Current.CancellationToken);

        Assert.Equal(ProblemCode.AiBadAnswer, Assert.Throws<AiBadAnswerException>(() => RouteAnswerParser.Parse(reply.Text)).Code);
    }

    [Fact]
    public async Task Any_other_question_gets_the_default_answer()
    {
        AiReply reply = await Gateway.AskAsync(RoutePrompt.For("Отчего бывают приливы?"), TestContext.Current.CancellationToken);

        Assert.Equal("replay", reply.Model);
        Assert.Equal("Прилив и отлив", RouteAnswerParser.Parse(reply.Text).Route[0].Name);
    }
}
