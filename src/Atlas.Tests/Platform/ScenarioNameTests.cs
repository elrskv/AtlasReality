using Atlas.Application.Common;

namespace Atlas.Tests.Platform;

public sealed class ScenarioNameTests
{
    [Fact]
    public void The_scenario_of_an_application_type_is_the_fifth_segment()
        => Assert.Equal("AskQuestion", ScenarioName.Of(typeof(Atlas.Application.Features.Questions.AskQuestion.Command)));

    [Fact]
    public void The_scenario_of_an_api_type_is_the_fifth_segment()
        => Assert.Equal("AskQuestion", ScenarioName.Of(typeof(Api.Features.Questions.AskQuestion.ScenarioNameApiMarker)));

    [Fact]
    public void A_type_shared_by_a_feature_or_outside_the_features_has_no_scenario()
    {
        Assert.Null(ScenarioName.Of(typeof(Atlas.Application.Features.Questions.QuestionView)));
        Assert.Null(ScenarioName.Of(typeof(ScenarioName)));
    }
}
