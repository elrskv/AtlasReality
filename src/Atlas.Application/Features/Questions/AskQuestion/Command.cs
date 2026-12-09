using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.AskQuestion;

/// <summary>Scenarios 1 and 2: the author asks; the answer, the route and three next questions come back and are written.</summary>
public sealed record Command(string Question) : ICommand<Result<QuestionView>>;
