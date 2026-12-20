namespace Atlas.Tests.Platform;

/// <summary>Unit tests of the scanner behind the method-length guard, on small snippets with the tricky parts of C# text.</summary>
public sealed class MethodScannerTests
{
    private static ScannedMethod Single(string source)
    {
        IReadOnlyList<ScannedMethod> found = MethodScanner.Scan(source);
        Assert.Single(found);
        return found[0];
    }

    [Fact]
    public void Length_is_the_code_lines_strictly_between_the_braces()
    {
        const string source = """
            namespace N;

            public class C
            {
                public int M(int a, string b)
                {
                    int x = a;

                    // a comment-only line
                    return x;
                }
            }
            """;

        ScannedMethod method = Single(source);

        Assert.Equal("N", method.Namespace);
        Assert.Equal("C", method.Type);
        Assert.Equal("M", method.Name);
        Assert.Equal(2, method.ParameterCount);
        Assert.Equal(2, method.Length);
    }

    [Fact]
    public void Braces_in_a_raw_string_do_not_end_the_method()
    {
        string source = "class C\n{\n    string M()\n    {\n        return \"\"\"\n            { not code }\n            }}\n"
            + "            \"\"\";\n    }\n\n    int Next()\n    {\n        return 1;\n    }\n}\n";

        IReadOnlyList<ScannedMethod> found = MethodScanner.Scan(source);

        Assert.Equal(["M", "Next"], found.Select(m => m.Name));
        Assert.Equal([4, 1], found.Select(m => m.Length));
    }

    [Fact]
    public void Braces_in_comments_chars_and_other_strings_are_ignored()
    {
        const string source = """"
            class C
            {
                void M()
                {
                    // } closing brace in a line comment
                    /* { opening
                       brace in a block comment */
                    char open = '{';
                    char quote = '\'';
                    string plain = "a } \" {";
                    string verbatim = @"x { } ""{""";
                    string interpolated = $"{open} {{ and {plain["}"]}";
                }
            }
            """";

        Assert.Equal(5, Single(source).Length);
    }

    [Fact]
    public void Expression_bodied_members_and_initializers_are_not_reported()
    {
        const string source = """
            class C
            {
                int A() => 1;
                int B => new Dummy { X = 1 }.X;
                static readonly Dummy D = new() { X = 2 };
                System.Func<int> F = () => { return 3; };
            }
            """;

        Assert.Empty(MethodScanner.Scan(source));
    }

    [Fact]
    public void A_local_function_and_a_lambda_count_inside_the_parent_and_are_not_reported_themselves()
    {
        const string source = """
            class C
            {
                void M()
                {
                    int Local(int x)
                    {
                        return x + 1;
                    }

                    System.Action a = () => { Local(1); };
                    if (a != null)
                    {
                        a();
                    }
                }
            }
            """;

        ScannedMethod method = Single(source);

        Assert.Equal("M", method.Name);
        Assert.Equal(9, method.Length);
    }

    [Fact]
    public void Constructors_operators_and_accessors_are_reported_with_their_names()
    {
        const string source = """
            namespace N
            {
                public class Outer
                {
                    public class Inner
                    {
                        public Inner(int a)
                        {
                            Value = a;
                        }

                        public int Value
                        {
                            get
                            {
                                return 1;
                            }

                            private set
                            {
                                _ = value;
                            }
                        }

                        public static bool operator ==(Inner l, Inner r)
                        {
                            return true;
                        }
                    }
                }
            }
            """;

        IReadOnlyList<ScannedMethod> found = MethodScanner.Scan(source);

        Assert.Equal(["Inner", "Value.get", "Value.set", "operator =="], found.Select(m => m.Name));
        Assert.All(found, m => Assert.Equal("N", m.Namespace));
        Assert.All(found, m => Assert.Equal("Outer.Inner", m.Type));
        Assert.Equal([1, 1, 1, 1], found.Select(m => m.Length));
        Assert.Equal([1, 0, 0, 2], found.Select(m => m.ParameterCount));
    }

    [Fact]
    public void An_attribute_a_generic_method_and_a_default_value_do_not_confuse_the_name()
    {
        const string source = """
            class C
            {
                [Obsolete("x (y)")]
                public static System.Collections.Generic.Dictionary<string, int> Make<T>(T seed, int n = 5)
                    where T : class
                {
                    return null;
                }
            }
            """;

        ScannedMethod method = Single(source);

        Assert.Equal("Make", method.Name);
        Assert.Equal(2, method.ParameterCount);
        Assert.Equal(1, method.Length);
    }

    [Fact]
    public void A_tuple_in_the_return_type_or_in_generic_arguments_does_not_hide_the_method()
    {
        const string source = """
            class C
            {
                System.Collections.Generic.IReadOnlyList<(int Step, string Name)> Attach(int a, (int, int) b)
                {
                    return null;
                }

                (int A, int B) Pair()
                {
                    return (1, 2);
                }

                System.Collections.Generic.Dictionary<string, (int, System.Collections.Generic.List<(int, int)>)> Nested()
                {
                    return null;
                }

                (int, int) Value
                {
                    get
                    {
                        return (1, 2);
                    }
                }
            }
            """;

        IReadOnlyList<ScannedMethod> found = MethodScanner.Scan(source);

        Assert.Equal(["Attach", "Pair", "Nested", "Value.get"], found.Select(m => m.Name));
        Assert.Equal([2, 0, 0, 0], found.Select(m => m.ParameterCount));
    }

    [Fact]
    public void A_constructor_initializer_and_a_global_alias_do_not_confuse_the_parameter_list()
    {
        const string source = """
            class C(int x) : Base(x)
            {
                public C(int a, int b) : this(a)
                {
                    Init();
                }

                global::System.Collections.Generic.List<int> Make(int n)
                {
                    return null;
                }
            }
            """;

        IReadOnlyList<ScannedMethod> found = MethodScanner.Scan(source);

        Assert.Equal(["C", "Make"], found.Select(m => m.Name));
        Assert.Equal([2, 1], found.Select(m => m.ParameterCount));
    }

    [Fact]
    public void Slashes_in_an_interpolation_format_are_not_a_comment()
    {
        const string source = """
            class C
            {
                string M(System.DateTime date)
                {
                    string a = $"{date:yyyy//MM}";
                    return a;
                }

                int Next()
                {
                    return 1;
                }
            }
            """;

        IReadOnlyList<ScannedMethod> found = MethodScanner.Scan(source);

        Assert.Equal(["M", "Next"], found.Select(m => m.Name));
        Assert.Equal([2, 1], found.Select(m => m.Length));
    }

    [Fact]
    public void A_colon_of_a_parenthesised_ternary_or_a_scope_in_a_hole_does_not_start_the_format()
    {
        const string source = """"
            class C
            {
                string M(bool flag, int x)
                {
                    string a = $"{(flag ? "a" : "b")} {(flag ? 1 : 2) /* don't */} {global::System.Math.Abs(x) /* it's */:00}";
                    return a;
                }
            }
            """";

        Assert.Equal(2, Single(source).Length);
    }

    [Fact]
    public void A_null_coalescing_hole_with_slashes_in_its_format_does_not_hide_the_next_method()
    {
        const string source = """
            class C
            {
                string M(System.DateTime? date, System.DateTime fallback)
                {
                    string a = $"{date ?? fallback:yyyy//MM} {date?.Day ?? 0:00}";
                    return a;
                }

                int Next()
                {
                    return 1;
                }
            }
            """;

        IReadOnlyList<ScannedMethod> found = MethodScanner.Scan(source);

        Assert.Equal(["M", "Next"], found.Select(m => m.Name));
        Assert.Equal([2, 1], found.Select(m => m.Length));
    }

    [Fact]
    public void Where_right_after_the_parameter_list_is_a_constraint()
    {
        const string source = """
            class C
            {
                T Make<T>()where T : class
                {
                    return null;
                }
            }
            """;

        ScannedMethod method = Single(source);

        Assert.Equal("Make", method.Name);
        Assert.Equal(0, method.ParameterCount);
    }

    [Fact]
    public void A_comment_in_an_interpolation_hole_is_skipped()
    {
        const string source = """"
            class C
            {
                string M()
                {
                    string a = $"{1 /* don't round */}";
                    string b = $"{2 // it's a line comment
                        }";
                    return a + b;
                }
            }
            """";

        Assert.Equal(4, Single(source).Length);
    }
}
