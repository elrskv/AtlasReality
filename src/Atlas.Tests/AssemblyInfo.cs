using Atlas.Service.Tests.Infrastructure;

// One database for the run. Tests go one at a time (xunit.runner.json), so the clean-up of one never meets the rows of another.
[assembly: AssemblyFixture(typeof(TestDatabase))]
