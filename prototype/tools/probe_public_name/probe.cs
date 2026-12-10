// Probe 026 (docs/probes/026-public-name-private-address.ru.md): does a public DNS name that points at the PC's home
// address open on the author's phone, and is the page a secure context with WebGPU once a public certificate is in place?
// One-off tool, not product code. It builds into its own .exe (AtlasPublicNameProbe.exe).
//
// Build (from the repository root):
//   dotnet build prototype/tools/probe_public_name/probe.cs -o data/probe_public_name/bin
// Part A, no certificate (plain http; the page shows isSecureContext = false, that is expected):
//   data\probe_public_name\bin\AtlasPublicNameProbe.exe check --address <home address>
//   data\probe_public_name\bin\AtlasPublicNameProbe.exe serve --address <home address>
//     -> http://<name>:5090/
// Part B, with a certificate issued for the name (PEM pair; never in git):
//   data\probe_public_name\bin\AtlasPublicNameProbe.exe serve --address <home address> --cert <fullchain.pem> --key <key.pem>
//     -> https://<name>:5090/
// The name is read from data\probe_public_name\name.txt (outside git, the author writes it there; it is never printed into
// a file inside the repository). --port <n>: another port (default 5090, the one the firewall rule already opens).
//
// check: resolves the name with the PC's resolver and prints whether every answer equals --address.
// serve: one page. It shows location.host, isSecureContext, whether navigator.gpu exists, the result of
// navigator.gpu.requestAdapter() (adapter or null or the error) and the user agent, and posts the same as JSON to /report.
// Every request and every report goes to data\probe_public_name\log-<time>.txt with the client address and the Host header,
// so the author does not have to retype what the phone shows.
#:sdk Microsoft.NET.Sdk.Web
#:property AssemblyName=AtlasPublicNameProbe
#:property PublishAot=false

using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using Microsoft.AspNetCore.Server.Kestrel.Core;

Console.OutputEncoding = Encoding.UTF8;
var dir = FindProbeFolder();
switch (args)
{
    case ["check", .. var rest]:
        return await Check(dir, rest);
    case ["serve", .. var rest]:
        return await Serve(dir, rest);
    default:
        Console.Error.WriteLine("usage: AtlasPublicNameProbe check --address <ip> | serve --address <ip> [--cert <pem> --key <pem>] [--port 5090]");
        return 2;
}

// data\probe_public_name at the repository root (the folder with .git), outside git.
static string FindProbeFolder()
{
    var d = new DirectoryInfo(AppContext.BaseDirectory);
    while (d is not null && !Directory.Exists(Path.Combine(d.FullName, ".git"))) d = d.Parent;
    if (d is null) throw new InvalidOperationException("repository root not found");
    var dir = Path.Combine(d.FullName, "data", "probe_public_name");
    Directory.CreateDirectory(dir);
    return dir;
}

static string? Opt(string[] rest, string name)
{
    var i = Array.IndexOf(rest, name);
    return i >= 0 && i + 1 < rest.Length ? rest[i + 1] : null;
}

static IPAddress? HomeAddress(string[] rest)
{
    if (!IPAddress.TryParse(Opt(rest, "--address") ?? "", out var a) || a.AddressFamily != AddressFamily.InterNetwork)
    {
        Console.Error.WriteLine("--address: the IPv4 home address of this PC");
        return null;
    }
    return a;
}

static string? ReadName(string dir)
{
    var path = Path.Combine(dir, "name.txt");
    var name = File.Exists(path) ? File.ReadAllText(path).Trim().TrimEnd('.') : "";
    if (name.Length == 0) { Console.Error.WriteLine($"no name: write it into {path}"); return null; }
    return name;
}

static async Task<int> Check(string dir, string[] rest)
{
    if (HomeAddress(rest) is not { } home || ReadName(dir) is not { } name) return 2;
    try
    {
        var answers = await Dns.GetHostAddressesAsync(name);
        foreach (var a in answers) Console.WriteLine($"{name} -> {a}{(a.Equals(home) ? "  (home address)" : "  (NOT the home address)")}");
        var ok = answers.Length > 0 && answers.All(a => a.Equals(home));
        Console.WriteLine(ok ? "Resolves to the home address: yes" : "Resolves to the home address: no");
        return ok ? 0 : 1;
    }
    catch (SocketException e)
    {
        Console.WriteLine($"{name}: does not resolve ({e.SocketErrorCode}). A router with DNS rebind protection drops answers with a private address.");
        return 1;
    }
}

static async Task<int> Serve(string dir, string[] rest)
{
    if (HomeAddress(rest) is not { } home || ReadName(dir) is not { } name) return 2;
    var port = int.Parse(Opt(rest, "--port") ?? "5090");
    var certPath = Opt(rest, "--cert");
    var keyPath = Opt(rest, "--key");
    if ((certPath is null) != (keyPath is null)) { Console.Error.WriteLine("--cert and --key go together"); return 2; }

    X509Certificate2? cert = null;
    if (certPath is not null)
    {
        // Schannel cannot use a key held only in memory: through PKCS#12, as in the product (B002, clarification 13).
        using var pem = X509Certificate2.CreateFromPemFile(certPath, keyPath);
        cert = X509CertificateLoader.LoadPkcs12(pem.Export(X509ContentType.Pkcs12), null);
    }
    var scheme = cert is null ? "http" : "https";

    var log = new ProbeLog(Path.Combine(dir, $"log-{DateTime.Now:yyyyMMdd-HHmmss}.txt"));
    log.Write($"listening on {scheme}://{home}:{port}/ and 127.0.0.1:{port}; page address {scheme}://<name>:{port}/");
    if (cert is not null)
        log.Write($"certificate {cert.Subject}, issuer {cert.Issuer}, valid to {cert.NotAfter:yyyy-MM-dd}, SHA-256 {Convert.ToHexString(cert.GetCertHash(System.Security.Cryptography.HashAlgorithmName.SHA256))}");

    var builder = WebApplication.CreateSlimBuilder();
    builder.Logging.ClearProviders();
    builder.WebHost.ConfigureKestrel(k =>
    {
        k.AddServerHeader = false;
        foreach (var address in IPAddress.IsLoopback(home) ? new[] { home } : new[] { home, IPAddress.Loopback })
            k.Listen(address, port, listen =>
            {
                listen.Protocols = HttpProtocols.Http1AndHttp2;
                if (cert is not null) listen.UseHttps(cert);
            });
    });
    var app = builder.Build();
    app.Use(async (http, next) =>
    {
        http.Response.Headers.CacheControl = "no-store";
        await next(http);
        log.Write($"{http.Connection.RemoteIpAddress} {http.Request.Method} {http.Request.Path} Host '{http.Request.Host}' -> {http.Response.StatusCode}");
    });
    app.MapGet("/", () => Results.Content(Page, "text/html; charset=utf-8"));
    app.MapPost("/report", async (HttpRequest request) =>
    {
        using var reader = new StreamReader(request.Body, Encoding.UTF8);
        var body = await reader.ReadToEndAsync();
        log.Write($"report from {request.HttpContext.Connection.RemoteIpAddress}: {(body.Length > 4000 ? body[..4000] : body)}");
        return Results.NoContent();
    });

    Console.WriteLine($"Open on the phone: {scheme}://<the name from name.txt>:{port}/   (Ctrl+C stops; log: {log.Path})");
    await app.RunAsync();
    log.Write("stopped");
    return 0;
}

partial class Program
{
    // The page answers the probe's three questions on screen and posts the same to /report.
    const string Page = """
        <!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width">
        <title>Проба 026</title>
        <body style="font:18px system-ui;margin:16px">
        <h1 style="font-size:22px">Проба 026</h1>
        <table id=t style="border-collapse:collapse"></table>
        <p id=s>Проверяю…</p>
        <script>
        const rows = [];
        const add = (k, v, ok) => {
          rows.push([k, String(v)]);
          const tr = document.createElement('tr');
          tr.innerHTML = '<td style="padding:4px 12px 4px 0">' + k + '</td><td style="padding:4px;font-weight:600;color:' +
            (ok === undefined ? 'inherit' : ok ? 'green' : 'crimson') + '"></td>';
          tr.lastChild.textContent = String(v);
          document.getElementById('t').appendChild(tr);
        };
        (async () => {
          add('Адрес', location.host);
          add('Защищённый контекст', window.isSecureContext ? 'да' : 'нет', window.isSecureContext);
          add('navigator.gpu', 'gpu' in navigator ? 'есть' : 'нет', 'gpu' in navigator);
          let adapter = 'не спрашивали';
          if ('gpu' in navigator) {
            try {
              const a = await navigator.gpu.requestAdapter();
              adapter = a ? 'есть' + (a.info ? ': ' + [a.info.vendor, a.info.architecture, a.info.description].filter(Boolean).join(' ') : '') : 'null';
              add('requestAdapter()', adapter, !!a);
            } catch (e) { adapter = 'ошибка: ' + e; add('requestAdapter()', adapter, false); }
          }
          add('Браузер', navigator.userAgent);
          const r = await fetch('/report', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.fromEntries(rows)) }).catch(e => null);
          document.getElementById('s').textContent = r && r.ok ? 'Отправлено на ПК. Можно закрывать.' : 'На ПК не отправилось — сфотографируйте экран.';
        })();
        </script>
        """;
}

sealed class ProbeLog(string path)
{
    public string Path { get; } = path;
    readonly Lock gate = new();
    public void Write(string line)
    {
        var text = $"{DateTime.Now:HH:mm:ss.fff} {line}";
        lock (gate) File.AppendAllText(Path, text + Environment.NewLine);
        Console.WriteLine(text);
    }
}
