// Scaffolds an EF Core migration of the author's layer (database standard, section 8): dotnet-ef is not needed.
// Run from the repository root:  dotnet run src/tools/add-migration.cs -- <Name>
// Then read the SQL the migration makes: `migrate` prints it before applying, on a copy first.
#:project ../Atlas.Infrastructure/Atlas.Infrastructure.csproj
#:package Microsoft.EntityFrameworkCore.Design
#:property PublishAot=false
// The documentation file only lets the build check unused usings (IDE0005), as in the projects; nothing here is public.
#:property GenerateDocumentationFile=true
#:property NoWarn=EF1001;CS1591
using System.Text.RegularExpressions;
using Atlas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.EntityFrameworkCore.Design.Internal;
using Microsoft.EntityFrameworkCore.Migrations.Design;
using Microsoft.Extensions.DependencyInjection;

if (args is not [var name] || !Regex.IsMatch(name, "^[A-Z][A-Za-z0-9]+$"))
{
    Console.Error.WriteLine("usage: dotnet run src/tools/add-migration.cs -- <PascalCaseName>");
    return 2;
}

string project = Path.GetFullPath("src/Atlas.Infrastructure");
if (!File.Exists(Path.Combine(project, "Atlas.Infrastructure.csproj")))
{
    Console.Error.WriteLine("run it from the repository root");
    return 2;
}

// No database is touched: the migration is the difference between the model and the last snapshot.
DbContextOptionsBuilder<AtlasDbContext> options = new();
options.UseAtlas("Host=localhost");
using AtlasDbContext context = new(options.Options);
System.Reflection.Assembly assembly = typeof(AtlasDbContext).Assembly;
OperationReporter reporter = new(new OperationReportHandler(
    e => Console.Error.WriteLine("error: " + e), w => Console.WriteLine("warn: " + w), i => Console.WriteLine(i), _ => { }));
IMigrationsScaffolder scaffolder = new DesignTimeServicesBuilder(assembly, assembly, reporter, []).Build(context)
    .GetRequiredService<IMigrationsScaffolder>();
ScaffoldedMigration migration = scaffolder.ScaffoldMigration(name, "Atlas.Infrastructure", "Persistence.Migrations", "C#");
MigrationFiles files = scaffolder.Save(project, migration, Path.Combine(project, "Persistence", "Migrations"));

// EF Core 11 names the class after the id (_20261209123456_Name); the class is named after the migration.
foreach (string file in new[] { files.MigrationFile, files.MetadataFile }.OfType<string>())
{
    string text = File.ReadAllText(file).Replace($"_{migration.MigrationId}", name, StringComparison.Ordinal);
    File.WriteAllText(file, text);
}

Console.WriteLine(files.MigrationFile);
Console.WriteLine(files.MetadataFile);
Console.WriteLine(files.SnapshotFile);
return 0;
