namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Arguments of <c>Atlas.Api migrate --database &lt;name&gt; [--compare]</c> (spec B001, plan: the migrate command).</summary>
/// <param name="Database">The database to migrate; always named, there is no default.</param>
/// <param name="Compare">Only compare the schema with the migrations; change nothing.</param>
public sealed record MigrateArguments(string Database, bool Compare)
{
    /// <summary>The line printed with every argument error.</summary>
    public const string Usage = "usage: Atlas.Api migrate --database <name> [--compare]";

    /// <summary>Null when the service is started normally. The database has no default: it is always named.</summary>
    /// <param name="args">The command line of the process.</param>
    /// <exception cref="ArgumentException">An unknown argument, or no database named.</exception>
    public static MigrateArguments? Parse(string[] args)
    {
        if (args is not ["migrate", .. var rest])
        {
            return null;
        }

        string? database = null;
        bool compare = false;
        for (int i = 0; i < rest.Length; i++)
        {
            switch (rest[i])
            {
                case "--database" when i + 1 < rest.Length:
                    database = rest[++i];
                    break;
                case "--compare":
                    compare = true;
                    break;
                default:
                    throw new ArgumentException($"unknown argument {rest[i]}. {Usage}");
            }
        }

        return string.IsNullOrWhiteSpace(database)
            ? throw new ArgumentException($"the database is not named. {Usage}")
            : new MigrateArguments(database, compare);
    }
}
