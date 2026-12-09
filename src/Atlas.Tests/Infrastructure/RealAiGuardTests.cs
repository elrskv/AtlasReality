using Atlas.Application.Common.Ai;
using Atlas.Infrastructure.Ai;
using Microsoft.Extensions.DependencyInjection;

namespace Atlas.Tests.Infrastructure;

/// <summary>
/// Tests never reach the real AI, whatever the shell sets. Tests run one at a time, so the process variable is safe to change.
/// </summary>
public sealed class RealAiGuardTests
{
    private const string ModeVariable = "Atlas__Ai__Mode";

    [Fact]
    public void The_environment_cannot_turn_the_real_ai_on()
    {
        string? before = Environment.GetEnvironmentVariable(ModeVariable);
        Environment.SetEnvironmentVariable(ModeVariable, "Cli");
        try
        {
            using var factory = new AtlasFactory();

            Assert.IsType<ReplayGateway>(factory.Services.GetRequiredService<IAiGateway>());
        }
        finally
        {
            Environment.SetEnvironmentVariable(ModeVariable, before);
        }
    }

    [Fact]
    public void The_factory_refuses_cli_with_a_command_outside_the_temp_folder()
    {
        using var factory = new CliFactory();

        Exception failure = Assert.ThrowsAny<Exception>(() => factory.Services);

        Assert.Contains("real AI", failure.ToString(), StringComparison.Ordinal);
    }

    private sealed class CliFactory : AtlasFactory
    {
        protected override IReadOnlyDictionary<string, string?> Extra
        {
            get
            {
                return new Dictionary<string, string?>
                {
                    ["Atlas:Ai:Mode"] = "Cli",
                    ["Atlas:Ai:Command"] = @"C:\Program Files\claude\claude.exe",
                };
            }
        }
    }
}
