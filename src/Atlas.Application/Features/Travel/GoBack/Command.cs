using Atlas.Application.Common.Errors;
using Atlas.Application.Common.Messaging;

namespace Atlas.Application.Features.Travel.GoBack;

/// <summary>A step back along the trail. Nothing behind - 409 <c>nothing-behind</c>. Writes nothing to the database.</summary>
public sealed record Command : ICommand<Result<Arrival>>;
