using Atlas.Domain.Codes;

namespace Atlas.Application.Features.Questions;

/// <summary>An asked question: the answer, the route and the next questions. The same form for asking and for reading it back.</summary>
/// <param name="Id">The question id.</param>
/// <param name="Question">The question text as cleaned.</param>
/// <param name="Answer">The answer the AI wrote (the prompt asks for 2-4 Russian sentences); empty when there is none.</param>
/// <param name="Verification">
/// Verification step of the answer and the route (constitution, article 10: AI content is marked as such). The AI writes
/// them in one pass without a second check, so it is always <c>ai_created</c> for now.
/// </param>
/// <param name="Route">Knowledge in the order that leads to the answer.</param>
/// <param name="Next">Three questions suggested after the answer. Questions asked by the probe before the product may have none.</param>
/// <param name="AskedAt">When the question was asked.</param>
/// <example>
/// {
///   "id": 7,
///   "question": "Почему небо голубое?",
///   "answer": "Воздух сильнее рассеивает короткие волны света, поэтому синий приходит к нам со всего неба.",
///   "verification": "ai_created",
///   "route": [
///     { "knowledgeId": 12034, "name": "Свет", "said": "Свет", "why": "Солнечный свет состоит из волн разной длины.",
///       "outcome": "found" },
///     { "knowledgeId": 48211, "name": "Рассеяние света", "said": "Рэлеевское рассеяние",
///       "why": "Короткие волны рассеиваются сильнее длинных.", "outcome": "synonym" },
///     { "knowledgeId": 9102, "name": "Атмосфера Земли", "said": "Атмосфера", "why": "Рассеивают свет молекулы её газов.",
///       "outcome": "found" }
///   ],
///   "next": ["Почему закат красный?", "Из чего состоит атмосфера Земли?", "Почему космос чёрный?"],
///   "askedAt": "2026-12-09T10:15:30.123456+00:00"
/// }
/// </example>
public sealed record QuestionView(
    int Id,
    string Question,
    string Answer,
    Verification Verification,
    IReadOnlyList<RouteStepView> Route,
    IReadOnlyList<string> Next,
    DateTimeOffset AskedAt);
