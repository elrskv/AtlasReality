using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Atlas.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
/// <summary>The tenth kind of knowledge, fictional (probe 016, rule accepted in section 51).</summary>
public partial class FictionalKind : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_knowledge_kind",
            schema: "atlas",
            table: "knowledge");

        migrationBuilder.AddCheckConstraint(
            name: "ck_knowledge_kind",
            schema: "atlas",
            table: "knowledge",
            sql: "kind IN ('person', 'place', 'work', 'organization', 'event', 'natural_object', 'artifact', 'concept', 'overview', 'fictional')");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_knowledge_kind",
            schema: "atlas",
            table: "knowledge");

        migrationBuilder.AddCheckConstraint(
            name: "ck_knowledge_kind",
            schema: "atlas",
            table: "knowledge",
            sql: "kind IN ('person', 'place', 'work', 'organization', 'event', 'natural_object', 'artifact', 'concept', 'overview')");
    }
}
