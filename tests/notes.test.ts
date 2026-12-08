import { describe, expect, it } from "vitest";
import { joinTodos, previewOf, splitTodos, todoMeta } from "../src/lib/notes";

describe("splitTodos", () => {
  it("separates prose from mixed to-do lines", () => {
    const body = "Intro\n\n- [x] Done one\nMiddle\n- [ ] Open one\n- [X] Capital done\n";
    expect(splitTodos(body)).toEqual({
      text: "Intro\n\nMiddle",
      todos: [
        { text: "Done one", done: true },
        { text: "Open one", done: false },
        { text: "Capital done", done: true },
      ],
    });
  });

  it("leaves look-alike lines as text", () => {
    const body = "-[ ]x\n* [ ] y\n- [ ]z\n- [] w";
    expect(splitTodos(body)).toEqual({ text: body, todos: [] });
  });
});

describe("joinTodos", () => {
  it("is just the text without to-dos", () => {
    expect(joinTodos("Hello", [])).toBe("Hello");
  });

  it("puts a blank line between text and to-dos", () => {
    expect(joinTodos("Hello", [{ text: "a", done: true }, { text: "b", done: false }])).toBe("Hello\n\n- [x] a\n- [ ] b");
    expect(joinTodos("", [{ text: "a", done: false }])).toBe("- [ ] a");
  });

  it("round-trips a joined body", () => {
    const body = "Hello\n\nMore\n\n- [x] a\n- [ ] b";
    const { text, todos } = splitTodos(body);
    expect(joinTodos(text, todos)).toBe(body);
  });
});

describe("todoMeta and previewOf", () => {
  it("counts done to-dos", () => {
    expect(todoMeta([])).toBe("");
    expect(todoMeta([{ text: "a", done: true }, { text: "b", done: false }, { text: "c", done: false }])).toBe("1 of 3 to-dos");
  });

  it("previews the first text line, skipping to-dos", () => {
    expect(previewOf("- [ ] a\n\nFirst line\nSecond")).toBe("First line");
    expect(previewOf("- [ ] only")).toBe("");
  });
});
