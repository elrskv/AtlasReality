using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.AskNextQuestion;

/// <summary>
/// Asking one of the three questions suggested after an answer. Not asked yet - the answer and the route go into the same
/// row; asked already - a new question with the same text (clarification 6).
/// </summary>
public sealed record Command(int QuestionId, int N) : ICommand<Result<QuestionView>>;
