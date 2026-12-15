namespace Atlas.Application.Features.Stars;

/// <summary>
/// How long writing a card takes: the median of the last calls that wrote one, for the sky to show its wait (spec B003, "Опрос из неба").
/// </summary>
public static class CardPace
{
    /// <summary>The start of the prompt versions of the calls that write a card (and "more").</summary>
    public const string PromptStart = "product-card-";

    /// <summary>How many of the last calls count.</summary>
    public const int Window = 50;

    /// <summary>With fewer calls than this the median is not worth showing and <see cref="DefaultSeconds"/> is shown.</summary>
    public const int MinimumCalls = 5;

    /// <summary>What is shown before enough cards are written, in seconds.</summary>
    public const double DefaultSeconds = 8;

    /// <summary>The median of the durations in seconds with one decimal; the default when there are too few of them.</summary>
    /// <param name="milliseconds">Durations of the last calls, in milliseconds, in any order.</param>
    public static double MedianSeconds(IReadOnlyList<int> milliseconds)
    {
        if (milliseconds.Count < MinimumCalls)
        {
            return DefaultSeconds;
        }

        int[] sorted = [.. milliseconds.Order()];
        int middle = sorted.Length / 2;
        double median = sorted.Length % 2 == 1 ? sorted[middle] : (sorted[middle - 1] + (double)sorted[middle]) / 2;
        return Math.Round(median / 1000, 1, MidpointRounding.AwayFromZero);
    }
}
