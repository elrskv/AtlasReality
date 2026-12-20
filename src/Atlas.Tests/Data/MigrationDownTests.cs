using System.Reflection;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Atlas.Tests.Data;

/// <summary>Every migration is forward-only: its <c>Down</c> refuses before any operation (database standard 8.6; TD-58).</summary>
public sealed class MigrationDownTests
{
    public static TheoryData<Type> Migrations()
    {
        var data = new TheoryData<Type>();
        foreach (Type type in typeof(AtlasDbContext).Assembly.GetTypes()
                     .Where(t => t.IsSubclassOf(typeof(Migration)) && !t.IsAbstract)
                     .OrderBy(t => t.Name, StringComparer.Ordinal))
        {
            data.Add(type);
        }

        return data;
    }

    [Fact]
    public void The_assembly_has_migrations() => Assert.NotEmpty(Migrations());

    [Theory]
    [MemberData(nameof(Migrations))]
    public void Down_throws_and_leaves_no_operation(Type migrationType)
    {
        var migration = (Migration)Activator.CreateInstance(migrationType)!;
        var builder = new MigrationBuilder("Npgsql.EntityFrameworkCore.PostgreSQL");
        MethodInfo down = typeof(Migration).GetMethod("Down", BindingFlags.Instance | BindingFlags.NonPublic)!;

        TargetInvocationException error = Assert.Throws<TargetInvocationException>(() => down.Invoke(migration, [builder]));

        Assert.IsType<NotSupportedException>(error.InnerException);
        Assert.Empty(builder.Operations);
    }
}
