import { nomeAExibir, type ResolverNome } from "../nome-cliente";
import type { FonteDeNomes } from "../nomes-a-exibir";
import { obterLoja } from "./loja";
import { FAMILIAS_OPERACAO } from "./operacao-fixtures";
import { obterLojaRelacao } from "./relacao-loja";

/**
 * [v4.8] D-27: o nome da paciente na demonstração. Vem das pessoas com
 * papel `mae` da loja principal e do portal. As lojas de cada módulo
 * (assistencial, equipe, gestão) repetem as mesmas famílias fictícias com
 * outros ids e sem pessoas; para elas vale o nome de cadastro igual
 * ("Família Teste Aurora"), para a homologação ver o mesmo nome em toda tela.
 * As da loja de operação trazem a paciente na própria fixture (`mae`).
 */
export function resolverNomesDemonstracao(): ResolverNome {
  const loja = obterLoja();
  const porId = new Map<string, string>();
  const maes = [...loja.pessoas]
    .filter((p) => p.papel === "mae" && p.nome.trim() !== "")
    // contato principal primeiro, como no banco (api.nomes_de_clientes)
    .sort((a, b) => Number(b.contatoPrincipal) - Number(a.contatoPrincipal));
  for (const mae of maes) {
    if (!porId.has(mae.familiaId)) porId.set(mae.familiaId, mae.nome);
  }
  for (const pessoa of obterLojaRelacao().pessoasPortal) {
    if (pessoa.papel === "mae" && !porId.has(pessoa.familiaId)) {
      porId.set(pessoa.familiaId, pessoa.nome);
    }
  }
  const porNomeDeCadastro = new Map<string, string>();
  for (const familia of loja.familias) {
    const mae = porId.get(familia.id);
    if (mae && !porNomeDeCadastro.has(familia.nome)) {
      porNomeDeCadastro.set(familia.nome, mae);
    }
  }
  // As famílias da loja de operação (radar, pré-natal) não têm pessoas: a
  // paciente vem da fixture, pelo mesmo nome de cadastro.
  for (const semente of FAMILIAS_OPERACAO) {
    if (!porNomeDeCadastro.has(semente.nome)) {
      porNomeDeCadastro.set(semente.nome, semente.mae);
    }
  }
  return (familiaId, nomeDeCadastro) =>
    nomeAExibir(
      porId.get(familiaId) ?? porNomeDeCadastro.get(nomeDeCadastro),
      nomeDeCadastro,
    );
}

export const fonteDeNomesDemonstracao: FonteDeNomes = async () =>
  resolverNomesDemonstracao();

/** A busca da demonstração acha a família também pelo nome da paciente. */
export function nomeDaPacienteDemonstracao(familiaId: string): string | null {
  const maes = obterLoja().pessoas.filter(
    (p) => p.familiaId === familiaId && p.papel === "mae",
  );
  return (maes.find((p) => p.contatoPrincipal) ?? maes[0])?.nome ?? null;
}
