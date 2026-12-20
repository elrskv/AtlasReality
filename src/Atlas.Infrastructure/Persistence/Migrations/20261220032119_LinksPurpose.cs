using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Atlas.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
/// <summary>The purpose <c>links</c> of a generation (spec B004): the check <c>ck_generation_purpose</c> becomes wider; no row changes.</summary>
public partial class LinksPurpose : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_generation_purpose",
            schema: "atlas",
            table: "generation");

        migrationBuilder.AddCheckConstraint(
            name: "ck_generation_purpose",
            schema: "atlas",
            table: "generation",
            sql: "purpose IN ('card', 'verify', 'route', 'links')");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Forward-only (database standard, section 8.6): narrowing the check fails as soon as a generation for links exists.
        throw new NotSupportedException(
            "LinksPurpose cannot be reverted: the narrower check would reject recorded link generations. Use a forward migration.");
    }
}
