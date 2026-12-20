using Atlas.Infrastructure.Settings;

namespace Atlas.Tests.Infrastructure;

/// <summary>The target the service connects to is compared with the one the fixture verified.</summary>
public sealed class CheckTargetTests
{
    [Fact]
    public void The_same_server_written_in_another_case_is_the_same_target()
    {
        DbOptions verified = TestSettings.Db(TestSettings.Build());

        WorkingDatabaseGuard.CheckTarget(verified, new DbOptions
        {
            Host = verified.Host.ToUpperInvariant(),
            Port = verified.Port,
            Database = verified.Database,
            User = verified.User,
        });
    }
}
