import "server-only";
import type { Repositorios } from "../repositorios";
import { criarAgenteSupabase } from "./agente";
import { criarAssistencialSupabase } from "./assistencial";
import type { ContextoSupabase } from "./comum";
import { criarCobrancaSupabase } from "./cobranca";
import { criarPedidoSupabase } from "./pedido";
import { criarConfiguracoesSupabase } from "./configuracoes";
import { criarContratoSupabase } from "./contrato";
import { criarFamiliasSupabase } from "./familias";
import { criarFichaSupabase } from "./ficha";
import { criarGestaoSupabase } from "./gestao";
import { criarEquipeSupabase } from "./equipe";
import { criarEvolucaoSupabase } from "./evolucao";
import { criarNotaSupabase } from "./nota";
import { criarOcorrenciaSupabase, criarPosVendaSupabase } from "./ocorrencia";
import { criarOperacaoSupabase } from "./operacao";
import { criarPortalSupabase } from "./portal";
import { criarRelacaoSupabase } from "./relacao";
import { criarTranscricaoSupabase } from "./transcricao";
import { criarTarefasSupabase } from "./tarefas";
import { criarUsuariosSupabase } from "./usuarios";
import { criarVendaSupabase } from "./venda";

export type { ContextoSupabase } from "./comum";

/** Implementação real: Supabase com a sessão do usuário (RLS) e o schema api. */
export function criarRepositoriosSupabase(
  contexto: ContextoSupabase,
): Repositorios {
  return {
    familias: criarFamiliasSupabase(contexto),
    ficha: criarFichaSupabase(contexto),
    tarefas: criarTarefasSupabase(contexto),
    configuracoes: criarConfiguracoesSupabase(contexto),
    agente: criarAgenteSupabase(contexto),
    usuarios: criarUsuariosSupabase(contexto),
    venda: criarVendaSupabase(contexto),
    contratos: criarContratoSupabase(contexto),
    cobrancas: criarCobrancaSupabase(contexto),
    pedido: criarPedidoSupabase(contexto),
    operacao: criarOperacaoSupabase(contexto),
    equipe: criarEquipeSupabase(contexto),
    portal: criarPortalSupabase(contexto),
    assistencial: criarAssistencialSupabase(contexto),
    evolucoes: criarEvolucaoSupabase(contexto),
    ocorrencias: criarOcorrenciaSupabase(contexto),
    posVenda: criarPosVendaSupabase(contexto),
    notas: criarNotaSupabase(contexto),
    gestao: criarGestaoSupabase(contexto),
    relacao: criarRelacaoSupabase(contexto),
    transcricao: criarTranscricaoSupabase(contexto),
  };
}
