namespace Atlas.Application.Common.Errors;

/// <summary>
/// A dry run was asked on a database that is not a copy (403). Thrown by the address before any command starts (spec B001,
/// clarification 29).
/// </summary>
public sealed class DryRunForbiddenException()
    : AtlasException(ProblemCode.DryRunForbidden, MessageKey.DryRunForbidden.With());
