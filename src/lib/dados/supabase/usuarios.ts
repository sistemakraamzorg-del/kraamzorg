import "server-only";
import { ehPapel } from "@/lib/auth/papeis";
import { criarClienteServico } from "@/lib/db/cliente-servico";
import { ErroRepositorio } from "../erros";
import type { UsuariosRepositorio } from "../repositorios";
import type { Json } from "@/lib/db/types";
import type {
  LinhaLog,
  PaginaLog,
  PedidoConvite,
  ResultadoConvite,
  UsuarioSistema,
} from "../tipos";
import { exigir, rpcPendente, type ContextoSupabase } from "./comum";

type Registro = Record<string, Json | undefined>;
const objeto = (v: Json | undefined): Registro =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Registro) : {};
const texto = (v: Json | undefined): string | null =>
  typeof v === "string" ? v : null;
const lista = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : []);

/** Resposta de api.log_auditoria_consulta (0066) no formato da tela. */
export function paginaLogDoBanco(valor: Json): PaginaLog {
  const r = objeto(valor);
  const o = objeto(r.opcoes);
  return {
    itens: lista(r.itens).map((v): LinhaLog => {
      const x = objeto(v);
      return {
        id: Number(x.id),
        quando: texto(x.quando) ?? "",
        usuarioId: texto(x.usuario_id),
        quem: texto(x.quem),
        acao: texto(x.acao) ?? "",
        entidade: texto(x.entidade) ?? "",
        entidadeId: texto(x.entidade_id),
        origem: texto(x.origem),
        campos: lista(x.campos).filter((c): c is string => typeof c === "string"),
      };
    }),
    total: Number(r.total ?? 0) || 0,
    pagina: Number(r.pagina ?? 1) || 1,
    porPagina: Number(r.por_pagina ?? 50) || 50,
    opcoes: {
      pessoas: lista(o.pessoas).map((p) => ({
        id: String(objeto(p).id),
        nome: texto(objeto(p).nome) ?? "",
      })),
      acoes: lista(o.acoes).filter((a): a is string => typeof a === "string"),
      entidades: lista(o.entidades).filter(
        (e): e is string => typeof e === "string",
      ),
    },
  };
}

/**
 * Usuários, convite e sessões (P07 itens 6 e 7). Leitura de perfil e papéis
 * pela RLS da diretoria. Duas coisas só o servidor faz com a chave de
 * serviço, nos motivos que cliente-servico.ts lista: criar a conta no
 * Supabase Auth (convite) e ler o último acesso de cada pessoa.
 *
 * Revogar as sessões: o supabase-js não tem método de admin que encerre as
 * sessões de outra pessoa pelo id (auth.admin.signOut pede o JWT da própria
 * pessoa, que o servidor não tem). O caminho é apagar as linhas de
 * auth.sessions do usuário, o que derruba o refresh token de todas elas; a
 * função api.revogar_sessoes(usuario_id), security definer, só diretoria em
 * AAL2 e com log, é da trilha de banco (pendência registrada no
 * docs/sessoes/P07-app.md). O access token já emitido vale até expirar
 * (jwt_expiry do Supabase Auth, 1 hora por padrão).
 */
export function criarUsuariosSupabase(
  contexto: ContextoSupabase,
): UsuariosRepositorio {
  const { cliente } = contexto;

  return {
    async listarUsuarios() {
      const [perfis, papeis] = await Promise.all([
        cliente.from("perfil").select("id, nome, email, ativo").order("nome"),
        cliente.from("usuario_papel").select("usuario_id, papel"),
      ]);
      const linhasPerfis = exigir(perfis, "perfis");
      const linhasPapeis = exigir(papeis, "papéis");

      const ultimoAcesso = new Map<string, string | null>();
      try {
        const servico = criarClienteServico("sessoes_diretoria");
        const { data, error } = await servico.auth.admin.listUsers({
          perPage: 1000,
        });
        if (!error) {
          for (const usuario of data.users)
            ultimoAcesso.set(usuario.id, usuario.last_sign_in_at ?? null);
        }
      } catch {
        // Sem a chave de serviço a tela mostra "sem registro" no último acesso.
      }

      return linhasPerfis.map((p): UsuarioSistema => ({
        id: p.id,
        nome: p.nome,
        email: p.email,
        ativo: p.ativo,
        papeis: linhasPapeis
          .filter((l) => l.usuario_id === p.id)
          .map((l) => l.papel)
          .filter(ehPapel),
        ultimoAcessoEm: ultimoAcesso.get(p.id) ?? null,
      }));
    },

    async convidarUsuario(pedido: PedidoConvite): Promise<ResultadoConvite> {
      let servico: ReturnType<typeof criarClienteServico>;
      try {
        servico = criarClienteServico("convite_usuario");
      } catch (erro) {
        // Sem a chave de serviço no servidor o convite não sai.
        console.error(
          "[erro-convite] cliente de serviço indisponível",
          erro instanceof Error ? erro.message : erro,
        );
        return { ok: false, erro: "indisponivel" };
      }

      // 1. A conta nasce com o nome em app_metadata: o gatilho
      //    privado.criar_perfil_do_convite (0007) cria o perfil, sem papel.
      const criado = await servico.auth.admin.createUser({
        email: pedido.email,
        email_confirm: false,
        app_metadata: { nome: pedido.nome },
      });
      if (criado.error || !criado.data.user) {
        const mensagem = criado.error?.message ?? "";
        if (
          criado.error?.status === 422 ||
          /registered|exists/i.test(mensagem)
        ) {
          return { ok: false, erro: "email_em_uso" };
        }
        return { ok: false, erro: "indisponivel" };
      }
      const usuarioId = criado.data.user.id;

      // 2. Papéis: gravados pela sessão da diretoria (RLS de usuario_papel
      //    exige diretoria em AAL2), não pela chave de serviço.
      const papeis = await cliente
        .from("usuario_papel")
        .insert(
          pedido.papeis.map((papel) => ({ usuario_id: usuarioId, papel })),
        );
      if (papeis.error) {
        await servico.auth.admin.deleteUser(usuarioId);
        if (papeis.error.code === "42501")
          return { ok: false, erro: "sem_permissao" };
        throw new ErroRepositorio(
          "indisponivel",
          `convite: papéis: ${papeis.error.message}`,
        );
      }

      // 3. E-mail de convite com o link para definir a senha.
      const convite = await servico.auth.admin.inviteUserByEmail(pedido.email, {
        redirectTo: pedido.urlRetorno,
      });
      if (convite.error) return { ok: false, erro: "indisponivel" };

      return { ok: true, usuarioId };
    },

    async revogarSessoes(usuarioId) {
      await rpcPendente(cliente, "revogar_sessoes", { usuario_id: usuarioId });
    },

    async definirPapeis(usuarioId, papeis) {
      exigir(
        await cliente
          .schema("api")
          .rpc("definir_papeis", { usuario_id: usuarioId, papeis }),
        "api.definir_papeis",
      );
    },

    async consultarLog(filtro) {
      return paginaLogDoBanco(
        exigir(
          await cliente.schema("api").rpc("log_auditoria_consulta", {
            desde: filtro.desde,
            ate: filtro.ate,
            usuario_id: filtro.usuarioId ?? undefined,
            acao: filtro.acao ?? undefined,
            entidade: filtro.entidade ?? undefined,
            pagina: filtro.pagina,
          }),
          "api.log_auditoria_consulta",
        ),
      );
    },
  };
}
