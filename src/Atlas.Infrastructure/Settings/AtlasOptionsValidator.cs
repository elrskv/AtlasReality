using Microsoft.Extensions.Options;

namespace Atlas.Infrastructure.Settings;

[OptionsValidator]
internal sealed partial class AtlasOptionsValidator : IValidateOptions<AtlasOptions>;
