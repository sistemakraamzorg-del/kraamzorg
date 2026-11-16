// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  caminhoFotoProfissional,
  caminhoValido,
  ehFotoProfissional,
  lerFotoEnviada,
} from "@/lib/armazenamento/caminhos";
import { recusaFotoProfissional } from "./foto";

const ID = "b1900000-0000-4000-8000-000000000001";
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00];
const JPG = [0xff, 0xd8, 0xff, 0xe0, 0x00];

/**
 * Foto da profissional (0090, R6d): quem envia, tipo pelo conteúdo, tamanho
 * pelo parâmetro e caminho sem nome. O banco confere papel, MFA e caminho de
 * novo (supabase/tests/090_card_enfermeira.sql).
 */
describe("foto da profissional no cadastro da equipe", () => {
  it("só coordenação e diretoria, e só com MFA (aal2)", () => {
    expect(recusaFotoProfissional({ papeis: ["coordenacao"], aal: "aal2" })).toBeNull();
    expect(recusaFotoProfissional({ papeis: ["diretoria"], aal: "aal2" })).toBeNull();
    for (const papel of ["enfermeira", "comercial", "financeiro"] as const) {
      expect(recusaFotoProfissional({ papeis: [papel], aal: "aal2" })).toMatch(
        /coordenação e a diretoria/,
      );
    }
    expect(recusaFotoProfissional({ papeis: ["coordenacao"], aal: "aal1" })).toMatch(
      /autenticador/,
    );
    expect(recusaFotoProfissional({ papeis: ["diretoria"], aal: "aal1" })).not.toBeNull();
  });

  it("aceita JPG e PNG pelo conteúdo, nunca pela extensão", async () => {
    const png = new File([new Uint8Array(PNG)], "qualquer.txt");
    expect(await lerFotoEnviada(png, 1000)).toMatchObject({
      ok: true,
      extensao: "png",
      contentType: "image/png",
    });
    const jpg = new File([new Uint8Array(JPG)], "foto.png", { type: "image/png" });
    expect(await lerFotoEnviada(jpg, 1000)).toMatchObject({ ok: true, extensao: "jpg" });
  });

  it("recusa PDF e arquivo disfarçado de imagem", async () => {
    const pdf = new File([new TextEncoder().encode("%PDF-1.4 teste")], "foto.jpg", {
      type: "image/jpeg",
    });
    expect(await lerFotoEnviada(pdf, 1000)).toEqual({
      ok: false,
      erro: "Envie uma foto em JPG ou PNG.",
    });
    const disfarce = new File([new TextEncoder().encode("MZ executavel")], "foto.png", {
      type: "image/png",
    });
    expect(await lerFotoEnviada(disfarce, null)).toMatchObject({ ok: false });
  });

  it("recusa acima do tamanho do parâmetro", async () => {
    const grande = new File([new Uint8Array([...PNG, ...new Uint8Array(2000)])], "a.png");
    const r = await lerFotoEnviada(grande, 1000);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.erro).toMatch(/grande demais/);
    expect(await lerFotoEnviada(grande, 5000)).toMatchObject({ ok: true });
  });

  it("o caminho leva só o id da profissional e um uuid novo", () => {
    const a = caminhoFotoProfissional(ID, "jpg");
    const b = caminhoFotoProfissional(ID, "png");
    expect(a).toMatch(
      new RegExp(`^profissionais/${ID}/foto-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.jpg$`),
    );
    expect(b.endsWith(".png")).toBe(true);
    expect(a.slice(0, -4)).not.toBe(b.slice(0, -4));
    expect(ehFotoProfissional(a) && caminhoValido(a)).toBe(true);
    // O formato antigo (P49) continua aceito na leitura.
    expect(ehFotoProfissional(`profissionais/${ID}/foto.png`)).toBe(true);
    for (const ruim of [
      `profissionais/${ID}/maria-silva.jpg`,
      `profissionais/maria-silva/foto.jpg`,
      `profissionais/${ID}/foto-maria.jpg`,
      `profissionais/${ID}/foto-${ID}.pdf`,
    ]) {
      expect(ehFotoProfissional(ruim)).toBe(false);
    }
  });
});
