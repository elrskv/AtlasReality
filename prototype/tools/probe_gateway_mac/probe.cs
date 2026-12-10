// Probe 028: ResolveIpNetEntry2 / GetIpNetEntry2 without admin. Throwaway code (article 27).
// Prints no MAC and no IP: MAC only as match/no match, addresses only as "gateway" / "silent".
using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;

[DllImport("iphlpapi.dll")] static extern int ResolveIpNetEntry2(ref Row row, IntPtr src);
[DllImport("iphlpapi.dll")] static extern int GetIpNetEntry2(ref Row row);

var (gw, ifIndex) = FindGateway();
Console.WriteLine($"admin: {new System.Security.Principal.WindowsPrincipal(System.Security.Principal.WindowsIdentity.GetCurrent()).IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator)}");

// 1. Resolve gateway, 10 times
Console.WriteLine("== 1. gateway resolve");
byte[]? refMac = null;
var times = new List<double>();
for (int i = 0; i < 10; i++)
{
    var r = Make(gw, ifIndex);
    var sw = Stopwatch.StartNew();
    int rc = ResolveIpNetEntry2(ref r, IntPtr.Zero);
    sw.Stop();
    times.Add(sw.Elapsed.TotalMilliseconds);
    var mac = Mac(r);
    refMac ??= rc == 0 ? mac : null;
    Console.WriteLine($"  #{i} rc={rc} ms={sw.Elapsed.TotalMilliseconds:F2} state={(State)r.State} len={r.Len} mac={(refMac != null && mac.SequenceEqual(refMac) ? "match" : "no match")}");
    Thread.Sleep(300);
}
Console.WriteLine($"  min/median/max ms: {times.Min():F2}/{times.OrderBy(x => x).ElementAt(times.Count / 2):F2}/{times.Max():F2}");

// 2. Silent address in the same subnet
Console.WriteLine("== 2. silent address");
var b = gw.GetAddressBytes();
foreach (var last in new byte[] { 254, 233 })
{
    var s = new byte[] { b[0], b[1], b[2], last };
    if (s.SequenceEqual(b)) continue;
    var pr = new Ping().Send(new IPAddress(s), 1000);
    var r = Make(new IPAddress(s), ifIndex);
    var sw = Stopwatch.StartNew();
    int rc = ResolveIpNetEntry2(ref r, IntPtr.Zero);
    sw.Stop();
    var r2 = Make(new IPAddress(s), ifIndex);
    int rcG = GetIpNetEntry2(ref r2);
    Console.WriteLine($"  silent .x (ping {pr.Status}): rc={rc} ms={sw.Elapsed.TotalMilliseconds:F0} state_after_resolve={(State)r.State} get_rc={rcG} get_state={(State)r2.State}");
}

// 3a. Side effect without traffic: every 5 s for 60 s, Get before / Resolve / Get after
Console.WriteLine("== 3a. entry before/after Resolve every 5 s (no other traffic from the probe)");
for (int i = 0; i < 12; i++)
{
    var a = Make(gw, ifIndex); int rcA = GetIpNetEntry2(ref a);
    var sw = Stopwatch.StartNew();
    var r = Make(gw, ifIndex); int rc = ResolveIpNetEntry2(ref r, IntPtr.Zero);
    sw.Stop();
    var c = Make(gw, ifIndex); int rcC = GetIpNetEntry2(ref c);
    Console.WriteLine($"  t={i * 5,2}s before: rc={rcA} {(State)a.State} reach={a.Reach} | resolve: rc={rc} {sw.Elapsed.TotalMilliseconds:F2}ms {(State)r.State} | after: rc={rcC} {(State)c.State} reach={c.Reach} | mac {(refMac != null && Mac(r).SequenceEqual(refMac) ? "match" : "no match")}");
    Thread.Sleep(5000);
}

// 3b. Traffic stall: ping gateway every 200 ms; baseline 20 s, then 60 s with Resolve every 5 s
Console.WriteLine("== 3b. ping gateway, baseline vs with Resolve every 5 s");
var baseline = PingRun(gw, 20, null);
Console.WriteLine($"  baseline: {baseline}");
var withCalls = PingRun(gw, 60, () => { var r = Make(gw, ifIndex); ResolveIpNetEntry2(ref r, IntPtr.Zero); });
Console.WriteLine($"  with Resolve/5s: {withCalls}");

// 4. Stale
Console.WriteLine("== 4. stale: see 3a states; entry of a silent host cannot be created safely without admin");

static string PingRun(IPAddress gw, int seconds, Action? every5)
{
    var rtts = new List<long>(); int lost = 0, sent = 0;
    var end = DateTime.UtcNow.AddSeconds(seconds); var next = DateTime.UtcNow.AddSeconds(2);
    using var p = new Ping();
    while (DateTime.UtcNow < end)
    {
        if (every5 != null && DateTime.UtcNow >= next) { every5(); next = DateTime.UtcNow.AddSeconds(5); }
        var rep = p.Send(gw, 1000); sent++;
        if (rep.Status == IPStatus.Success) rtts.Add(rep.RoundtripTime); else lost++;
        Thread.Sleep(200);
    }
    rtts.Sort();
    return $"sent={sent} lost={lost} rtt_ms median={rtts[rtts.Count / 2]} p95={rtts[(int)(rtts.Count * 0.95)]} max={rtts[^1]}";
}

static (IPAddress, int) FindGateway()
{
    foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
    {
        if (ni.OperationalStatus != OperationalStatus.Up) continue;
        var ip = ni.GetIPProperties();
        var g = ip.GatewayAddresses.FirstOrDefault(x => x.Address.AddressFamily == AddressFamily.InterNetwork && !x.Address.Equals(IPAddress.Any));
        if (g != null) return (g.Address, ip.GetIPv4Properties().Index);
    }
    throw new Exception("no gateway");
}

static Row Make(IPAddress ip, int ifIndex)
{
    var r = new Row { Family = 2, InterfaceIndex = (uint)ifIndex };
    var by = ip.GetAddressBytes();
    r.A0 = by[0]; r.A1 = by[1]; r.A2 = by[2]; r.A3 = by[3];
    return r;
}
static byte[] Mac(Row r)
{
    var m = new byte[6];
    m[0] = r.M0; m[1] = r.M1; m[2] = r.M2; m[3] = r.M3; m[4] = r.M4; m[5] = r.M5;
    return m;
}

enum State { Unreachable, Incomplete, Probe, Delay, Stale, Reachable, Permanent }

[StructLayout(LayoutKind.Explicit, Size = 88)]
struct Row
{
    [FieldOffset(0)] public ushort Family;
    [FieldOffset(4)] public byte A0;
    [FieldOffset(5)] public byte A1;
    [FieldOffset(6)] public byte A2;
    [FieldOffset(7)] public byte A3;
    [FieldOffset(28)] public uint InterfaceIndex;
    [FieldOffset(40)] public byte M0;
    [FieldOffset(41)] public byte M1;
    [FieldOffset(42)] public byte M2;
    [FieldOffset(43)] public byte M3;
    [FieldOffset(44)] public byte M4;
    [FieldOffset(45)] public byte M5;
    [FieldOffset(72)] public uint Len;
    [FieldOffset(76)] public uint State;
    [FieldOffset(80)] public byte Flags;
    [FieldOffset(84)] public uint Reach;
}
