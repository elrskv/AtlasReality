using System.Reflection;
using System.Xml.Linq;

namespace Atlas.Api.Platform;

/// <summary>
/// Reads the XML comments the build writes next to each assembly. The OpenAPI generator of Microsoft reads them itself, but skips
/// the internal endpoints of Atlas.Application, so the operation descriptions come through this (backend standard, section 11a).
/// </summary>
internal interface IXmlDocs
{
    /// <summary>
    /// Finds the comment of a type or of a method (the overload with the same name and number of parameters). Null when the assembly has
    /// no comments file and also when the member has no comment.
    /// </summary>
    /// <param name="member">A type, or a method of a type.</param>
    XElement? Find(MemberInfo member);

    /// <summary>
    /// The text of a comment element as Markdown: one paragraph per <c>para</c> (blank line between them), <c>paramref</c> becomes the
    /// parameter name, <c>c</c>, <c>see</c> and <c>seealso</c> become code spans. Null when there is no element or it is empty.
    /// </summary>
    /// <param name="element">A <c>summary</c>, <c>param</c> or <c>response</c> element.</param>
    string? Text(XElement? element);
}
