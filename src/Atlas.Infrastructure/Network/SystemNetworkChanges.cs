using System.Net.NetworkInformation;

namespace Atlas.Infrastructure.Network;

/// <summary>The changes of the addresses of the PC as <c>NetworkChange.NetworkAddressChanged</c> reports them.</summary>
public sealed class SystemNetworkChanges : INetworkChanges
{
    /// <inheritdoc />
    public IDisposable Subscribe(Action onChange) => new Subscription(onChange);

    private sealed class Subscription : IDisposable
    {
        private readonly NetworkAddressChangedEventHandler _handler;

        public Subscription(Action onChange)
        {
            _handler = (_, _) => onChange();
            NetworkChange.NetworkAddressChanged += _handler;
        }

        public void Dispose() => NetworkChange.NetworkAddressChanged -= _handler;
    }
}
