export type Resultado = "ok" | "erro" | "conflito";
export type Tentativa = {
  id: string;
  documento: string;
  versao: number;
  contato: string;
  estado: string;
};
export type FilaProps = {
  itens: Tentativa[];
  status: "pronto" | "carregando" | "erro";
  resolver: (
    id: string,
    decisao: "aceite" | "encerrar",
    evidencia: string,
    original: Tentativa,
  ) => Promise<Resultado>;
};
export type Documento = {
  id: string;
  versao: number;
  texto: string;
  tipo: "materno" | "neonatal";
  bebe?: string;
};
export type Destino = {
  nome: "família" | "pediatra" | "obstetra";
  contato: string;
};
export type Prova = Destino & {
  doc: Documento;
  estado: "válida" | "expirada" | "revogada";
};
export type RelatorioProps = {
  doc: Documento;
  fase: "rascunho" | "revisão" | "aprovado";
  aprovado?: Documento;
  destinos: Destino[];
  provas: Prova[];
  usuario: string;
  designada: string;
  papel: "autora" | "revisora" | "negado";
  mfa: boolean;
  validar: (texto: string) => string[];
  agir: (
    acao: "salvar" | "submeter" | "aprovar" | "autorizar",
    doc: Documento,
    destino?: Destino,
  ) => Promise<Resultado>;
};
export type Ficha = {
  cpf: string;
  endereco: string;
  pix: string;
  versao: number;
};
export type FichaProps = {
  id: string;
  funcao: string;
  diretoria: boolean;
  mfa: boolean;
  exportarPrivada?: boolean;
  ler: (id: string) => Promise<Ficha | null>;
  salvar: (id: string, f: Ficha) => Promise<Resultado>;
};
