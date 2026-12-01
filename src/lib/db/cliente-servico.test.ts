import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A chave service_role ignora a RLS: só o servidor usa, e só nos arquivos
 * autorizados (cliente-servico.ts lista os motivos). Nenhum componente de
 * navegador, nenhum "use client" e nenhum outro arquivo importa o cliente
 * de serviço ou lê SUPABASE_SERVICE_ROLE_KEY.
 */
const RAIZ = resolve(__dirname, "../../..");
const SRC = join(RAIZ, "src");

const AUTORIZADOS = new Set([
  "src/lib/db/cliente-servico.ts",
  "src/lib/dados/supabase/usuarios.ts",
  // Webhooks sem sessão de usuário (P31 e P32, motivos em cliente-servico.ts).
  "src/app/api/webhooks/autentique/[segredo]/route.ts",
  "src/app/api/webhooks/infinitepay/route.ts",
  "src/app/api/webhooks/site/route.ts",
  // Formulário seguro público, sem sessão de usuário (P30, motivo
  // formulario_contrato): só as duas funções public.formulario_contrato_*.
  "src/lib/dados/supabase/formulario.ts",
  // Pesquisa pública da família, sem sessão de usuário (P42, motivo
  // pesquisa_publica): só as duas funções public.pesquisa_*.
  "src/lib/dados/supabase/pesquisa.ts",
  // Páginas abertas do relacionamento (P47, P49 e P51, motivo
  // paginas_abertas_relacao): só as seis funções public.* da 0027.
  "src/lib/dados/supabase/relacao-publica.ts",
  // Armazenamento privado do PDF do contrato e do comprovante (P31 e P32,
  // motivo armazenamento_privado).
  "src/lib/armazenamento/supabase.ts",
  // Áudio da visita no bucket privado audios-visita (R6, 0074, mesmo motivo).
  "src/lib/checklist/armazenamento-audio.ts",
  // Cloud API do WhatsApp (P18b, motivo webhook_whatsapp), saúde do sistema
  // (P14, motivo saude_sistema) e envio de Web Push (P11, motivo
  // push_servidor): rotas do servidor sem sessão de usuário.
  "src/app/api/webhooks/whatsapp/route.ts",
  "src/app/api/saude/route.ts",
  "src/modules/mensageria/push/servidor.ts",
  // Link curto do relatório de evolução ([15/10], motivo link_evolucao): só
  // public.evolucao_por_link da 0052.
  "src/lib/dados/supabase/link-evolucao.ts",
  // [v4.8] Rotas internas chamadas pelo banco (motivo rotas_internas): a área
  // de notificação desligada e o envio automático da pesquisa, da 0078.
  "src/modules/mensageria/notificacoes/preferencias.ts",
  "src/modules/operacao/ocorrencias/envio-pesquisa.ts",
  // [R8] link de pagamento e formulário pelo WhatsApp (0095)
  "src/modules/mensageria/envio-automatico.ts",
]);

function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    return /\.(ts|tsx|mjs|js)$/.test(nome) && !/\.test\.tsx?$/.test(nome)
      ? [caminho]
      : [];
  });
}

describe("cliente de serviço (service_role)", () => {
  const todos = arquivos(SRC).map((caminho) => ({
    caminho: relative(RAIZ, caminho),
    texto: readFileSync(caminho, "utf8"),
  }));

  it("só os arquivos autorizados importam o cliente de serviço ou leem a chave", () => {
    const usam = todos
      .filter(
        (a) =>
          /cliente-servico/.test(a.texto.replace(/^\s*(\/\/|\*).*$/gm, "")) ||
          a.texto.includes("SUPABASE_SERVICE_ROLE_KEY"),
      )
      .map((a) => a.caminho)
      .filter((c) => !AUTORIZADOS.has(c));
    expect(usam).toEqual([]);
  });

  it("o cliente de serviço é server-only", () => {
    const servico = todos.find(
      (a) => a.caminho === "src/lib/db/cliente-servico.ts",
    );
    expect(servico?.texto).toMatch(/^import "server-only";/m);
  });

  it("nenhum arquivo 'use client' importa algo de src/lib/dados, da autenticação do servidor ou do cliente de servidor", () => {
    const clientes = todos.filter((a) => /^["']use client["'];/m.test(a.texto));
    const proibidos = clientes.filter((a) =>
      /from "@\/lib\/(dados\/(fabrica|supabase|demonstracao|modo)|auth\/(sessao|supabase|demonstracao|borda)|db\/cliente-(servidor|servico))/.test(
        a.texto,
      ),
    );
    expect(proibidos.map((a) => a.caminho)).toEqual([]);
  });
});
