namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Arguments of <c>Atlas.Api migrate --database &lt;name&gt; [--compare]</c> (spec B001, plan: the migrate command).</summary>
public sealed record MigrateArguments(string Database, bool Compare)
{
    public const string Usage = "usage: Atlas.Api migrate --database <name> [--compare]";

    /// <summary>Null when the service is started normally. The database has no default: it is always named.</summary>
    public static MigrateArguments? Parse(string[] args)
    {
        if (args is not ["migrate", .. var rest])
            return null;

        string? database = null;
        var compare = false;
        for (var i = 0; i < rest.Length; i++)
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
