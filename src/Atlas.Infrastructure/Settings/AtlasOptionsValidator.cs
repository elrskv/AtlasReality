using Microsoft.Extensions.Options;

namespace Atlas.Service.Platform.Settings;

[OptionsValidator]
internal sealed partial class AtlasOptionsValidator : IValidateOptions<AtlasOptions>;
