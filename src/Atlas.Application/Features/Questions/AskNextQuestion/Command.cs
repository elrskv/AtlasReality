using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Questions.AskNextQuestion;

/// <summary>
/// Asking one of the three questions suggested after an answer. Not asked yet - the answer and the route go into the same
/// row; asked already - a new question with the same text (clarification 6).
/// </summary>
/// <param name="QuestionId">The question whose answer suggested the next ones.</param>
/// <param name="N">Which of the three suggestions, from 1 (the order of their ids).</param>
internal sealed record Command(int QuestionId, int N) : ICommand<QuestionView>;
