namespace Atlas.Tests.Infrastructure;

/// <summary>The service with the limit of 500, for the tests that share one instance as a class fixture.</summary>
public sealed class Limit500Factory() : LimitFactory(500);
