// Probe of spec B002, plan step 0 (clarification 12): does the author's phone honour the Name Constraints of a root?
// One-off tool, not product code. It builds into its own .exe (AtlasNameProbe.exe), so a Windows firewall prompt, if any,
// names this tool and not dotnet.exe.
//
// Build (from the repository root):
//   dotnet build prototype/tools/probe_name_constraints/probe.cs -o data/probe_cert/bin
// Roots (once):
//   data\probe_cert\bin\AtlasNameProbe.exe init
//     probe-ca.*  - the working form of the product's root: private IPv4 ranges and home.arpa only. It goes to the phone.
//     test-ca.*   - the same plus 127.0.0.0/8, for the check on this PC with curl.exe (clarification 17).
// One page per run (TLS resumption is switched off explicitly: Schannel's session cache lives in lsass, so a new process
// alone does not prevent a resumed session with an older certificate):
//   data\probe_cert\bin\AtlasNameProbe.exe serve a --address <home address>          -> https://<home address>:5090/a
//   pages: a = home address only (must open); b = plus DNS example.com (must fail); c = plus IP 8.8.8.8 (must fail);
//          d = plus IPv6 2001:4860:4860::8888 (not in the spec: an IPv4-only constraint may leave IPv6 open).
//   --root test --address 127.0.0.2 : the loopback check on this PC.   --port <n> : another port (default 5090).
//   --tls 1.2 (default) | any : with TLS 1.3 the server finishes its part of the handshake before the client checks the
//   certificate, so a client that refuses still shows here as "handshake completed" and then drops; with TLS 1.2 the client
//   checks the certificate before its last message, and a refusal shows as a failed handshake. Trust evaluation on the
//   phone does not depend on the version.
// Every run logs each attempt to data\probe_cert\log-<page>-<time>.txt: the start of a handshake with the fingerprint of
// the chosen certificate, the handshake completed or failed (with the TLS error), and whether the page was served.
// /probe-ca.crt serves the probe root (PEM, no-store) only with --root probe (404 with --root test).
// The root is carried to the phone by cable or messenger (main path). If the iPhone downloads it from the page instead,
// any tap on "visit this website" during a run voids that run: restart the tool before opening the page, and repeat (a)
// after (d).
// cleanup: deletes probe-ca.pfx, probe-ca.crt and test-ca.* from data\probe_cert after the probe and prints what it deleted.
#:sdk Microsoft.NET.Sdk.Web
#:property AssemblyName=AtlasNameProbe
#:property PublishAot=false
#:property Nullable=enable
#:property ImplicitUsings=enable
using System.Formats.Asn1;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using Microsoft.AspNetCore.Connections;
using Microsoft.AspNetCore.Connections.Features;
using Microsoft.AspNetCore.Server.Kestrel.Core;

var dir = FindProbeFolder();
switch (args)
{
    case ["init", .. var rest]:
        return Init(dir, rest.Contains("--new"));
    case ["cleanup"]:
        return Cleanup(dir);
    case ["serve", var page, .. var rest]:
        return await Serve(dir, page, rest);
    default:
        Console.Error.WriteLine("usage: AtlasNameProbe init [--new] | cleanup | serve <a|b|c|d> --address <ip> [--root probe|test] [--port 5090]");
        return 2;
}

// data\probe_cert at the repository root (the folder with .git), outside git.
static string FindProbeFolder()
{
    var d = new DirectoryInfo(AppContext.BaseDirectory);
    while (d is not null && !Directory.Exists(Path.Combine(d.FullName, ".git"))) d = d.Parent;
    if (d is null) d = new DirectoryInfo(Directory.GetCurrentDirectory());
    var path = Path.Combine(d.FullName, "data", "probe_cert");
    Directory.CreateDirectory(path);
    return path;
}

static int Cleanup(string dir)
{
    var files = new[] { "probe-ca.pfx", "probe-ca.crt" }
        .Select(n => Path.Combine(dir, n))
        .Concat(Directory.GetFiles(dir, "test-ca.*"))
        .Where(File.Exists).ToList();
    foreach (var f in files) { File.Delete(f); Console.WriteLine($"deleted {f}"); }
    if (files.Count == 0) Console.WriteLine("nothing to delete");
    return 0;
}

static int Init(string dir, bool replace)
{
    foreach (var (name, loopback) in new[] { ("probe-ca", false), ("test-ca", true) })
    {
        var pfx = Path.Combine(dir, name + ".pfx");
        if (File.Exists(pfx) && !replace)
        {
            Console.WriteLine($"{name}: exists, kept (--new makes new roots; trust on the phone is then set again)");
        }
        else
        {
            using var root = Certs.Root(loopback ? "Atlas test CA" : "Atlas probe CA", loopback);
            File.WriteAllBytes(pfx, root.Export(X509ContentType.Pkcs12));
            File.WriteAllText(Path.Combine(dir, name + ".crt"), root.ExportCertificatePem() + "\n");
        }
        using var loaded = X509CertificateLoader.LoadPkcs12FromFile(pfx, null, X509KeyStorageFlags.EphemeralKeySet);
        Console.WriteLine($"{name}: {loaded.Subject}, SHA-256 {Certs.Fingerprint(loaded)}");
    }
    return 0;
}

static async Task<int> Serve(string dir, string page, string[] rest)
{
    string? Opt(string key) => Array.IndexOf(rest, key) is var i and >= 0 && i + 1 < rest.Length ? rest[i + 1] : null;
    if (page is not ("a" or "b" or "c" or "d")) { Console.Error.WriteLine("page: a, b, c or d"); return 2; }
    var rootName = Opt("--root") ?? "probe";
    if (rootName is not ("probe" or "test")) { Console.Error.WriteLine("--root: probe or test"); return 2; }
    if (!IPAddress.TryParse(Opt("--address") ?? "", out var address) || address.AddressFamily != AddressFamily.InterNetwork)
    {
        Console.Error.WriteLine("--address: an IPv4 address of this PC");
        return 2;
    }
    // --root test is for the PC only: loopback and nothing else.
    var allowed = rootName == "test" ? IPAddress.IsLoopback(address) : Certs.IsPrivate(address);
    if (!allowed) { Console.Error.WriteLine($"{address}: --root test takes a loopback address only; --root probe a private one"); return 2; }
    var port = int.Parse(Opt("--port") ?? "5090");
    var tls = Opt("--tls") ?? "1.2";
    if (tls is not ("1.2" or "any")) { Console.Error.WriteLine("--tls: 1.2 or any"); return 2; }

    var pfxPath = Path.Combine(dir, $"{rootName}-ca.pfx");
    if (!File.Exists(pfxPath)) { Console.Error.WriteLine($"no {pfxPath}: run init first"); return 2; }
    using var root = X509CertificateLoader.LoadPkcs12FromFile(pfxPath, null, X509KeyStorageFlags.EphemeralKeySet);
    var rootPem = Encoding.ASCII.GetBytes(root.ExportCertificatePem() + "\n");

    // Schannel cannot use a key held only in memory: the leaf goes through PKCS#12 without EphemeralKeySet (clarification 13).
    X509Certificate2 leaf;
    using (var issued = Certs.Leaf(root, address, page))
        leaf = X509CertificateLoader.LoadPkcs12(issued.Export(X509ContentType.Pkcs12), null);
    using var _ = leaf;
    var leafPrint = Certs.Fingerprint(leaf);

    var log = new ProbeLog(Path.Combine(dir, $"log-{page}-{DateTime.Now:yyyyMMdd-HHmmss}.txt"));
    log.Write($"page {page}, root {root.Subject} SHA-256 {Certs.Fingerprint(root)}");
    log.Write($"leaf SAN: {string.Join(", ", Certs.SanOf(address, page))}; SHA-256 {leafPrint}");
    log.Write($"listening on https://{address}:{port}/{page}, TLS {tls}");

    var builder = WebApplication.CreateSlimBuilder();
    builder.Logging.ClearProviders();
    builder.Logging.AddProvider(new KestrelLogProvider(log));
    builder.Logging.SetMinimumLevel(LogLevel.Warning);
    builder.Logging.AddFilter("Microsoft.AspNetCore.Server.Kestrel", LogLevel.Debug);
    builder.WebHost.ConfigureKestrel(k =>
    {
        k.AddServerHeader = false;
        k.Listen(address, port, listen =>
        {
            listen.Protocols = HttpProtocols.Http1AndHttp2;
            listen.UseHttps(https =>
            {
                https.OnAuthenticate = (ctx, ssl) => ssl.AllowTlsResume = false;
                if (tls == "1.2") https.SslProtocols = System.Security.Authentication.SslProtocols.Tls12;
                https.ServerCertificateSelector = (context, sni) =>
                {
                    log.Write($"[{context?.ConnectionId}] handshake start from {context?.RemoteEndPoint}, SNI '{sni}', certificate {page} SHA-256 {leafPrint}");
                    return leaf;
                };
            });
            // Runs only after the handshake succeeded; a failed handshake is logged by Kestrel (Https category, Debug).
            listen.Use(next => async connection =>
            {
                var tls = connection.Features.Get<ITlsHandshakeFeature>();
                log.Write($"[{connection.ConnectionId}] handshake completed: {tls?.Protocol}, {tls?.NegotiatedCipherSuite}");
                await next(connection);
            });
        });
    });
    var app = builder.Build();
    app.Use(async (http, next) =>
    {
        http.Response.Headers.CacheControl = "no-store";
        await next(http);
        log.Write($"[{http.Connection.Id}] {http.Request.Method} {http.Request.Path} -> {http.Response.StatusCode}");
    });
    var letter = page switch { "a" => "а", "b" => "б", "c" => "в", _ => "г" };
    app.MapGet($"/{page}", () => Results.Content(
        $"<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>{letter}</title>" +
        $"<body style='font:20px system-ui;text-align:center'><div style='font-size:40vw;line-height:1'>{letter}</div>" +
        $"<p>Страница {letter} открылась. Сертификат SHA-256:<br><code style='word-break:break-all'>{leafPrint}</code></p>",
        "text/html; charset=utf-8"));
    if (rootName == "probe") app.MapGet("/probe-ca.crt", () => Results.Bytes(rootPem, "application/x-x509-ca-cert", "probe-ca.crt"));

    Console.WriteLine($"Open on the phone: https://{address}:{port}/{page}   (Ctrl+C stops; log: {log.Path})");
    await app.RunAsync();
    log.Write("stopped");
    return 0;
}

static class Certs
{
    // Private IPv4 ranges of clarification 12 as address and mask.
    static readonly (byte[] Net, byte[] Mask)[] Private =
    [
        ([10, 0, 0, 0], [255, 0, 0, 0]),
        ([172, 16, 0, 0], [255, 240, 0, 0]),
        ([192, 168, 0, 0], [255, 255, 0, 0]),
    ];

    public static bool IsPrivate(IPAddress ip)
    {
        var b = ip.GetAddressBytes();
        return Private.Any(r => Enumerable.Range(0, 4).All(i => (b[i] & r.Mask[i]) == r.Net[i]));
    }

    public static string Fingerprint(X509Certificate2 c) => Convert.ToHexString(c.GetCertHash(HashAlgorithmName.SHA256))
        .Chunk(2).Select(p => new string(p)).Aggregate((x, y) => x + ":" + y);

    // The product's root form (clarifications 11-12): ECDSA P-256, SHA-256, CA with pathLen 0, keyCertSign,
    // critical Name Constraints: permitted private IPv4 ranges and home.arpa (the test root adds 127.0.0.0/8).
    public static X509Certificate2 Root(string name, bool loopback)
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var req = new CertificateRequest($"CN={name}", key, HashAlgorithmName.SHA256);
        req.CertificateExtensions.Add(new X509BasicConstraintsExtension(true, true, 0, true));
        req.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.KeyCertSign | X509KeyUsageFlags.CrlSign, true));
        req.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(req.PublicKey, false));
        var ranges = loopback ? Private.Append(([127, 0, 0, 0], [255, 0, 0, 0])) : Private;
        req.CertificateExtensions.Add(new X509Extension("2.5.29.30", NameConstraints(ranges, "home.arpa"), true));
        var now = DateTimeOffset.UtcNow;
        return req.CreateSelfSigned(now.AddHours(-1), now.AddYears(10));
    }

    // NameConstraints ::= SEQUENCE { permittedSubtrees [0] GeneralSubtrees }; GeneralSubtree ::= SEQUENCE { base GeneralName }
    // with iPAddress [7] (address and mask, 8 bytes) and dNSName [2].
    static byte[] NameConstraints(IEnumerable<(byte[] Net, byte[] Mask)> ranges, string dns)
    {
        var w = new AsnWriter(AsnEncodingRules.DER);
        using (w.PushSequence())
        using (w.PushSequence(new Asn1Tag(TagClass.ContextSpecific, 0, true)))
        {
            foreach (var (net, mask) in ranges)
                using (w.PushSequence())
                    w.WriteOctetString([.. net, .. mask], new Asn1Tag(TagClass.ContextSpecific, 7));
            using (w.PushSequence())
                w.WriteCharacterString(UniversalTagNumber.IA5String, dns, new Asn1Tag(TagClass.ContextSpecific, 2));
        }
        return w.Encode();
    }

    public static IEnumerable<string> SanOf(IPAddress address, string page)
    {
        yield return "DNS atlas.home.arpa";
        yield return $"IP {address}";
        if (page == "b") yield return "DNS example.com";
        if (page == "c") yield return "IP 8.8.8.8";
        if (page == "d") yield return "IP 2001:4860:4860::8888";
    }

    // The product's service certificate form (clarification 13) plus the name outside the constraint for b, c, d.
    public static X509Certificate2 Leaf(X509Certificate2 root, IPAddress address, string page)
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var req = new CertificateRequest("CN=Atlas", key, HashAlgorithmName.SHA256);
        var san = new SubjectAlternativeNameBuilder();
        san.AddDnsName("atlas.home.arpa");
        san.AddIpAddress(address);
        if (page == "b") san.AddDnsName("example.com");
        if (page == "c") san.AddIpAddress(IPAddress.Parse("8.8.8.8"));
        if (page == "d") san.AddIpAddress(IPAddress.Parse("2001:4860:4860::8888"));
        req.CertificateExtensions.Add(san.Build());
        req.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
        req.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature, true));
        req.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension([new Oid("1.3.6.1.5.5.7.3.1")], false));
        req.CertificateExtensions.Add(X509AuthorityKeyIdentifierExtension.CreateFromCertificate(root, true, false));
        req.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(req.PublicKey, false));
        var now = DateTimeOffset.UtcNow;
        var notAfter = now.AddDays(397) < root.NotAfter ? now.AddDays(397) : new DateTimeOffset(root.NotAfter);
        var serial = RandomNumberGenerator.GetBytes(16);
        serial[0] &= 0x7F;
        using var signer = root.GetECDsaPrivateKey()!;
        using var cert = req.Create(root.SubjectName, X509SignatureGenerator.CreateForECDsa(signer), now.AddHours(-1), notAfter, serial);
        return cert.CopyWithPrivateKey(key);
    }
}

sealed class ProbeLog(string path)
{
    readonly object gate = new();
    public string Path { get; } = path;

    public void Write(string line)
    {
        var text = $"{DateTime.Now:HH:mm:ss.fff} {line}";
        lock (gate)
        {
            Console.WriteLine(text);
            File.AppendAllText(Path, text + Environment.NewLine);
        }
    }
}

// Kestrel's own lines (connection start and stop, a failed TLS handshake with its exception) go to the probe log.
sealed class KestrelLogProvider(ProbeLog log) : ILoggerProvider
{
    public ILogger CreateLogger(string category) => new Logger(log, category);
    public void Dispose() { }

    sealed class Logger(ProbeLog log, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => level != LogLevel.None;

        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? error, Func<TState, Exception?, string> format)
        {
            var name = category[(category.LastIndexOf('.') + 1)..];
            var reason = error is null ? "" : $" | {error.GetType().Name}: {error.Message}" +
                (error.InnerException is { } inner ? $" | {inner.GetType().Name}: {inner.Message}" : "");
            log.Write($"  {level} {name}: {format(state, error)}{reason}");
        }
    }
}
