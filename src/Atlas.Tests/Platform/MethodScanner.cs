using System.Text.RegularExpressions;

namespace Atlas.Tests.Platform;

/// <summary>A method, constructor, operator or accessor with a block body found in a source text.</summary>
/// <param name="Namespace">The namespace of the enclosing type.</param>
/// <param name="Type">The enclosing types, outermost first, joined with a dot.</param>
/// <param name="Name">The member name; an accessor is <c>Property.get</c>, an operator is <c>operator +</c>.</param>
/// <param name="ParameterCount">The number of parameters (zero for an accessor).</param>
/// <param name="Length">Lines of code strictly between the opening and the closing brace of the body.</param>
/// <param name="Line">The 1-based line of the opening brace.</param>
internal sealed record ScannedMethod(string Namespace, string Type, string Name, int ParameterCount, int Length, int Line);

/// <summary>
/// A small scanner for the method-length guard (backend standard, section 11b). It is not a C# parser: it masks comments, strings
/// and chars, follows the braces, and decides from the text before each opening brace what the block is. Only members of a type
/// with a block body are reported; expression-bodied members, lambdas, local functions and initializers are not reported, and
/// the lines of a local function or a lambda count toward the member that holds them.
/// </summary>
internal static class MethodScanner
{
    private enum Kind
    {
        Namespace,
        Type,
        Property,
        Method,
        Other,
    }

    private sealed record Scope(Kind Kind, string Name, int Open, int ParameterCount);

    private static readonly Regex TypeKeyword = new(@"\b(?:class|struct|interface|record|enum)\s+(?:(?:struct|class)\s+)?@?(\w+)");
    private static readonly Regex NamespaceName = new(@"\bnamespace\s+([\w.]+)");
    private static readonly Regex FileScopedNamespace = new(@"\bnamespace\s+([\w.]+)\s*;");
    private static readonly Regex OperatorName = new(@"\boperator\b\s*(.*)$", RegexOptions.Singleline);
    private static readonly Regex TrailingName = new(@"[\w@~]+\s*$");
    private static readonly string[] AccessorNames = ["get", "set", "init", "add", "remove"];

    /// <summary>Finds every member with a block body in the source text.</summary>
    public static IReadOnlyList<ScannedMethod> Scan(string source)
    {
        string masked = SourceMask.Apply(source);
        int[] codeLinesBefore = CodeLinePrefix(masked);
        Match fileScoped = FileScopedNamespace.Match(masked);
        string fileNamespace = fileScoped.Success ? fileScoped.Groups[1].Value : "";
        List<ScannedMethod> found = [];
        List<Scope> stack = [];
        int headerStart = 0;
        for (int i = 0; i < masked.Length; i++)
        {
            char c = masked[i];
            if (c == '{')
            {
                stack.Add(Classify(masked.Substring(headerStart, i - headerStart), stack, i));
                headerStart = i + 1;
            }
            else if (c == '}')
            {
                if (stack.Count > 0)
                {
                    Close(stack, i, masked, codeLinesBefore, fileNamespace, found);
                }

                headerStart = i + 1;
            }
            else if (c == ';')
            {
                headerStart = i + 1;
            }
        }

        return found;
    }

    private static void Close(
        List<Scope> stack, int close, string masked, int[] codeLinesBefore, string fileNamespace, List<ScannedMethod> found)
    {
        Scope scope = stack[^1];
        stack.RemoveAt(stack.Count - 1);
        if (scope.Kind != Kind.Method)
        {
            return;
        }

        int openLine = LineOf(masked, scope.Open);
        int closeLine = LineOf(masked, close);
        int length = closeLine > openLine + 1 ? codeLinesBefore[closeLine] - codeLinesBefore[openLine + 1] : 0;
        string ns = string.Join('.', stack.Where(s => s.Kind == Kind.Namespace).Select(s => s.Name).Prepend(fileNamespace)
            .Where(n => n.Length > 0));
        string type = string.Join('.', stack.Where(s => s.Kind == Kind.Type).Select(s => s.Name));
        found.Add(new ScannedMethod(ns, type, scope.Name, scope.ParameterCount, length, openLine + 1));
    }

    private static Scope Classify(string rawHeader, List<Scope> stack, int open)
    {
        Kind parent = stack.Count == 0 ? Kind.Namespace : stack[^1].Kind;
        string header = Collapse(StripBrackets(rawHeader));
        if (parent is Kind.Method or Kind.Other)
        {
            return new Scope(Kind.Other, "", open, 0);
        }

        if (parent == Kind.Property)
        {
            return ClassifyAccessor(header, stack[^1].Name, open);
        }

        Match type = TypeKeyword.Match(header);
        int paren = header.IndexOf('(');
        if (type.Success && (paren < 0 || type.Index < paren))
        {
            return new Scope(Kind.Type, type.Groups[1].Value, open, 0);
        }

        Match ns = NamespaceName.Match(header);
        if (parent == Kind.Namespace)
        {
            return new Scope(ns.Success ? Kind.Namespace : Kind.Other, ns.Success ? ns.Groups[1].Value : "", open, 0);
        }

        return ClassifyMember(header, open);
    }

    private static Scope ClassifyAccessor(string header, string property, int open)
    {
        string last = header.Split(' ', StringSplitOptions.RemoveEmptyEntries).LastOrDefault() ?? "";
        bool accessor = AccessorNames.Contains(last) && !header.Contains('(') && !header.Contains('=');
        return accessor ? new Scope(Kind.Method, $"{property}.{last}", open, 0) : new Scope(Kind.Other, "", open, 0);
    }

    // A member of a type: a method, a constructor or an operator (parentheses), an initializer (an "=" or "=>" outside
    // parentheses), or a property (nothing else).
    private static Scope ClassifyMember(string header, int open)
    {
        Match op = OperatorName.Match(header);
        int paren = ParameterListStart(header);
        if (op.Success && paren > op.Groups[1].Index)
        {
            return new Scope(Kind.Method, "operator " + header[op.Groups[1].Index..paren].Trim(), open,
                CountParameters(header, paren));
        }

        if (HasTopLevelAssignment(header))
        {
            return new Scope(Kind.Other, "", open, 0);
        }

        if (paren < 0)
        {
            Match name = TrailingName.Match(header);
            return new Scope(name.Success ? Kind.Property : Kind.Other, name.Value.Trim(), open, 0);
        }

        string before = StripTrailingGenerics(header[..paren].TrimEnd());
        Match method = TrailingName.Match(before);
        return method.Success
            ? new Scope(Kind.Method, method.Value.Trim(), open, CountParameters(header, paren))
            : new Scope(Kind.Other, "", open, 0);
    }

    // The "(" of the parameter list: the parenthesised group that ends the header once the "where" constraints and the
    // ": base(...)" or ": this(...)" initializer are cut off. Parentheses of a tuple type in the return type or in generic
    // arguments are not it. -1 when the header does not end with such a group (a property, for example).
    private static int ParameterListStart(string header)
    {
        string head = header[..CutOfTail(header)].TrimEnd();
        if (!head.EndsWith(')'))
        {
            return -1;
        }

        int depth = 0;
        for (int i = head.Length - 1; i >= 0; i--)
        {
            depth += head[i] == ')' ? 1 : head[i] == '(' ? -1 : 0;
            if (depth == 0)
            {
                return i;
            }
        }

        return -1;
    }

    // "where" as a whole word that follows the parameter list, with or without white space before it.
    private static bool IsWhereKeyword(string header, int i)
    {
        return i > 0
            && (header[i - 1] == ')' || char.IsWhiteSpace(header[i - 1]))
            && string.CompareOrdinal(header, i, "where", 0, 5) == 0
            && i + 5 < header.Length
            && char.IsWhiteSpace(header[i + 5]);
    }

    // Where the tail starts: the first top-level " where " or ":" (an initializer or a constraint), else the whole header.
    private static int CutOfTail(string header)
    {
        int depth = 0;
        for (int i = 0; i < header.Length; i++)
        {
            char c = header[i];
            depth += c is '(' or '[' ? 1 : c is ')' or ']' ? -1 : 0;
            if (c == ':' && i + 1 < header.Length && header[i + 1] == ':')
            {
                i++;
            }
            else if (depth == 0 && (c == ':' || IsWhereKeyword(header, i)))
            {
                return i;
            }
        }

        return header.Length;
    }

    private static bool HasTopLevelAssignment(string header)
    {
        int depth = 0;
        foreach (char c in header)
        {
            if (c is '(' or '[')
            {
                depth++;
            }
            else if (c is ')' or ']')
            {
                depth--;
            }
            else if (c == '=' && depth <= 0)
            {
                return true;
            }
        }

        return false;
    }

    private static int CountParameters(string header, int paren)
    {
        int depth = 0;
        int commas = 0;
        bool any = false;
        for (int i = paren + 1; i < header.Length; i++)
        {
            char c = header[i];
            if (depth == 0 && c == ')')
            {
                break;
            }

            if (c is '(' or '<' or '[' or '{')
            {
                depth++;
            }
            else if (c is ')' or '>' or ']' or '}')
            {
                depth = Math.Max(0, depth - 1);
            }
            else if (c == ',' && depth == 0)
            {
                commas++;
            }

            any |= !char.IsWhiteSpace(c);
        }

        return any ? commas + 1 : 0;
    }

    private static string StripTrailingGenerics(string text)
    {
        if (!text.EndsWith('>'))
        {
            return text;
        }

        int depth = 0;
        for (int i = text.Length - 1; i >= 0; i--)
        {
            depth += text[i] == '>' ? 1 : text[i] == '<' ? -1 : 0;
            if (depth == 0)
            {
                return text[..i].TrimEnd();
            }
        }

        return text;
    }

    // Attributes are removed so that the parentheses of "[Attr(1)]" are not taken for a parameter list.
    private static string StripBrackets(string text)
    {
        System.Text.StringBuilder result = new();
        int depth = 0;
        foreach (char c in text)
        {
            if (c == '[')
            {
                depth++;
            }
            else if (c == ']')
            {
                depth = Math.Max(0, depth - 1);
            }
            else if (depth == 0)
            {
                result.Append(c);
            }
        }

        return result.ToString();
    }

    private static string Collapse(string text) => Regex.Replace(text, @"\s+", " ").Trim();

    private static int LineOf(string text, int index)
    {
        int line = 0;
        for (int i = 0; i < index; i++)
        {
            line += text[i] == '\n' ? 1 : 0;
        }

        return line;
    }

    // Element n holds the number of code lines among the lines 0..n-1; a code line has something besides white space.
    private static int[] CodeLinePrefix(string masked)
    {
        string[] lines = masked.Split('\n');
        int[] prefix = new int[lines.Length + 1];
        for (int i = 0; i < lines.Length; i++)
        {
            prefix[i + 1] = prefix[i] + (lines[i].Trim().Length > 0 ? 1 : 0);
        }

        return prefix;
    }
}
