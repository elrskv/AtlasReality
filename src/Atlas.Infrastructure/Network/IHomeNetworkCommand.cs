namespace Atlas.Infrastructure.Network;

/// <summary>The command <c>home-network remember</c>: remembers the router of the home network (spec B002, clarification 6).</summary>
public interface IHomeNetworkCommand
{
    /// <summary>Finds the one private address of the PC, asks its router for the MAC and writes the file of the router.</summary>
    /// <param name="output">Where the report goes: the adapter, the address and the MAC, or the reason it was refused.</param>
    /// <returns>
    /// 0 when the router is remembered, 1 when the command refused: the folder is outside <c>data</c> or a network setting is wrong
    /// (the message names the setting), there is no candidate, there are several, or the router is silent.
    /// </returns>
    int Run(TextWriter output);
}
