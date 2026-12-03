"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { tokenize, tokenScopes } = require("./helpers");

test("typed layout tokens use language-specific scopes", async () => {
    const tokens = await tokenize("layout Entry: key:i64, value:i64");
    assert.match(tokenScopes(tokens, "layout"), /keyword\.control\.layout\.rza/);
    assert.match(tokenScopes(tokens, "Entry"), /entity\.name\.type\.layout\.rza/);
    assert.match(tokenScopes(tokens, "key"), /variable\.other\.property\.rza/);
    assert.match(tokenScopes(tokens, "i64"), /support\.type\.primitive\.rza/);
});

test("current instruction keywords are recognized", async () => {
    const tokens = await tokenize("await completed");
    assert.match(tokenScopes(tokens, "await"), /keyword\.control\.flow\.rza/);
    assert.doesNotMatch(tokenScopes(tokens, "completed"), /variable\.parameter\.register\.rza/);
    const store = await tokenize("storeb [entries_m + index].value, answer");
    assert.match(tokenScopes(store, "storeb"), /keyword\.control\.ownership\.rza/);
    assert.match(tokenScopes(store, "value"), /variable\.other\.property\.rza/);
    const view = await tokenize("view payload_m, input_m, offset, length");
    assert.match(tokenScopes(view, "view"), /keyword\.control\.ownership\.rza/);
    const compare = await tokenize("slt result, left, right");
    assert.match(tokenScopes(compare, "slt"), /keyword\.other\.alu\.rza/);
    const shift = await tokenize("ushr result, current, 1");
    assert.match(tokenScopes(shift, "ushr"), /keyword\.other\.alu\.rza/);
    const checked = await tokenize("cadd result, current, 1");
    assert.match(tokenScopes(checked, "cadd"), /keyword\.other\.alu\.rza/);
    const crc = await tokenize("crc32c next, state, word");
    assert.match(tokenScopes(crc, "crc32c"), /keyword\.other\.alu\.rza/);
});

test("array counts and hexadecimal integers are numeric tokens", async () => {
    const tokens = await tokenize("res entries, field, Entry[512]");
    assert.match(tokenScopes(tokens, "Entry"), /entity\.name\.type\.layout\.rza/);
    assert.match(tokenScopes(tokens, "512"), /constant\.numeric\.integer\.rza/);
    const hex = await tokenize("mov answer, -0xFF");
    assert.match(tokenScopes(hex, "-0xFF"), /constant\.numeric\.integer\.rza/);
});

test("active fixed-width typed instructions are complete tokens", async () => {
    const shared = [
        "mov", "load", "store", "add", "sub", "mul", "inc", "dec",
        "cadd", "csub", "cmul", "cinc", "cdec", "and", "or", "xor",
        "div", "mod", "shl", "ushr",
    ];
    const types = ["i8", "u8", "i16", "u16", "i32", "u32", "i64", "u64"];
    const typed = shared.flatMap((base) => types.map((type) => `${base}.${type}`));
    typed.push("shr.i8", "slt.i8", "ult.u8", "shr.i16", "slt.i16", "ult.u16");
    typed.push("shr.i32", "slt.i32", "ult.u32", "shr.i64", "slt.i64", "ult.u64");
    assert.equal(typed.length, 172);
    const floating = [];
    const floats = ["f32", "f64"];
    const bases = ["mov", "load", "store", "add", "sub", "mul", "div",
        "feq", "fne", "flt", "fle", "fgt", "fge"];
    for (const base of bases) {
        for (const type of floats) floating.push(`${base}.${type}`);
    }
    for (const float of floats) {
        for (const type of types) {
            floating.push(`cvt.${float}.${type}`, `cvt.${type}.${float}`);
        }
    }
    floating.push("cvt.f64.f32", "cvt.f32.f64");
    for (const [float, signed, unsigned] of [["f32", "i32", "u32"],
            ["f64", "i64", "u64"]]) {
        floating.push(`bitcast.${float}.${signed}`, `bitcast.${float}.${unsigned}`,
            `bitcast.${signed}.${float}`, `bitcast.${unsigned}.${float}`);
    }
    assert.equal(floating.length, 68);
    typed.push(...floating);
    assert.equal(typed.length, 240);
    for (const instruction of typed) {
        const tokens = await tokenize(instruction);
        assert.match(tokenScopes(tokens, instruction), /keyword\.other\.numeric\.rza/);
        assert.doesNotMatch(tokenScopes(tokens, instruction),
            /variable\.other\.property\.rza/);
    }
    const layout = await tokenize(
        "layout Pair: tag:u8, signed:i8, half:u16, word:i16, dword:i32, tail:u32, " +
        "wide:i64, bits:u64, single:f32, double:f64");
    assert.match(tokenScopes(layout, "f32"), /support\.type\.primitive\.rza/);
    assert.match(tokenScopes(layout, "f64"), /support\.type\.primitive\.rza/);
    assert.match(tokenScopes(layout, "u16"), /support\.type\.primitive\.rza/);
    assert.match(tokenScopes(layout, "i16"), /support\.type\.primitive\.rza/);
    assert.match(tokenScopes(layout, "i32"), /support\.type\.primitive\.rza/);
    assert.match(tokenScopes(layout, "u32"), /support\.type\.primitive\.rza/);
    assert.match(tokenScopes(layout, "i64"), /support\.type\.primitive\.rza/);
    assert.match(tokenScopes(layout, "u64"), /support\.type\.primitive\.rza/);
});

test("inactive typed instruction pairs do not use numeric scopes", async () => {
    const inactive = [
        "shr.u8", "slt.u8", "ult.i8", "shr.u16", "slt.u16", "ult.i16",
        "shr.u32", "slt.u32", "ult.i32", "shr.u64", "slt.u64", "ult.i64",
        "ult", "loadb.u8", "loadb.u16", "loadb.u32", "loadb.u64",
        "crc32c.i32", "print.i32", "cvt.i64", "cvt.u64", "mod.f32", "mod.f64",
        "cadd.f32", "feq.i32", "cvt.f32.f32", "cvt.i32.i64", "bitcast.f64.u32",
        "mov.f16", "load.bf16", "cvt.f16.f32",
    ];
    for (const instruction of inactive) {
        const tokens = await tokenize(instruction);
        assert.equal(tokens.some((token) => token.scopes.includes(
            "keyword.other.numeric.rza")), false, instruction);
    }
});

test("comptime declarations and parameterized labels are recognized", async () => {
    const declaration = await tokenize("comptime N:i64 = 40 + 2");
    assert.match(tokenScopes(declaration, "comptime"), /keyword\.control\.comptime\.rza/);
    assert.match(tokenScopes(declaration, "i64"), /support\.type\.primitive\.rza/);
    const label = await tokenize("loop(current, i):");
    assert.match(tokenScopes(label, "loop(current, i):"), /entity\.name\.label\.rza/);
});

test("procedure value signatures and optional global contracts are labels", async () => {
    const headers = [
        "proc p:",
        "proc p():",
        "proc p(a):",
        "proc p(a)():",
        "proc p(a)(input_m:ro):",
        "proc p(input_m:ro):",
    ];
    for (const header of headers) {
        const tokens = await tokenize(header);
        assert.match(tokenScopes(tokens, "proc "), /keyword\.control\.flow\.rza/, header);
        assert.match(tokenScopes(tokens, header.slice(5)), /entity\.name\.label\.rza/, header);
    }
    for (const call of ["call answer, add(left, right)", "call add(left, right)"]) {
        const tokens = await tokenize(call);
        assert.match(tokenScopes(tokens, "call"), /keyword\.control\.flow\.rza/);
    }
});

test("instruction keywords inside comments remain comments", async () => {
    const tokens = await tokenize("; layout storeb await");
    assert.equal(tokens.length, 1);
    assert.match(tokens[0].scopes.join(" "), /comment\.line\.semicolon\.rza/);
});
