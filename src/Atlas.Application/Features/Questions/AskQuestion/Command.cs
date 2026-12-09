using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>Scenarios 1 and 2: the author asks; the answer, the route and three next questions come back and are written.</summary>
/// <param name="Question">The question as typed; cleaned by <c>HumanText</c> in the handler.</param>
public sealed record Command(string Question) : ICommand<QuestionView>
{
    /// <summary>Longest question in characters; the attribute on the request, the validator and the cleaning use the same number.</summary>
    public const int MaxQuestionLength = 1000;
}
