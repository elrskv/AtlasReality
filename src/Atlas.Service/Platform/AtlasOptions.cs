using System.ComponentModel.DataAnnotations;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Atlas.Service.Platform;

/// <summary>Settings of the service, section <c>Atlas</c>. Checked at start: a wrong setting stops the service (backend standard, section 10).</summary>
public sealed class AtlasOptions
{
    public const string Section = "Atlas";

    [Required, ValidateObjectMembers]
    public DbOptions Db { get; init; } = new();

    [Required, ValidateObjectMembers]
    public AiOptions Ai { get; init; } = new();

    /// <summary>Every write is a dry run, whatever the caller asks: an instance for testing that cannot write (section 55).</summary>
    public bool ForceDry { get; init; }
}

public sealed class DbOptions
{
    [Required]
    public string Host { get; init; } = "";

    [Range(1, 65535)]
    public int Port { get; init; }

    /// <summary>Named explicitly, no default: a wrong database must not be picked by accident.</summary>
    [Required]
    public string Database { get; init; } = "";

    [Required]
    public string User { get; init; } = "";

    /// <summary>File with the password, outside git (the repository is public).</summary>
    [Required]
    public string PasswordFile { get; init; } = "";

    /// <summary>Builds the connection string. The password file is read here, not at start: building the OpenAPI document needs no database.</summary>
    public string ConnectionString(string contentRoot)
    {
        var file = Path.GetFullPath(PasswordFile, contentRoot);
        return new NpgsqlConnectionStringBuilder
        {
            Host = Host,
            Port = Port,
            Database = Database,
            Username = User,
            Password = File.ReadAllText(file).Trim(),
            ApplicationName = "atlas-service",
        }.ConnectionString;
    }
}

public enum AiMode
{
    /// <summary>The command <c>claude -p</c> on the author's subscription.</summary>
    Cli,

    /// <summary>Answers recorded in files: tests and instances that must not spend the subscription.</summary>
    Replay,
}

public sealed class AiOptions
{
    public AiMode Mode { get; init; } = AiMode.Cli;

    /// <summary>Path to <c>claude</c>; empty - the one installed with the Claude app is found.</summary>
    public string? Command { get; init; }

    [Required]
    public string Model { get; init; } = "sonnet";

    [Range(10, 600)]
    public int TimeoutSeconds { get; init; } = 180;

    public string? ReplayDir { get; init; }
}

[OptionsValidator]
internal sealed partial class AtlasOptionsValidator : IValidateOptions<AtlasOptions>;
