namespace Atlas.Application.Common.Errors;

/// <summary>A value or an expected failure (backend standard, section 6): used where there are more outcomes than "found or null".</summary>
public readonly record struct Result<T>
{
    private readonly T? _value;

    private Result(T? value, Failure? failure)
    {
        _value = value;
        Failure = failure;
    }

    public Failure? Failure { get; }

    public bool IsOk => Failure is null;

    public T Value => IsOk ? _value! : throw new InvalidOperationException($"no value: {Failure}");

    public static implicit operator Result<T>(T value) => new(value, null);

    public static implicit operator Result<T>(Failure failure) => new(default, failure);
}
