import "server-only";
import type {
  ClienteAutentiqueOpcoes,
  CriarDocumentoAutentiqueEntrada,
  DocumentoAutentique,
  SignatarioAutentique,
  SignatarioAutentiqueEntrada,
} from "./tipos";

/**
 * Adaptador da Autentique (PRD 14, P31): `createDocument` com upload do PDF,
 * signatários (gestante e Kraamzorg assinam, parceiro testemunha) e sandbox
 * em homologação. Nada aqui chama a API real durante teste: os testes
 * interceptam `fetchImpl` (CLAUDE.md, "integração com terceiro testada com
 * respostas simuladas").
 *
 * Formato da API conferido na verificação da trilha (ver tipos.ts).
 */

const ENDPOINT_PADRAO = "https://api.autentique.com.br/v2/graphql";

const MUTATION_CRIAR_DOCUMENTO = `
  mutation CriarDocumento(
    $document: DocumentInput!
    $signers: [SignerInput!]!
    $file: Upload!
    $sandbox: Boolean
  ) {
    createDocument(
      document: $document
      signers: $signers
      file: $file
      sandbox: $sandbox
    ) {
      id
      name
      created_at
      signatures {
        public_id
        name
        email
        action { name }
        link { short_link }
        signed { created_at }
        rejected { created_at }
      }
    }
  }
`;

const QUERY_BUSCAR_DOCUMENTO = `
  query BuscarDocumento($id: UUID!) {
    document(id: $id) {
      id
      name
      created_at
      files { signed }
      signatures {
        public_id
        name
        email
        user { name }
        action { name }
        link { short_link }
        signed { created_at }
        rejected { created_at }
      }
    }
  }
`;

/** Valores do enum de ação do signatário na API v2 da Autentique. */
const ACAO_ASSINAR = "SIGN";
const ACAO_TESTEMUNHA = "SIGN_AS_A_WITNESS";

function papelDaAcao(nomeAcao: string | undefined): "assinar" | "testemunha" {
  return nomeAcao === ACAO_TESTEMUNHA ? "testemunha" : "assinar";
}

/**
 * Monta o `SignerInput`. Entrega pela própria Autentique (PRD 14): por
 * e-mail quando houver e-mail; senão por WhatsApp quando houver telefone;
 * sem nenhum dos dois, por link (o `short_link` volta na resposta).
 */
export function paraSignerInput(signatario: SignatarioAutentiqueEntrada) {
  const action =
    signatario.papel === "testemunha" ? ACAO_TESTEMUNHA : ACAO_ASSINAR;
  if (signatario.email) {
    return { name: signatario.nome, email: signatario.email, action };
  }
  if (signatario.telefone) {
    return {
      name: signatario.nome,
      phone: signatario.telefone,
      delivery_method: "DELIVERY_METHOD_WHATSAPP",
      action,
    };
  }
  return {
    name: signatario.nome,
    delivery_method: "DELIVERY_METHOD_LINK",
    action,
  };
}

interface RespostaGraphQL<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}

interface DocumentoBruto {
  id: string;
  name: string | null;
  created_at: string;
  files?: { signed?: string | null } | null;
  // a listagem real traz documento sem assinaturas e signatário sem nome
  signatures: Array<{
    public_id: string;
    name: string | null;
    email: string | null;
    action?: { name: string } | null;
    user?: { name: string | null } | null;
    link?: { short_link: string | null } | null;
    signed?: { created_at: string } | null;
    rejected?: { created_at: string } | null;
  }> | null;
}

function mapearDocumento(bruto: DocumentoBruto): DocumentoAutentique {
  const signatarios: SignatarioAutentique[] = (bruto.signatures ?? []).map((s) => ({
    publicId: s.public_id,
    nome: s.name ?? "",
    email: s.email ?? undefined,
    papel: papelDaAcao(s.action?.name),
    ...(s.action?.name ? { acao: s.action.name } : {}),
    ...(s.user?.name ? { nomeUsuario: s.user.name } : {}),
    assinadoEm: s.signed?.created_at ?? null,
    recusadoEm: s.rejected?.created_at ?? null,
    linkCurto: s.link?.short_link ?? undefined,
  }));
  // Finalizado só com todas as assinaturas (partes e testemunha) e nenhuma
  // recusa. Lista vazia nunca conta como concluída.
  const concluido =
    signatarios.length > 0 &&
    signatarios.every((s) => s.assinadoEm !== null && s.recusadoEm === null);
  return {
    id: bruto.id,
    nome: bruto.name ?? "",
    criadoEm: bruto.created_at,
    signatarios,
    concluido,
    ...(bruto.files?.signed ? { arquivoAssinadoUrl: bruto.files.signed } : {}),
  };
}

/**
 * Erro da API da Autentique. `definitivo` diz se o documento certamente não
 * foi criado (recusa 4xx ou erro de validação do GraphQL): só então quem
 * chamou pode liberar o envio. Falha de rede ou 5xx pode ter criado o
 * documento do outro lado, e refazer o envio criaria um segundo (o plano
 * gratuito tem 20 por mês).
 */
export class ErroApiAutentique extends Error {
  readonly definitivo: boolean;

  constructor(mensagem: string, definitivo: boolean) {
    super(mensagem);
    this.name = "ErroApiAutentique";
    this.definitivo = definitivo;
  }
}

export async function chamarGraphQL<T>(
  opcoes: Omit<ClienteAutentiqueOpcoes, "sandbox">,
  query: string,
  variables: Record<string, unknown>,
  arquivo?: CriarDocumentoAutentiqueEntrada["arquivo"],
): Promise<T> {
  const fetchImpl = opcoes.fetchImpl ?? fetch;
  const endpoint = opcoes.endpoint ?? ENDPOINT_PADRAO;

  let corpo: BodyInit;
  const cabecalhos: Record<string, string> = {
    Authorization: `Bearer ${opcoes.token}`,
  };

  if (arquivo) {
    // GraphQL multipart request spec: operations + map + arquivo binário.
    const formData = new FormData();
    formData.set(
      "operations",
      JSON.stringify({ query, variables: { ...variables, file: null } }),
    );
    formData.set("map", JSON.stringify({ "0": ["variables.file"] }));
    formData.set(
      "0",
      new Blob([new Uint8Array(arquivo.conteudo)], {
        type: arquivo.tipoConteudo,
      }),
      arquivo.nomeArquivo,
    );
    corpo = formData;
  } else {
    cabecalhos["Content-Type"] = "application/json";
    corpo = JSON.stringify({ query, variables });
  }

  let resposta: Response;
  try {
    resposta = await fetchImpl(endpoint, {
      method: "POST",
      headers: cabecalhos,
      body: corpo,
    });
  } catch {
    throw new ErroApiAutentique(
      "Autentique: falha de rede ao chamar a API",
      false,
    );
  }

  if (!resposta.ok) {
    throw new ErroApiAutentique(
      `Autentique: resposta HTTP ${resposta.status} ao chamar a API`,
      resposta.status >= 400 && resposta.status < 500,
    );
  }

  const json = (await resposta.json()) as RespostaGraphQL<T>;
  if (json.errors?.length) {
    throw new ErroApiAutentique(
      `Autentique: erro da API (${json.errors.map((e) => e.message).join("; ")})`,
      true,
    );
  }
  if (!json.data) {
    throw new ErroApiAutentique("Autentique: resposta sem dado", false);
  }
  return json.data;
}

export async function criarDocumento(
  opcoes: ClienteAutentiqueOpcoes,
  entrada: CriarDocumentoAutentiqueEntrada,
): Promise<DocumentoAutentique> {
  const signers = [
    paraSignerInput(entrada.gestante),
    paraSignerInput(entrada.kraamzorg),
    ...(entrada.testemunha ? [paraSignerInput(entrada.testemunha)] : []),
  ];

  const data = await chamarGraphQL<{ createDocument: DocumentoBruto }>(
    opcoes,
    MUTATION_CRIAR_DOCUMENTO,
    {
      document: { name: entrada.nomeDocumento },
      signers,
      sandbox: opcoes.sandbox,
    },
    entrada.arquivo,
  );
  return mapearDocumento(data.createDocument);
}

/**
 * Sandbox da Autentique (PRD 14, "Sandbox em homologação"). Lido de
 * `AUTENTIQUE_SANDBOX`, só do servidor: qualquer valor diferente de "false"
 * mantém o sandbox ligado, para que um ambiente mal configurado nunca gaste
 * crédito nem gere documento com validade jurídica por engano.
 */
export function sandboxAutentiqueLigado(
  valor: string | undefined = process.env.AUTENTIQUE_SANDBOX,
): boolean {
  return valor !== "false";
}

export async function buscarDocumento(
  opcoes: Omit<ClienteAutentiqueOpcoes, "sandbox">,
  documentoId: string,
): Promise<DocumentoAutentique> {
  const data = await chamarGraphQL<{ document: DocumentoBruto }>(
    opcoes,
    QUERY_BUSCAR_DOCUMENTO,
    { id: documentoId },
  );
  return mapearDocumento(data.document);
}

const LIMITE_PDF_ASSINADO_BYTES = 15 * 1024 * 1024;

/**
 * Baixa o PDF assinado pelo link que a reconsulta devolveu. O link é do
 * armazenamento da Autentique e já vem assinado: o token da API NUNCA vai
 * junto (mandar o Bearer para outro host vazaria a credencial). Só https,
 * só PDF de verdade (cabeçalho `%PDF`) e até 15 MB.
 */
export async function baixarPdfAssinado(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Uint8Array> {
  if (!/^https:\/\/[^\s]+$/.test(url)) {
    throw new Error("Autentique: o link do PDF assinado não é https");
  }
  const resposta = await fetchImpl(url, { method: "GET", redirect: "follow" });
  if (!resposta.ok) {
    throw new Error(
      `Autentique: resposta HTTP ${resposta.status} ao baixar o PDF assinado`,
    );
  }
  const bytes = new Uint8Array(await resposta.arrayBuffer());
  if (bytes.length === 0 || bytes.length > LIMITE_PDF_ASSINADO_BYTES) {
    throw new Error("Autentique: o PDF assinado veio vazio ou grande demais");
  }
  const cabecalho = String.fromCharCode(...bytes.subarray(0, 4));
  if (cabecalho !== "%PDF") {
    throw new Error("Autentique: o arquivo assinado não é um PDF");
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// Leitura para a busca dos PDFs das vendas antigas (lote de 20/12). Só duas
// consultas fixas (documents e document) e GET do PDF: nada cria, reenvia,
// cancela ou fala com signatário. A listagem da Autentique não traz
// documentos de sandbox por padrão (docs: "Sandbox/testes").
// ---------------------------------------------------------------------------

const QUERY_LISTAR_DOCUMENTOS = `
  query ListarDocumentos($limit: Int!, $page: Int!) {
    documents(limit: $limit, page: $page) {
      total
      data {
        id
        name
        created_at
        signatures {
          public_id
          name
          email
          user { name }
          action { name }
          signed { created_at }
          rejected { created_at }
        }
      }
    }
  }
`;

export interface PaginaDocumentosAutentique {
  total: number;
  documentos: DocumentoAutentique[];
}

export async function listarDocumentos(
  opcoes: Omit<ClienteAutentiqueOpcoes, "sandbox">,
  pagina: number,
  limite: number,
): Promise<PaginaDocumentosAutentique> {
  const data = await chamarGraphQL<{
    documents: { total: number; data: DocumentoBruto[] | null } | null;
  }>(opcoes, QUERY_LISTAR_DOCUMENTOS, { limit: limite, page: pagina });
  if (!data.documents || typeof data.documents.total !== "number") {
    throw new ErroApiAutentique("Autentique: listagem sem total", false);
  }
  return {
    total: data.documents.total,
    documentos: (data.documents.data ?? []).map(mapearDocumento),
  };
}

/** E-mail do usuário do token (`me`), só leitura. Sem resposta legível: null. */
export async function emailDaContaConectada(
  opcoes: Omit<ClienteAutentiqueOpcoes, "sandbox">,
): Promise<string | null> {
  const data = await chamarGraphQL<{ me?: { email?: string | null } | null }>(opcoes, "query { me { email } }", {});
  return data.me?.email?.trim().toLowerCase() || null;
}

// ponytail: só a própria Autentique. Se o link real redirecionar para um
// armazenamento de terceiro, o download recusa com o host no erro; aí o host
// exato entra aqui depois de conferido, nunca o provedor inteiro.
const HOSTS_PDF = [/(^|\.)autentique\.com\.br$/];

/**
 * Download estrito do PDF assinado (lote das vendas antigas): só https em
 * host conhecido, redirecionamento seguido à mão (no máximo 3, cada destino
 * conferido), sem credencial, 20 s e corte real em `limiteBytes` durante a
 * leitura, mesmo sem Content-Length. Os bytes voltam intactos.
 */
export async function baixarPdfAssinadoEstrito(
  url: string,
  limiteBytes: number,
  fetchImpl: typeof fetch = fetch,
): Promise<Uint8Array> {
  let atual = url;
  for (let salto = 0; salto <= 3; salto++) {
    let destino: URL;
    try {
      destino = new URL(atual);
    } catch {
      throw new Error("Autentique: link do PDF inválido");
    }
    if (
      destino.protocol !== "https:" ||
      destino.username ||
      destino.password ||
      !HOSTS_PDF.some((h) => h.test(destino.hostname))
    ) {
      throw new Error(`Autentique: host do PDF não permitido (${destino.hostname})`);
    }
    const resposta = await fetchImpl(destino.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
    if (resposta.status >= 300 && resposta.status < 400) {
      const proximo = resposta.headers.get("location");
      if (!proximo) throw new Error("Autentique: redirecionamento sem destino");
      atual = new URL(proximo, destino).toString();
      continue;
    }
    if (!resposta.ok || !resposta.body) {
      throw new Error(
        `Autentique: resposta HTTP ${resposta.status} ao baixar o PDF assinado`,
      );
    }
    const partes: Uint8Array[] = [];
    let total = 0;
    const leitor = resposta.body.getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.length;
      if (total > limiteBytes) {
        await leitor.cancel();
        throw new Error("Autentique: o PDF assinado passa do limite");
      }
      partes.push(value);
    }
    const bytes = new Uint8Array(total);
    let pos = 0;
    for (const p of partes) {
      bytes.set(p, pos);
      pos += p.length;
    }
    return bytes;
  }
  throw new Error("Autentique: redirecionamentos demais");
}
