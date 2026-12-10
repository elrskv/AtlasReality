using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Atlas.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
/// <summary>
/// The submission id of a question (spec B001 1.3, clarification 17): <c>submission_id</c> with a unique index and its
/// fingerprint <c>v1:&lt;hex&gt;</c>, both filled or both empty. New empty columns: no row is rewritten. The unique index
/// <c>ix_question_submission_id</c> serves the look by number before a question is answered and the lookup
/// <c>GET /api/questions/by-submission/{id}</c>; it also stops a second question with the same number.
/// </summary>
public partial class QuestionSubmission : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "submission_fingerprint",
            schema: "atlas",
            table: "question",
            type: "text",
            nullable: true,
            comment: "Version and hash of the submitted text, v1:<hex>; set together with submission_id");

        migrationBuilder.AddColumn<Guid>(
            name: "submission_id",
            schema: "atlas",
            table: "question",
            type: "uuid",
            nullable: true,
            comment: "The Idempotency-Key the sky sent with the question; null when none was sent. A retry with the same number finds the answer");

        migrationBuilder.CreateIndex(
            name: "ix_question_submission_id",
            schema: "atlas",
            table: "question",
            column: "submission_id",
            unique: true);

        migrationBuilder.AddCheckConstraint(
            name: "ck_question_submission_pair",
            schema: "atlas",
            table: "question",
            sql: "(submission_id IS NULL) = (submission_fingerprint IS NULL)");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_question_submission_id",
            schema: "atlas",
            table: "question");

        migrationBuilder.DropCheckConstraint(
            name: "ck_question_submission_pair",
            schema: "atlas",
            table: "question");

        migrationBuilder.DropColumn(
            name: "submission_fingerprint",
            schema: "atlas",
            table: "question");

        migrationBuilder.DropColumn(
            name: "submission_id",
            schema: "atlas",
            table: "question");
    }
}
