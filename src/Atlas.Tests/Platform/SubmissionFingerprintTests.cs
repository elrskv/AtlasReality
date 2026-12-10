using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Atlas.Application.Features.Questions;
using Atlas.Application.Features.Questions.Submissions;

namespace Atlas.Tests.Platform;

/// <summary>
/// The fingerprint of a submission and the keys of the locks of new names (spec B001 1.3.1, clarifications 17 and 24; ADR 0010,
/// addendum 3):
/// pure functions, no database.
/// </summary>
public sealed class SubmissionFingerprintTests
{
    [Fact]
    public void The_fingerprint_is_the_version_and_64_lower_case_hexadecimal_characters_of_the_hash_of_the_form()
    {
        string fingerprint = SubmissionFingerprint.Of(SubmissionForm.Own("почему"));

        Assert.Matches("^v1:[0-9a-f]{64}$", fingerprint);
        // The hash is taken of the form without the version prefix: the version lives only in the stored text.
        string expected = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("own:почему"))).ToLowerInvariant();
        Assert.Equal("v1:" + expected, fingerprint);
    }

    [Fact]
    public void A_next_question_is_hashed_as_its_question_and_its_number()
    {
        string expected = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("next:12:3"))).ToLowerInvariant();

        Assert.Equal("v1:" + expected, SubmissionFingerprint.Of(SubmissionForm.Next(12, 3)));
    }

    [Fact]
    public void The_numbers_of_a_next_question_are_written_with_the_invariant_culture()
    {
        CultureInfo before = CultureInfo.CurrentCulture;
        try
        {
            // A culture with its own digits and sign must not change the form.
            CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("ar-SA");
            Assert.Equal(SubmissionFingerprint.Of(SubmissionForm.Next(1234, 2)), InvariantFingerprint(1234, 2));
        }
        finally
        {
            CultureInfo.CurrentCulture = before;
        }
    }

    [Fact]
    public void An_own_question_and_a_next_question_are_never_the_same_submission()
    {
        Assert.NotEqual(SubmissionFingerprint.Of(SubmissionForm.Own("next:1:1")), SubmissionFingerprint.Of(SubmissionForm.Next(1, 1)));
        Assert.NotEqual(SubmissionFingerprint.Of(SubmissionForm.Next(1, 2)), SubmissionFingerprint.Of(SubmissionForm.Next(2, 1)));
    }

    [Theory]
    [InlineData("почему небо голубое?", "  почему   небо\tголубое?\r\n")]
    [InlineData("почему небо голубое?", "почему\u00A0небо\u2003голубое?")]
    [InlineData("почему небо голубое?", "почему\u2028небо\u2029голубое?")]
    [InlineData("a b", "a\u0001b")]
    [InlineData("a b", "a\u0000\u001Fb")]
    public void White_space_becomes_one_space_and_the_ends_are_trimmed(string a, string b) => Assert.Equal(Fp(a), Fp(b));

    [Theory]
    [InlineData("почему", "по\u200Bчему")]
    [InlineData("почему", "п\u200Cо\u200Dчему")]
    [InlineData("почему", "\uFEFFпочему")]
    [InlineData("почему", "по\u00ADчему")]
    [InlineData("почему", "по\u2060чему\u200B")]
    public void Format_characters_are_removed_also_inside_a_word(string a, string b) => Assert.Equal(Fp(a), Fp(b));

    [Fact]
    public void A_format_character_between_a_letter_and_its_combining_mark_does_not_keep_the_text_from_composing()
    {
        // е + zero-width joiner + a diaeresis: with the joiner gone it composes into ё, so it is the same text as ё.
        Assert.Equal(Fp("ё"), Fp("е‍̈"));
        Assert.Equal(Fp("почему ёж"), Fp("почему е​̈ж"));
    }

    [Fact]
    public void A_text_in_nfc_and_in_nfd_is_one_submission()
    {
        string nfc = "й ё é".Normalize(NormalizationForm.FormC);
        string nfd = nfc.Normalize(NormalizationForm.FormD);

        Assert.NotEqual(nfc, nfd);
        Assert.Equal(SubmissionFingerprint.Of(SubmissionForm.Own(nfc)), SubmissionFingerprint.Of(SubmissionForm.Own(nfd)));
    }

    [Fact]
    public void A_lone_surrogate_becomes_the_replacement_character_and_does_not_fail()
    {
        string replaced = SubmissionFingerprint.Of(SubmissionForm.Own("a�b"));

        Assert.Equal(replaced, SubmissionFingerprint.Of(SubmissionForm.Own("a\uD800b")));
        Assert.Equal(replaced, SubmissionFingerprint.Of(SubmissionForm.Own("a\uDC00b")));
        // A pair is not lone: it stays what it is.
        Assert.NotEqual(replaced, SubmissionFingerprint.Of(SubmissionForm.Own("a😀b")));
        Assert.Equal(SubmissionFingerprint.Of(SubmissionForm.Own("a😀b")), SubmissionFingerprint.Of(SubmissionForm.Own("a😀b ")));
    }

    [Fact]
    public void Words_that_differ_are_other_submissions_and_the_length_is_never_cut()
    {
        string longText = new('я', 5000);

        Assert.NotEqual(SubmissionFingerprint.Of(SubmissionForm.Own("почему")), SubmissionFingerprint.Of(SubmissionForm.Own("поему")));
        // The limit of a question is 1000 characters: the part past it still tells two submissions apart.
        Assert.NotEqual(SubmissionFingerprint.Of(SubmissionForm.Own(longText + "а")),
            SubmissionFingerprint.Of(SubmissionForm.Own(longText + "б")));
        Assert.NotEqual(SubmissionFingerprint.Of(SubmissionForm.Own("")), SubmissionFingerprint.Of(SubmissionForm.Own("x")));
    }

    [Fact]
    public void A_stored_fingerprint_is_compared_by_the_version_it_carries()
    {
        var form = SubmissionForm.Own("почему");
        string stored = SubmissionFingerprint.Of(form);
        string hex = stored[3..];

        Assert.True(SubmissionFingerprint.Matches(stored, form));
        Assert.True(SubmissionFingerprint.Matches(stored, SubmissionForm.Own("  по\u200Bчему ")));
        Assert.False(SubmissionFingerprint.Matches(stored, SubmissionForm.Own("другое")));
        Assert.False(SubmissionFingerprint.Matches(stored, SubmissionForm.Next(1, 1)));
        // A version this code does not know is never the same question, and neither is nothing at all.
        Assert.False(SubmissionFingerprint.Matches("v2:" + hex, form));
        Assert.False(SubmissionFingerprint.Matches(hex, form));
        Assert.False(SubmissionFingerprint.Matches("", form));
        Assert.False(SubmissionFingerprint.Matches(null, form));
    }

    [Fact]
    public void The_keys_of_the_locks_of_names_are_ascending_without_repeats_whatever_the_order_of_the_names()
    {
        string[] names = ["квантовая пена", "пена", "эфир", "пена", "дзета", "ёж"];

        IReadOnlyList<int> keys = NameLockKeys.Of(names);
        IReadOnlyList<int> reversed = NameLockKeys.Of(names.AsEnumerable().Reverse());

        Assert.Equal(keys.Order(), keys);
        Assert.Equal(keys.Distinct().Count(), keys.Count);
        Assert.Equal(5, keys.Count);
        Assert.Equal(keys, reversed);
    }

    [Fact]
    public void The_key_of_a_name_is_the_first_four_bytes_of_the_hash_of_its_normal_form()
    {
        byte[] hash = SHA256.HashData(Encoding.UTF8.GetBytes("квантовая пена"));

        Assert.Equal(BinaryPrimitives.ReadInt32BigEndian(hash), NameLockKeys.KeyOf("квантовая пена"));
        Assert.Equal(4, NameLockKeys.Kind);
        Assert.Empty(NameLockKeys.Of([]));
    }

    private static string Fp(string text) => SubmissionFingerprint.Of(SubmissionForm.Own(text));

    private static string InvariantFingerprint(int id, int n)
    {
        string form = string.Create(CultureInfo.InvariantCulture, $"next:{id}:{n}");
        return "v1:" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(form))).ToLowerInvariant();
    }
}
