using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DriftKing.Data.Migrations
{
    /// <inheritdoc />
    public partial class GarageFitment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Fitment",
                schema: "driftking",
                table: "GarageCar",
                type: "jsonb",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Fitment",
                schema: "driftking",
                table: "GarageCar");
        }
    }
}
