using System.Collections.Concurrent;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace Atlas.Api.Platform;

/// <inheritdoc />
internal sealed partial class XmlDocs(ILogger<XmlDocs> logger) : IXmlDocs
{
    // Marks the end of a paragraph while the text is assembled; whitespace is collapsed afterwards, per paragraph.
    private const char ParagraphBreak = '\u0001';

    // The "members" element of each assembly's comments file, read once (the Lazy makes the warning for a missing file appear once);
    // null when the file is not there.
    private readonly ConcurrentDictionary<Assembly, Lazy<XElement?>> files = new();

    /// <inheritdoc />
    public XElement? Find(MemberInfo member)
    {
        Type? type = member as Type ?? member.DeclaringType;
        // A generic parameter has no full name; a constructed generic type is documented under its definition.
        string? id = (type is { IsGenericType: true } ? type.GetGenericTypeDefinition() : type)?.FullName;
        if (type is null || id is null)
        {
            return null;
        }

        XElement? members = files.GetOrAdd(type.Assembly, a => new Lazy<XElement?>(() => Load(a))).Value;
        // Comment ids (T: and M: prefixes) are the full name with dots for nesting.
        id = id.Replace('+', '.');
        return members?.Elements("member").FirstOrDefault(m => Matches((string?)m.Attribute("name") ?? "", id, member));
    }

    /// <inheritdoc />
    public string? Text(XElement? element)
    {
        if (element is null)
        {
            return null;
        }

        var text = new StringBuilder();
        AppendChildren(text, element);
        // The comment is wrapped over several lines in the source; a paragraph is one line of text.
        IEnumerable<string> paragraphs = text.ToString().Split(ParagraphBreak)
            .Select(p => Whitespace().Replace(p, " ").Trim())
            .Where(p => p.Length > 0);
        string joined = string.Join("\n\n", paragraphs);
        return joined.Length == 0 ? null : joined;
    }

    // A type is found by its id; a method by its name and the number of its parameters (the id carries the parameter list; a generic
    // method has "``1" after the name, and the endpoints are not generic, but the match does not depend on it).
    private static bool Matches(string candidate, string typeId, MemberInfo member)
    {
        if (member is Type)
        {
            return candidate == $"T:{typeId}";
        }

        string prefix = $"M:{typeId}.{member.Name}";
        if (!candidate.StartsWith(prefix, StringComparison.Ordinal))
        {
            return false;
        }

        string rest = candidate[prefix.Length..];
        int open = rest.IndexOf('(', StringComparison.Ordinal);
        // After the name only the generic arity ("``1") may come before the parameter list; anything else is another method.
        bool sameName = open < 0 ? rest.Length == 0 : rest[..open].All(c => c == '`' || char.IsDigit(c));
        int expected = member is MethodBase method ? method.GetParameters().Length : 0;
        return sameName && ParameterCount(open < 0 ? "" : rest[(open + 1)..^1]) == expected;
    }

    // Parameters are separated by commas outside of braces: "System.Collections.Generic.IReadOnlyList{System.String},System.Int32".
    private static int ParameterCount(string list)
    {
        int depth = 0;
        int count = list.Length == 0 ? 0 : 1;
        foreach (char c in list)
        {
            depth += c switch { '{' or '(' or '[' => 1, '}' or ')' or ']' => -1, _ => 0 };
            count += c == ',' && depth == 0 ? 1 : 0;
        }

        return count;
    }

    private static void AppendChildren(StringBuilder text, XElement element)
    {
        foreach (XNode node in element.Nodes())
        {
            Append(text, node);
        }
    }

    private static void Append(StringBuilder text, XNode node)
    {
        switch (node)
        {
            // Value is the decoded text (an XCData is an XText too); ToString would escape it again.
            case XText t:
                text.Append(t.Value);
                break;
            case XElement { Name.LocalName: "paramref" or "typeparamref" } e:
                text.Append((string?)e.Attribute("name"));
                break;
            case XElement { Name.LocalName: "see" or "seealso" } e:
                text.Append('`').Append(ShortName(e)).Append('`');
                break;
            case XElement { Name.LocalName: "c" or "code" } e:
                text.Append('`');
                AppendChildren(text, e);
                text.Append('`');
                break;
            case XElement { Name.LocalName: "para" } e:
                text.Append(ParagraphBreak);
                AppendChildren(text, e);
                text.Append(ParagraphBreak);
                break;
            case XElement e:
                AppendChildren(text, e);
                break;
        }
    }

    // <see langword="null"/> is "null"; <see cref="T:Ns.Type.Member(System.Int32)"/> is "Member".
    private static string ShortName(XElement see)
    {
        if ((string?)see.Attribute("langword") is { } langword)
        {
            return langword;
        }

        string cref = (string?)see.Attribute("cref") ?? see.Value;
        int parameters = cref.IndexOf('(', StringComparison.Ordinal);
        string name = parameters < 0 ? cref : cref[..parameters];
        return name[(name.LastIndexOf('.') + 1)..].TrimStart('!');
    }

    private XElement? Load(Assembly assembly)
    {
        // The comments file lies next to the assembly: it is copied with it to the output of every project that references it.
        string path = Path.ChangeExtension(assembly.Location, ".xml");
        if (File.Exists(path))
        {
            return XDocument.Load(path).Root?.Element("members");
        }

        // Not silent: without the file the descriptions and examples are missing from the document, and the cause is here.
        LogMissingFile(path, assembly.GetName().Name);
        return null;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The comments file {Path} of {Assembly} is missing: OpenAPI texts are left out.")]
    private partial void LogMissingFile(string path, string? assembly);

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();
}
