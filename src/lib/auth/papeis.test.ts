import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { descreverPapeis, exigeMfa, PAPEIS_COM_MFA } from "./papeis";

describe("papéis com MFA obrigatório", () => {
  it("a lista do app é a mesma da versão mais nova de privado.perfil_exige_mfa() nas migrations", () => {
    const pasta = resolve(__dirname, "../../../supabase/migrations");
    const corpos = readdirSync(pasta)
      .filter((nome) => nome.endsWith(".sql"))
      .sort()
      .flatMap((nome) => [
        ...readFileSync(resolve(pasta, nome), "utf8").matchAll(
          /create (?:or replace )?function privado\.perfil_exige_mfa\(\)[\s\S]*?\$\$([\s\S]*?)\$\$/g,
        ),
      ])
      .map((m) => m[1]);
    const corpo = corpos.at(-1);
    expect(
      corpo,
      "função privado.perfil_exige_mfa não encontrada nas migrations",
    ).toBeTruthy();
    const noBanco = [...corpo!.matchAll(/tem_papel\('([a-z_]+)'\)/g)]
      .map((m) => m[1])
      .sort();
    expect([...PAPEIS_COM_MFA].sort()).toEqual(noBanco);
  });

  it("exigeMfa olha todos os papéis da pessoa", () => {
    expect(exigeMfa(["comercial"])).toBe(false);
    expect(exigeMfa(["comercial", "financeiro"])).toBe(true);
    expect(exigeMfa(["contadora"])).toBe(true);
  });

  it("descreverPapeis escreve sem travessão", () => {
    expect(descreverPapeis(["comercial", "diretoria"])).toBe(
      "Comercial e diretoria",
    );
    expect(descreverPapeis(["diretoria", "comercial", "financeiro"])).toBe(
      "Diretoria, comercial e financeiro",
    );
  });
});
