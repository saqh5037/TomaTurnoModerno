/**
 * Tests: graphemeToViseme + textToVisemeSequence (Phase 4 lip-sync).
 * Covers vowels, digraphs (ch/ll/rr), soft/hard c & g, accents, silent h,
 * and punctuation → silence.
 */

import {
  graphemeToViseme,
  textToVisemeSequence,
  VISEME_NAMES,
  OPEN_VOWELS,
} from "../components/queue-v2/avatar/visemeMap.js";

describe("graphemeToViseme — vowels", () => {
  test("a → viseme_aa", () => {
    expect(graphemeToViseme("a")).toBe("viseme_aa");
  });
  test("e → viseme_E", () => {
    expect(graphemeToViseme("e")).toBe("viseme_E");
  });
  test("i → viseme_I", () => {
    expect(graphemeToViseme("i")).toBe("viseme_I");
  });
  test("o → viseme_O", () => {
    expect(graphemeToViseme("o")).toBe("viseme_O");
  });
  test("u → viseme_U", () => {
    expect(graphemeToViseme("u")).toBe("viseme_U");
  });
  test("y behaves like /i/ → viseme_I", () => {
    expect(graphemeToViseme("y")).toBe("viseme_I");
  });
  test("uppercase A folds to viseme_aa", () => {
    expect(graphemeToViseme("A")).toBe("viseme_aa");
  });
});

describe("graphemeToViseme — accented vowels", () => {
  test("á → viseme_aa", () => {
    expect(graphemeToViseme("á")).toBe("viseme_aa");
  });
  test("é → viseme_E", () => {
    expect(graphemeToViseme("é")).toBe("viseme_E");
  });
  test("í → viseme_I", () => {
    expect(graphemeToViseme("í")).toBe("viseme_I");
  });
  test("ó → viseme_O", () => {
    expect(graphemeToViseme("ó")).toBe("viseme_O");
  });
  test("ú → viseme_U", () => {
    expect(graphemeToViseme("ú")).toBe("viseme_U");
  });
  test("ü → viseme_U", () => {
    expect(graphemeToViseme("ü")).toBe("viseme_U");
  });
});

describe("graphemeToViseme — bilabials / labiodentals", () => {
  test("p → viseme_PP", () => {
    expect(graphemeToViseme("p")).toBe("viseme_PP");
  });
  test("b → viseme_PP", () => {
    expect(graphemeToViseme("b")).toBe("viseme_PP");
  });
  test("m → viseme_PP", () => {
    expect(graphemeToViseme("m")).toBe("viseme_PP");
  });
  test("f → viseme_FF", () => {
    expect(graphemeToViseme("f")).toBe("viseme_FF");
  });
  test("v → viseme_FF", () => {
    expect(graphemeToViseme("v")).toBe("viseme_FF");
  });
});

describe("graphemeToViseme — dentals / laterals", () => {
  test("d → viseme_DD", () => {
    expect(graphemeToViseme("d")).toBe("viseme_DD");
  });
  test("t → viseme_DD", () => {
    expect(graphemeToViseme("t")).toBe("viseme_DD");
  });
  test("l (single, not before l) → viseme_DD", () => {
    expect(graphemeToViseme("l", "a", "a")).toBe("viseme_DD");
  });
});

describe("graphemeToViseme — soft vs hard c", () => {
  test("c + a → viseme_kk (hard)", () => {
    expect(graphemeToViseme("c", "a")).toBe("viseme_kk");
  });
  test("c + o → viseme_kk (hard)", () => {
    expect(graphemeToViseme("c", "o")).toBe("viseme_kk");
  });
  test("c + u → viseme_kk (hard)", () => {
    expect(graphemeToViseme("c", "u")).toBe("viseme_kk");
  });
  test("c + e → viseme_SS (soft/seseo)", () => {
    expect(graphemeToViseme("c", "e")).toBe("viseme_SS");
  });
  test("c + i → viseme_SS (soft/seseo)", () => {
    expect(graphemeToViseme("c", "i")).toBe("viseme_SS");
  });
});

describe("graphemeToViseme — g, q, k, j velars", () => {
  test("g + a → viseme_kk", () => {
    expect(graphemeToViseme("g", "a")).toBe("viseme_kk");
  });
  test("g + e → viseme_kk (velar fricative)", () => {
    expect(graphemeToViseme("g", "e")).toBe("viseme_kk");
  });
  test("q → viseme_kk", () => {
    expect(graphemeToViseme("q")).toBe("viseme_kk");
  });
  test("k → viseme_kk", () => {
    expect(graphemeToViseme("k")).toBe("viseme_kk");
  });
  test("j → viseme_kk (velar /x/)", () => {
    expect(graphemeToViseme("j")).toBe("viseme_kk");
  });
});

describe("graphemeToViseme — sibilants & nasals & rhotics", () => {
  test("s → viseme_SS", () => {
    expect(graphemeToViseme("s")).toBe("viseme_SS");
  });
  test("z → viseme_SS", () => {
    expect(graphemeToViseme("z")).toBe("viseme_SS");
  });
  test("x → viseme_SS", () => {
    expect(graphemeToViseme("x")).toBe("viseme_SS");
  });
  test("n → viseme_nn", () => {
    expect(graphemeToViseme("n")).toBe("viseme_nn");
  });
  test("ñ → viseme_nn", () => {
    expect(graphemeToViseme("ñ")).toBe("viseme_nn");
  });
  test("single r → viseme_RR", () => {
    expect(graphemeToViseme("r", "a", "a")).toBe("viseme_RR");
  });
});

describe("graphemeToViseme — digraphs", () => {
  test("ch: c before h → viseme_CH", () => {
    expect(graphemeToViseme("c", "h")).toBe("viseme_CH");
  });
  test("ch: h after c → null (consumed by leading c)", () => {
    expect(graphemeToViseme("h", "a", "c")).toBeNull();
  });
  test("ll: first l before l → viseme_I (palatal)", () => {
    expect(graphemeToViseme("l", "l")).toBe("viseme_I");
  });
  test("ll: second l after l → null (consumed)", () => {
    expect(graphemeToViseme("l", "a", "l")).toBeNull();
  });
  test("rr: first r before r → viseme_RR", () => {
    expect(graphemeToViseme("r", "r")).toBe("viseme_RR");
  });
  test("rr: second r after r → null (consumed)", () => {
    expect(graphemeToViseme("r", "a", "r")).toBeNull();
  });
});

describe("graphemeToViseme — silent h & w glide", () => {
  test("standalone h → null (silent)", () => {
    expect(graphemeToViseme("h", "a", " ")).toBeNull();
  });
  test("w → viseme_U", () => {
    expect(graphemeToViseme("w")).toBe("viseme_U");
  });
});

describe("graphemeToViseme — punctuation & whitespace → silence", () => {
  test("space → viseme_sil", () => {
    expect(graphemeToViseme(" ")).toBe("viseme_sil");
  });
  test("comma → viseme_sil", () => {
    expect(graphemeToViseme(",")).toBe("viseme_sil");
  });
  test("period → viseme_sil", () => {
    expect(graphemeToViseme(".")).toBe("viseme_sil");
  });
  test("digit → viseme_sil", () => {
    expect(graphemeToViseme("5")).toBe("viseme_sil");
  });
  test("empty string → viseme_sil", () => {
    expect(graphemeToViseme("")).toBe("viseme_sil");
  });
});

describe("textToVisemeSequence", () => {
  test("'hola' skips silent h, yields o-l-a shapes", () => {
    // h(skip) o(O) l(DD) a(aa)
    expect(textToVisemeSequence("hola")).toEqual([
      "viseme_O",
      "viseme_DD",
      "viseme_aa",
    ]);
  });

  test("'chico' digraph ch collapses to one CH", () => {
    // c+h → CH, h consumed, i → I, c+o → kk, o → O
    expect(textToVisemeSequence("chico")).toEqual([
      "viseme_CH",
      "viseme_I",
      "viseme_kk",
      "viseme_O",
    ]);
  });

  test("'llama' yields one I for ll then a-m-a", () => {
    // l+l → I, l consumed, a → aa, m → PP, a → aa
    expect(textToVisemeSequence("llama")).toEqual([
      "viseme_I",
      "viseme_aa",
      "viseme_PP",
      "viseme_aa",
    ]);
  });

  test("'perro' yields one RR for rr", () => {
    // p PP, e E, r+r RR, r consumed, o O
    expect(textToVisemeSequence("perro")).toEqual([
      "viseme_PP",
      "viseme_E",
      "viseme_RR",
      "viseme_O",
    ]);
  });

  test("collapses runs of silence", () => {
    const seq = textToVisemeSequence("a,  b");
    // a(aa) ,(sil) space(sil-collapsed) space(sil-collapsed) b(PP)
    expect(seq).toEqual(["viseme_aa", "viseme_sil", "viseme_PP"]);
  });

  test("empty text → empty sequence", () => {
    expect(textToVisemeSequence("")).toEqual([]);
  });
});

describe("exports sanity", () => {
  test("VISEME_NAMES has all 15 Oculus visemes", () => {
    expect(VISEME_NAMES).toHaveLength(15);
    expect(VISEME_NAMES).toContain("viseme_sil");
    expect(VISEME_NAMES).toContain("viseme_aa");
  });
  test("OPEN_VOWELS contains aa/E/O", () => {
    expect(OPEN_VOWELS.has("viseme_aa")).toBe(true);
    expect(OPEN_VOWELS.has("viseme_E")).toBe(true);
    expect(OPEN_VOWELS.has("viseme_O")).toBe(true);
    expect(OPEN_VOWELS.has("viseme_I")).toBe(false);
  });
});
